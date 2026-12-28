import test from 'node:test';import assert from 'node:assert/strict';
import worker,{LicenseRegistry} from '../src/worker.js';
import {integration} from '../src/integration.js';
import {ownerRegister} from '../src/owner-register.js';
class Store{
 constructor(){this.rows=new Map();}
 async get(k){return structuredClone(this.rows.get(k));}async put(k,v){this.rows.set(k,structuredClone(v));}
 async list({prefix=''}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)));}
 async transaction(fn){const saved=structuredClone(this.rows);try{return await fn(this);}catch(e){this.rows=saved;throw e;}}
}
const create='/api/v1/licenses/create',get='/api/v1/licenses/get',update='/api/v1/licenses/update';
const request={reference:'customer-123',idempotency_key:'order-123456',features:['base','lyrics'],expires_utc:'2027-03-09T00:00:00Z',max_public_ips:3,max_activations:6};
test('backend create is idempotent, reference lookup works and retries never allocate a second license',async()=>{
 const s=new Store(),r=await integration(s,create,request,100);
 assert.match(r.license_key,/^PN-[A-F0-9]{32}$/);assert.deepEqual(r.features,['base','lyrics']);assert.equal(r.max_public_ips,3);
 assert.equal((await integration(s,create,request,101)).license_key,r.license_key);
 assert.equal((await s.list({prefix:'license:'})).size,1);
 assert.equal((await integration(s,get,{reference:request.reference},102)).license_key,r.license_key);
 await assert.rejects(integration(s,create,{...request,features:['base']},103),/different request/);
 await assert.rejects(integration(s,create,{...request,idempotency_key:'neworder-2345'},103),/already has a license/);
});
test('upgrade preserves key, activations and networks; optimistic revision prevents lost owner changes',async()=>{
 const s=new Store(),r=await integration(s,create,request,100),entry=[...await s.list({prefix:'license:'})][0],kh=entry[0].slice(8);
 await s.put('seat:'+kh+':test',{secret_hash:'preserved'});await s.put('network:'+kh+':test',{id:'retained'});
 const change={reference:request.reference,idempotency_key:'upgrade-1234',expected_revision:r.revision,features:['base','lyrics','chords','melody','lessons'],max_public_ips:5};
 const u=await integration(s,update,change,110);assert.equal(u.license_key,r.license_key);assert.equal(u.max_activations,6);assert.equal(u.revision,2);
 assert.equal((await s.get('seat:'+kh+':test')).secret_hash,'preserved');assert.equal((await s.get('network:'+kh+':test')).id,'retained');
 assert.deepEqual((await integration(s,update,change,111)).features,u.features);
 await assert.rejects(integration(s,update,{...change,idempotency_key:'stale-123456'},112),/changed/);
 const found=await integration(s,get,{license_key:r.license_key},113);assert.equal(found.revision,2);assert(!('customer' in found));
});
test('manually created managed licenses can be upgraded by their existing key',async()=>{
 const s=new Store(),key='PN-'+'A'.repeat(32);
 await ownerRegister(s,'/admin/manage-license',{row:{license_id:'MANUAL',license_key:key,status:'active',base:true},operation:'create'},100);
 const u=await integration(s,update,{license_key:key,expected_revision:1,idempotency_key:'manual-upgrade-123',features:['base','melody']},110);
 assert.equal(u.license_id,'MANUAL');assert.deepEqual(u.features,['base','melody']);
});
test('unsupported flags, malformed limits and insecure payment claims cannot grant features',async()=>{
 for(const fields of [{payment:true},{features:['base','unknown']},{features:['lyrics']},{max_public_ips:'3'},{expires_utc:'2027-01-01T12:00'},{status:'anything'}]){
  const s=new Store();await assert.rejects(integration(s,create,{...request,...fields},100));assert.equal(s.rows.size,0);
 }
});
test('API is backend only and its credential cannot authorize owner administration',async()=>{
 const env={INTEGRATION_TOKEN:'integration-fixture-token',ADMIN_TOKEN:'owner-fixture-token',SIGNING_KEY:'fixture'};
 const call=(path,headers={},method='POST')=>worker.fetch(new Request('https://example.test'+path,{method,headers:{'Content-Type':'application/json',...headers},...(method==='POST'?{body:JSON.stringify(request)}:{})}),env,{});
 assert.equal((await call(create)).status,401);
 assert.equal((await call(create,{Authorization:'Bearer '+env.ADMIN_TOKEN})).status,401);
 assert.equal((await call(create,{Authorization:'Bearer '+env.INTEGRATION_TOKEN,Origin:'https://example.test'})).status,403);
 assert.equal((await call('/admin/licenses',{Authorization:'Bearer '+env.INTEGRATION_TOKEN})).status,401);
 const options=await call(create,{},'OPTIONS');assert.equal(options.status,405);assert.equal(options.headers.get('Access-Control-Allow-Origin'),null);
 env.INTEGRATION_TOKEN='';assert.equal((await call(create)).status,503);
});

test('authenticated HTTP create/get/update runs through the deployed routing and registry',async()=>{
 const s=new Store();s.getAlarm=async()=>1;s.setAlarm=async()=>{};
 const env={INTEGRATION_TOKEN:'test-backend-secret',SIGNING_KEY:'test-key'},registry=new LicenseRegistry({storage:s},env);
 env.LICENSES={idFromName:()=>1,get:()=>({fetch:(url,options)=>registry.fetch(new Request(url,options))})};
 const call=async(path,data)=>{const r=await worker.fetch(new Request('https://example.test'+path,{method:'POST',body:JSON.stringify(data),headers:{Authorization:'Bearer '+env.INTEGRATION_TOKEN,'Content-Type':'application/json'}}),env,{});return {status:r.status,body:await r.json()};};
 const r=await call(create,request);assert.equal(r.status,200);assert.equal(r.body.revision,1);
 const found=await call(get,{reference:request.reference});assert.equal(found.body.license_key,r.body.license_key);
 const u=await call(update,{reference:request.reference,idempotency_key:'http-upgrade-123',expected_revision:1,features:['base','melody']});
 assert.equal(u.status,200);assert.deepEqual(u.body.features,['base','melody']);
});
