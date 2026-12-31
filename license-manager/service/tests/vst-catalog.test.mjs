import test from 'node:test';
import assert from 'node:assert/strict';
import {VST_PRODUCTS, draftFeed, vstEntitlements, vstLeaseFields} from '../src/vst-catalog.js';
const kh='a'.repeat(64);
function fixture(){
 const map=new Map([['license:'+kh,{status:'active',features:['base','lyrics'],license_id:'PN-TEST'}],['owner-register:'+kh,{revision:7,row:{license_id:'PN-TEST',customer:'Fake test',base:true,lyrics:true,amount_paid_minor:100,transaction_id:'existing-payment'}}],['purchase:existing-payment',{amount_paid_minor:100}]]);
 const storage={get:async k=>structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),transaction:async fn=>{const before=new Map(map);try{return await fn(storage)}catch(e){map.clear();for(const [k,v] of before)map.set(k,v);throw e;}}};
 return {storage,map};
}
test('all draft products have unset prices and no checkout or artifacts',()=>{
 assert.equal(VST_PRODUCTS.length,4);
 for(const p of VST_PRODUCTS){assert.equal(p.price,null);assert.equal(p.checkout_enabled,false);assert.equal(p.download_enabled,false);assert.deepEqual(draftFeed(p.id).artifacts,{});assert.equal(draftFeed(p.id).available,false);}
});
test('existing key starts with no VSTs; only requested grant changes; existing features and payment preserved',async()=>{
 const {storage,map}=fixture(),read=()=>vstEntitlements(storage,'/admin/vst-entitlements',{key_hash:kh},1),save=(enabled,revision)=>vstEntitlements(storage,'/admin/vst-entitlements-save',{key_hash:kh,enabled,expected_revision:revision},2);
 const before=structuredClone(map.get('license:'+kh)),previous=structuredClone(map.get('owner-register:'+kh));
 assert.deepEqual((await read()).enabled,[]);
 const ids=[VST_PRODUCTS[0].id,VST_PRODUCTS[2].id];assert.deepEqual((await save(ids,0)).enabled,ids);
 assert.equal((await save(ids,1)).changed,false);
 await assert.rejects(save([VST_PRODUCTS[1].id],0),/changed/);
 await assert.rejects(save(['unknown'],1),/Unknown/);
 await assert.rejects(save([ids[0],ids[0]],1),/duplicate/);
 assert.deepEqual((await read()).enabled,ids);
 assert.deepEqual(map.get('license:'+kh),before);
 assert.deepEqual(map.get('owner-register:'+kh),previous);
 assert.equal(map.get('purchase:existing-payment').amount_paid_minor,100);
 const events=[...map].filter(([k])=>k.startsWith('purchase-log:')).map(([,v])=>v);
 assert.equal(events.length,1);assert.deepEqual(events[0].vst_products,ids);assert.equal(events[0].amount_paid_minor,null);assert.equal(events[0].transaction_id,'');assert.deepEqual(events[0].features,['base','lyrics']);
 await save([ids[0]],1);assert.equal([...map.keys()].filter(k=>k.startsWith('purchase-log:')).length,2);
 await storage.put('license-deleted:'+kh,true);await assert.rejects(read(),/existing/);
});

test('legacy lease gets no additional fields; opted-in VST lease has canonical allowlist and no release access',async()=>{
 const {storage}=fixture();
 await storage.put('vst-entitlements:'+kh,{revision:1,enabled:['melodiverse-transcribe','not-a-vst','base']});
 assert.deepEqual(await vstLeaseFields(storage,kh,undefined),{});
 assert.deepEqual(await vstLeaseFields(storage,kh,false),{});
 const fields=await vstLeaseFields(storage,kh,true);
 assert.deepEqual(fields,{vst_products:['melodiverse-transcribe'],vst_available_products:[]});
 assert.equal('features' in fields,false);
 assert.equal(VST_PRODUCTS[2].id,'melodiverse-transcribe');
});
