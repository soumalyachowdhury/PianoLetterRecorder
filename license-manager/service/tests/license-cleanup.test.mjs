import test from 'node:test';import assert from 'node:assert/strict';
import {deleteLicenses} from '../src/license-cleanup.js';import {ownerRegister} from '../src/owner-register.js';import worker,{LicenseRegistry} from '../src/worker.js';
class Store{
 rows=new Map();async get(k){return structuredClone(this.rows.get(k));}async put(k,v){this.rows.set(k,structuredClone(v));}async delete(k){for(const x of Array.isArray(k)?k:[k])this.rows.delete(x);}async list({prefix='',limit=1000,startAfter}={}){return new Map([...this.rows].sort(([a],[b])=>a.localeCompare(b)).filter(([k])=>k.startsWith(prefix)&&(!startAfter||k>startAfter)).slice(0,limit));}async transaction(fn){const old=structuredClone(this.rows);try{return await fn(this);}catch(e){this.rows=old;throw e;}}async getAlarm(){return 1;}
}
const a='a'.repeat(64),b='b'.repeat(64),key='PN-'+'A'.repeat(32);
const row=(kh,id='MAIN-A')=>({key_hash:kh,license_id:id,revision:1});
const request=licenses=>({licenses,confirm:'DELETE LICENSES AND USAGE'});
async function seed(s,kh,id){await s.put('owner-register:'+kh,{revision:1,row:{license_id:id,license_key:key}});await s.put('license:'+kh,{license_id:id});}
test('main deletion removes paginated usage, policy and register while keeping other licenses and purchase history',async()=>{
 const s=new Store();await seed(s,a,'MAIN-A');await seed(s,b,'MAIN-B');
 for(const prefix of ['seat:','network:','usage:','daily:','session:'])for(let n=0;n<260;n++)await s.put(prefix+a+':'+n,{test:true});
 for(const prefix of ['calls:','totals:'])await s.put(prefix+a,{count:10});await s.put('usage:'+b+':keep',{keep:true});await s.put('purchase-log:fixture',{key_hash:a});
 const r=await deleteLicenses(s,request([row(a)]),100);assert.equal(r.deleted,1);assert.equal(r.usage_records_deleted,1302);
 for(const prefix of ['seat:','network:','usage:','daily:','session:'])assert.equal((await s.list({prefix:prefix+a+':'})).size,0);
 for(const prefix of ['license:','owner-register:','totals:','calls:'])assert.equal(await s.get(prefix+a),undefined);
 assert.ok(await s.get('license:'+b));assert.ok(await s.get('usage:'+b+':keep'));assert.ok(await s.get('purchase-log:fixture'));
 assert.equal((await deleteLicenses(s,request([row(a)]),101)).deleted,0);
});
test('stale selections, duplicate IDs and missing confirmation cannot delete any selected row',async()=>{
 const s=new Store();await seed(s,a,'MAIN-A');await seed(s,b,'MAIN-B');await s.put('owner-register:'+b,{revision:2,row:{license_id:'MAIN-B'}});
 await assert.rejects(deleteLicenses(s,request([row(a),row(b,'MAIN-B')]),100),/changed/);assert.ok(await s.get('license:'+a));
 await assert.rejects(deleteLicenses(s,request([row(a),row(a)]),100),/Invalid/);await assert.rejects(deleteLicenses(s,{licenses:[row(a)]},100),/confirm/);assert.ok(await s.get('license:'+a));
});
test('deleted keys cannot be recreated through managed license creation',async()=>{
 const s=new Store();const result=await ownerRegister(s,'/admin/manage-license',{operation:'create',row:{license_id:'MAIN-A',license_key:key,status:'active',base:true}},100);const kh=result.row._key_hash;
 await deleteLicenses(s,request([{key_hash:kh,license_id:'MAIN-A',revision:1}]),101);
 await assert.rejects(ownerRegister(s,'/admin/manage-license',{operation:'create',row:{license_id:'MAIN-A',license_key:key,status:'active',base:true}},102),/deleted/);
});
test('HTTP deletion requires owner auth, rejects stale rows, then disables activation and refresh without recreating usage',async()=>{
 const s=new Store(),env={ADMIN_TOKEN:'owner-test-only',SIGNING_KEY:'fixture',INTEGRATION_TOKEN:'backend-test-only'},registry=new LicenseRegistry({storage:s},env);
 env.LICENSES={idFromName:n=>n,get:()=>({fetch:(url,opts)=>registry.fetch(new Request(url,opts))})};
 const saved=await ownerRegister(s,'/admin/manage-license',{operation:'create',row:{license_id:'MAIN-A',license_key:key,status:'active',base:true}},100),kh=saved.row._key_hash;
 const call=(path,data,token)=>worker.fetch(new Request('https://example.test'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)}),env,{});
 const data=request([{key_hash:kh,license_id:'MAIN-A',revision:1}]);
 assert.equal((await call('/admin/delete-licenses',data)).status,401);assert.equal((await call('/admin/delete-licenses',data,env.INTEGRATION_TOKEN)).status,401);
 assert.equal((await call('/admin/delete-licenses',request([{...data.licenses[0],revision:2}]),env.ADMIN_TOKEN)).status,409);
 assert.equal((await call('/admin/delete-licenses',data,env.ADMIN_TOKEN)).status,200);
 for(const path of ['/activate','/refresh'])assert.equal((await call(path,{installation:'c'.repeat(32),license_key:key,key_hash:kh,activation_secret:'old'})).status,403);
 assert.equal(await s.get('calls:'+kh),undefined);assert.equal((await s.list({prefix:'usage:'+kh+':'})).size,0);
 assert.equal((await call('/admin/upsert',{key_hash:kh},env.ADMIN_TOKEN)).status,409);
});
