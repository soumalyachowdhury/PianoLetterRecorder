import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPricing,savePricing} from '../src/pricing.js';
test('pricing is blank by default, owner saves cents, stale/invalid data rejected',async()=>{
 const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async fn=>fn(storage)};
 const initial=await readPricing(storage);assert.equal(initial.prices.base.monthly,null);assert.equal(initial.checkoutEnabled,false);
 const input=structuredClone(initial);input.prices.base.monthly=1234;input.prices.lyrics.lifetime=0;
 const saved=await savePricing(storage,input);assert.equal(saved.revision,1);assert.equal(saved.prices.base.monthly,1234);assert.equal(saved.prices.lyrics.lifetime,0);
 await assert.rejects(savePricing(storage,input),/changed/);
 const invalid=structuredClone(saved);invalid.prices.base.yearly=-1;await assert.rejects(savePricing(storage,invalid),/prices/);
 assert.deepEqual(await readPricing(storage),saved);
});
