import test from 'node:test';import assert from 'node:assert/strict';
import {vstProducts} from '../src/vst-products.js';
import {ownerRegister} from '../src/owner-register.js';
class Store{
 constructor(){this.rows=new Map();}
 async get(k){return structuredClone(this.rows.get(k));}async put(k,v){this.rows.set(k,structuredClone(v));}
 async list({prefix='',limit=1000,startAfter}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)&&(!startAfter||k>startAfter)).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit));}
 async transaction(fn){const saved=structuredClone(this.rows);try{return await fn(this);}catch(e){this.rows=saved;throw e;}}
}
const fixture={license_id:'VST-TEST',license_key:'PN-'+'2'.repeat(32),status:'active',max_devices:2,base:true};
test('VSTs default to none and never enter legacy features',async()=>{
 const storage=new Store();const first=await ownerRegister(storage,'/admin/manage-license',{row:fixture,operation:'create'},100);
 assert.deepEqual(first.row.vst_products,[]);
 const second=await ownerRegister(storage,'/admin/manage-license',{row:{...first.row,vst_products:['melodiverse-transcribe']},operation:'update',expected_revision:1},110);
 const policy=await storage.get('license:'+second.row._key_hash);
 assert.deepEqual(policy.features,['base']);assert.deepEqual(policy.vst_products,['melodiverse-transcribe']);
 assert.deepEqual(second.transaction.vst_products,['melodiverse-transcribe']);assert.match(second.transaction.summary,/Added VSTs: Melodiverse Capture/);
 const legacy={...second.row};delete legacy.vst_products;
 const third=await ownerRegister(storage,'/admin/manage-license',{row:legacy,operation:'update',expected_revision:2},120);
 assert.deepEqual(third.row.vst_products,['melodiverse-transcribe']);
 const fourth=await ownerRegister(storage,'/admin/manage-license',{row:{...third.row,vst_products:[]},operation:'update',expected_revision:3},130);
 assert.deepEqual(fourth.row.vst_products,[]);assert.match(fourth.transaction.summary,/Removed VSTs/);
});
test('unknown VST names are rejected and duplicates normalize',()=>{
 assert.throws(()=>vstProducts(['base']),/supported VST/);
 assert.deepEqual(vstProducts(['melodiverse-instruments','melodiverse-instruments']),['melodiverse-instruments']);
});
