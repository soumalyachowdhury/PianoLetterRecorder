import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPricing,savePricing,readVstPricing,saveVstPricing} from '../src/pricing.js';
test('pricing is blank by default, owner saves cents, stale/invalid data rejected',async()=>{
 const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async fn=>fn(storage)};
 const initial=await readPricing(storage);assert.equal(initial.prices.base.monthly,null);assert.equal(initial.checkoutEnabled,false);
 const input=structuredClone(initial);input.prices.base.monthly=1234;input.prices.lyrics.lifetime=0;
 const saved=await savePricing(storage,input);assert.equal(saved.revision,1);assert.equal(saved.prices.base.monthly,1234);assert.equal(saved.prices.lyrics.lifetime,0);
 await assert.rejects(savePricing(storage,input),/changed/);
 const invalid=structuredClone(saved);invalid.prices.base.yearly=-1;await assert.rejects(savePricing(storage,invalid),/prices/);
 assert.deepEqual(await readPricing(storage),saved);
});

test('VST prices are blank and separate; no checkout even after draft pricing is saved',async()=>{
 const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async fn=>fn(storage)};
 const original=await readPricing(storage),draft=await readVstPricing(storage);
 assert.equal(Object.keys(draft.prices).length,5);assert.deepEqual(draft.prices['melodiverse-master-mic'],{monthly:100,yearly:1000,lifetime:2000});
 assert.ok(Object.entries(draft.prices).filter(([id])=>id!=='melodiverse-master-mic').every(([,row])=>Object.values(row).every(v=>v===null)));
 draft.prices['melodiverse-transcribe'].monthly=500;
 const saved=await saveVstPricing(storage,draft);assert.equal(saved.checkoutEnabled,false);assert.deepEqual(await readPricing(storage),original);
 await assert.rejects(saveVstPricing(storage,draft),/changed/);
 saved.prices['melodiverse-transcribe'].monthly=0;await assert.rejects(saveVstPricing(storage,saved),/positive/);
});


test('existing VST catalogs gain the planned price without writes or changing existing prices',async()=>{
 const initial=await readVstPricing({get:async()=>null});
 delete initial.prices['melodiverse-master-mic']; initial.revision=4; initial.checkoutEnabled=true; initial.prices['melodiverse-instruments'].monthly=789;
 const stored=structuredClone(initial),map=new Map([['commerce:vst-pricing:v1',stored]]);let writes=0;
 const storage={get:async k=>map.get(k),put:async(k,v)=>{writes++;map.set(k,v)},transaction:async fn=>fn(storage)};
 const migrated=await readVstPricing(storage);assert.equal(writes,0);assert.deepEqual(stored,initial);assert.equal(migrated.revision,4);assert.equal(migrated.checkoutEnabled,true);assert.equal(migrated.prices['melodiverse-instruments'].monthly,789);assert.deepEqual(migrated.prices['melodiverse-master-mic'],{monthly:100,yearly:1000,lifetime:2000});
 migrated.prices['melodiverse-master-mic'].monthly=250;const saved=await saveVstPricing(storage,migrated);assert.equal(saved.revision,5);assert.equal((await readVstPricing(storage)).prices['melodiverse-master-mic'].monthly,250);await assert.rejects(saveVstPricing(storage,migrated),/changed/);
});
