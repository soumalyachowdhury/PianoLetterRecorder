import test from 'node:test';
import assert from 'node:assert/strict';
import {syncApplePrices,APPLE_PRICES_KEY} from '../src/apple-pricing.js';
function fixture(exact=true){
 const values=new Map([['commerce:pricing:v1',{revision:5,currency:'USD',prices:Object.fromEntries(['base','lyrics','chords','melody','lessons'].map(f=>[f,{monthly:100,yearly:1200,lifetime:5000}]))}]]),calls=[];
 const storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,structuredClone(v))};
 const fetcher=async(url,options)=>{
  const path=new URL(url).pathname,body=options.body?JSON.parse(options.body):null;calls.push({path,body});
  if(path.endsWith('/inAppPurchasesV2'))return Response.json({data:['base','lessons'].map(f=>({id:f+'-lifetime',attributes:{productId:'com.pianoletterrecorder.mobile.'+f+'.lifetime',state:'MISSING_METADATA'}}))});
  if(path.endsWith('/subscriptionGroups'))return Response.json({data:['base','lessons'].map(f=>({id:f+'-group',attributes:{referenceName:'Piano '+f}}))});
  if(path.endsWith('/subscriptions')){const f=path.includes('lessons-group')?'lessons':'base';return Response.json({data:['monthly','yearly'].map(t=>({id:f+'-'+t,attributes:{productId:'com.pianoletterrecorder.mobile.'+f+'.'+t,state:'MISSING_METADATA'}}))});}
  if(path.endsWith('/planAvailabilities'))return Response.json({data:[{attributes:{planType:'UPFRONT'}}]});
  if(path.endsWith('Localizations'))return Response.json({data:[{attributes:{locale:'en-US'}}]});
  if(path.endsWith('/pricePoints')){const id=path.split('/').at(-2).split('-').at(-1);return Response.json({data:[{id:'price-'+id,attributes:{customerPrice:exact?({monthly:'1.00',yearly:'12.00',lifetime:'50.00'}[id]):'0.99'}}]});}
  if(path==='/v1/subscriptionPrices'||path==='/v1/inAppPurchasePriceSchedules')return Response.json({data:{id:'saved'}});
  throw Error('Unexpected Apple request '+path);
 };
 return {storage,values,calls,options:{fetcher,sign:async()=> 'fixture',now:1}};
}
test('publishes exact requested prices only for implemented mobile features',async()=>{
 const f=fixture(),r=await syncApplePrices(f.storage,{ASC_APP_ID:'app'},{revision:5},f.options);
 assert.equal(r.complete,true);assert.equal(r.rows.filter(r=>r.state==='submitted').length,6);assert.equal(r.rows.filter(r=>r.state==='not-offered').length,3);
 const prices=f.calls.filter(c=>c.path==='/v1/subscriptionPrices');assert.equal(prices.length,4);assert(prices.every(c=>c.body.data.attributes.preserveCurrentPrice));assert(prices.every(c=>c.body.data.attributes.planType==='UPFRONT'));
 assert.equal(f.values.get(APPLE_PRICES_KEY).revision,5);
});
test('no silent rounding to a different Apple price point',async()=>{
 const f=fixture(false),r=await syncApplePrices(f.storage,{ASC_APP_ID:'app'},{revision:5},f.options);
 assert.equal(r.complete,false);assert.equal(r.rows.filter(r=>r.state==='needs-price-point').length,6);assert(!f.calls.some(c=>c.path==='/v1/subscriptionPrices'));
});
test('stale admin revision cannot publish prices',async()=>{
 const f=fixture();await assert.rejects(syncApplePrices(f.storage,{},{revision:4},f.options),/Prices changed/);assert.equal(f.calls.length,0);
});
