import {FEATURE_KEYS,TERMS} from './pricing.js';
import {stripeCall,SOFTWARE_TAX_CODE,testKey} from './stripe-sandbox.js';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export function taxQuote(catalog,data){
 if(!data||data.country!=='US'||typeof data.zip!=='string'||!/^\d{5}$/.test(data.zip)||!TERMS.includes(data.term)||!Array.isArray(data.features)||!data.features.includes('base')||new Set(data.features).size!==data.features.length||data.features.some(k=>!FEATURE_KEYS.includes(k)))throw new TypeError('Choose features, a term and a five-digit US ZIP code.');
 if(!catalog||catalog.currency!=='USD'||catalog.checkoutEnabled!==false||data.revision!==catalog.revision)throw new TypeError('Prices have changed. Reload the purchase page.');
 const items=FEATURE_KEYS.filter(k=>data.features.includes(k)).map(k=>({key:k,amount:catalog.prices[k][data.term]}));
 if(items.some(i=>!Number.isSafeInteger(i.amount)||i.amount<0))throw new TypeError('Selected prices are unavailable.');
 return {items,subtotal:items.reduce((sum,i)=>sum+i.amount,0),zip:data.zip,revision:catalog.revision};
}
export async function taxPreview(storage,env,catalog,data,bucket,now){
 const q=taxQuote(catalog,data);if(!testKey(env))return reply({error:'Sandbox tax estimate is not configured.'},503);
 // Bounded public test-only requests using a global rolling window and hashed client bucket.
 const allowed=await storage.transaction(async tx=>{
  const minute=Math.floor(now/60),hour=Math.floor(now/3600);
  const g=await tx.get('tax-global');const global=g?.hour===hour?g:{hour,hits:0,clients:{}};
  const k=bucket.slice(0,32),b=global.clients[k]||{minute,hits:0};
  if(global.hits>=200||(b.minute===minute&&b.hits>=12))return false;
  global.hits++;global.clients[k]={minute,hits:b.minute===minute?b.hits+1:1};await tx.put('tax-global',global);return true;
 });if(!allowed)return reply({error:'Tax preview limit reached. Try again shortly.'},429);
 const form=new URLSearchParams({currency:'usd','customer_details[address][country]':'US','customer_details[address][postal_code]':q.zip,'customer_details[address_source]':'billing'});
 const paid=q.items.filter(i=>i.amount>0);if(!paid.length)return reply({sandbox:true,revision:q.revision,subtotal:0,tax:0,total:0,reason:'no_charge'});
 paid.forEach((i,n)=>{const k='line_items['+n+']';form.set(k+'[amount]',String(i.amount));form.set(k+'[reference]',i.key);form.set(k+'[tax_code]',SOFTWARE_TAX_CODE);form.set(k+'[tax_behavior]','exclusive');});
 const calc=await stripeCall(env,'tax/calculations',form,'melodiverse-tax-'+crypto.randomUUID());
 if(calc.currency!=='usd'||!Number.isSafeInteger(calc.tax_amount_exclusive)||calc.tax_amount_exclusive<0||calc.tax_amount_inclusive!==0||calc.amount_total!==q.subtotal+calc.tax_amount_exclusive)throw Error('Unverified tax estimate');
 return reply({sandbox:true,revision:q.revision,subtotal:q.subtotal,tax:calc.tax_amount_exclusive,total:calc.amount_total,reason:calc.tax_amount_exclusive===0?(calc.tax_breakdown?.[0]?.taxability_reason??'zero_tax'):'tax_calculated'});
}
