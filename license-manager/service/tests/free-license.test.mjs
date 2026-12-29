import test from 'node:test';import assert from 'node:assert/strict';
import {freeLicense} from '../src/free-license.js';
import {FEATURE_KEYS,TERMS} from '../src/pricing.js';
class Store{constructor(){this.rows=new Map()}async get(k){return structuredClone(this.rows.get(k))}async put(k,v){this.rows.set(k,structuredClone(v))}async delete(k){this.rows.delete(k)}async list({prefix=''}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)))}async transaction(fn){const backup=structuredClone(this.rows);try{return await fn(this)}catch(e){this.rows=backup;throw e}}}
const catalog={revision:7,currency:'USD',prices:Object.fromEntries(FEATURE_KEYS.map(k=>[k,Object.fromEntries(TERMS.map(t=>[t,0]))]))};
const sel={features:['base'],term:'lifetime',revision:7,email:'soumalyachowdhury@gmail.com'};
const fixture=()=>{const storage=new Store(),sent=[];const env={SANDBOX_EMAIL:{send:async m=>sent.push(m)},SANDBOX_EMAIL_FROM:'test-receipts@melodiverse.cc'};const call=(path,data,now=1800000000,over={})=>freeLicense(storage,env,path,data,{sandbox:true,bucket:'owner',supplied:catalog,now,...over});return {storage,sent,call,env}};
test('free sandbox challenge verifies email, creates once, records zero dollars, upgrades same license and preserves features',async()=>{
 const {storage,sent,call}=fixture();const c=await call('start',sel);assert.equal(sent.length,1);assert.equal((await storage.list({prefix:'license:'})).size,0);
 const code=sent[0].text.match(/code is ([A-F0-9]{12})/)[1];
 await assert.rejects(call('verify',{challenge:c.challenge,code:'000000000000'}),/invalid/);
 const r=await call('verify',{challenge:c.challenge,code});assert.match(r.license_id,/^TEST-FREE-/);assert.equal(r.amount_paid_minor,0);assert.equal(r.transaction_recorded,true);
 assert.equal((await call('verify',{challenge:c.challenge,code})).license_key,r.license_key);
 const u=await call('upgrade',{...sel,features:['base','lyrics'],license_key:r.license_key});assert.equal(u.license_key,r.license_key);assert.equal(u.license_id,r.license_id);assert.deepEqual(u.features,['base','lyrics']);assert.equal(u.transaction_recorded,true);
 assert.equal((await call('upgrade',{...sel,features:['base','lyrics'],license_key:r.license_key})).transaction_recorded,false);
 assert.equal((await storage.list({prefix:'license:'})).size,1);const tx=[...(await storage.list({prefix:'purchase:'})).values()];assert.equal(tx.length,2);assert(tx.every(x=>x.amount_paid_minor===0&&x.payment_provider==='free'));
});
test('blocks paid selections, unrelated sandbox email, expiration, and invalid keys',async()=>{
 const {storage,sent,call}=fixture();await assert.rejects(call('start',{...sel,email:'other@example.com'}),/owner email/);
 const bad=structuredClone(catalog);bad.prices.base.lifetime=100;
 await assert.rejects(call('start',sel,1800000000,{supplied:bad}),/not all free/);
 const c=await call('start',sel),code=sent[0].text.match(/code is ([A-F0-9]{12})/)[1];
 await assert.rejects(call('verify',{challenge:c.challenge,code},1800000601),/expired/);
 await assert.rejects(call('upgrade',{...sel,license_key:'PN-'+'F'.repeat(32)}),/not eligible/);
 assert.equal((await storage.list({prefix:'license:'})).size,0);
});
test('production mail gated; verifies current server-side catalog and prevents duplicates by verified address',async()=>{
 const {env,storage,sent}=fixture();const live=(path,data)=>freeLicense(storage,env,path,data,{bucket:'ip',now:1800000000});
 await assert.rejects(live('start',sel),/not open/);
 env.FREE_LICENSE_ENABLED='true';env.FREE_EMAIL=env.SANDBOX_EMAIL;
 await storage.put('commerce:pricing:v1',catalog);
 const a=await live('start',sel),code=sent.at(-1).text.match(/code is ([A-F0-9]{12})/)[1],r=await live('verify',{challenge:a.challenge,code});
 const b=await live('start',sel),code2=sent.at(-1).text.match(/code is ([A-F0-9]{12})/)[1],again=await live('verify',{challenge:b.challenge,code:code2});
 assert.equal(again.license_id,r.license_id);assert.equal(again.already_exists,true);assert.equal((await storage.list({prefix:'license:'})).size,1);
});
