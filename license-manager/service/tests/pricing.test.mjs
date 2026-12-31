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
 assert.equal(Object.keys(draft.prices).length,4);assert.ok(Object.values(draft.prices).every(row=>Object.values(row).every(v=>v===null)));
 draft.prices['melodiverse-transcribe'].monthly=500;
 const saved=await saveVstPricing(storage,draft);assert.equal(saved.checkoutEnabled,false);assert.deepEqual(await readPricing(storage),original);
 await assert.rejects(saveVstPricing(storage,draft),/changed/);
 saved.prices['melodiverse-transcribe'].monthly=0;await assert.rejects(saveVstPricing(storage,saved),/positive/);
});

