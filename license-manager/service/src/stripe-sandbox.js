import {cleanupSandbox} from './sandbox-cleanup.js';
import {FEATURE_KEYS,TERMS,readPricing,savePricing} from './pricing.js';
import {normalizeRow,saveManagedRow} from './owner-register.js';
export const SOFTWARE_TAX_CODE='txcd_10202000';
const OWNER='soumalyachowdhury@gmail.com';
const ORIGIN='https://pn-license-manager.piano-lessons-84b215718d.workers.dev';
const NAMES={base:'Basic',lyrics:'Lyrics',chords:'Chord transcription',melody:'Melody transcription',lessons:'Partner lessons'};
const PRICE_ROWS=[[499,4999,9999],[199,1999,3999],[299,2999,5999],[299,2999,5999],[399,3999,7999]];
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const bytes=s=>new TextEncoder().encode(s);
const hex=buffer=>[...new Uint8Array(buffer)].map(v=>v.toString(16).padStart(2,'0')).join('');
const rand=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const validId=(s,p)=>typeof s==='string'&&s.startsWith(p)&&/^[a-zA-Z0-9_]+$/.test(s)&&s.length<200;
const utc=n=>new Date(n*1000).toISOString();
const ownerMail=()=>OWNER;
export function temporaryPrices(){return Object.fromEntries(FEATURE_KEYS.map((f,i)=>[f,Object.fromEntries(TERMS.map((t,j)=>[t,PRICE_ROWS[i][j]]))]));}
export async function sandboxPricing(storage){
 const catalog=await readPricing(storage);if(catalog.revision)return catalog;
 try{return await savePricing(storage,{revision:0,currency:'USD',prices:temporaryPrices()});}catch(e){const c=await readPricing(storage);if(c.revision)return c;throw e;}
}
export function testKey(env){return /^rk_test_[A-Za-z0-9]+$/.test(env.STRIPE_SANDBOX_KEY||'');}
export async function stripeCall(env,path,form,idem){
 if(!testKey(env))throw Error('Restricted sandbox key not configured');
 const headers={Authorization:'Bearer '+env.STRIPE_SANDBOX_KEY,'Stripe-Version':'2026-12-16.endive'};
 if(form){headers['Content-Type']='application/x-www-form-urlencoded';headers['Idempotency-Key']=idem;}
 const resp=await fetch('https://api.stripe.com/v1/'+path,{method:form?'POST':'GET',headers,...(form?{body:form.toString()}: {})});
 const value=await resp.json();if(!resp.ok)throw Error('Stripe sandbox request failed ('+resp.status+')'+(value.error?.code?' '+String(value.error.code).slice(0,60):''));
 if(value.livemode!==false)throw Error('Only Stripe test objects allowed');
 return value;
}
export async function verifyStripeEvent(raw,signature,secret,now){
 if(typeof secret!=='string'||!secret.startsWith('whsec_')||typeof signature!=='string')return null;
 const fields=signature.split(',').map(x=>x.split('='));const timestamps=fields.filter(x=>x[0]==='t');if(timestamps.length!==1)return null;
 const t=timestamps[0][1];if(!/^\d{10}$/.test(t)||Math.abs(now-Number(t))>300)return null;
 const key=await crypto.subtle.importKey('raw',bytes(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const signatures=fields.filter(x=>x[0]==='v1'&&/^[a-f0-9]{64}$/.test(x[1]));
 let valid=false;for(const sig of signatures){const b=Uint8Array.from(sig[1].match(/../g),x=>parseInt(x,16));if(await crypto.subtle.verify('HMAC',key,b,bytes(t+'.'+raw)))valid=true;}
 if(!valid)return null;try{const event=JSON.parse(raw);return event.livemode===false&&validId(event.id,'evt_')?event:null;}catch{return null;}
}
export function quote(catalog,data,existing){
 if(!TERMS.includes(data.term)||typeof data.renew!=='boolean'||(data.term==='lifetime'&&data.renew))throw new TypeError('Choose a valid term and renewal option');
 if(!Array.isArray(data.features)||!data.features.length||new Set(data.features).size!==data.features.length||data.features.some(f=>!FEATURE_KEYS.includes(f)))throw new TypeError('Choose valid features');
 if(existing){
  if(data.term!=='lifetime'||existing.term!=='lifetime'||data.renew||existing.features.some(f=>data.features.includes(f)))throw new TypeError('Sandbox upgrades add unowned lifetime features to a lifetime license');
 }else if(!data.features.includes('base'))throw new TypeError('Basic is required');
 const amounts=data.features.map(f=>catalog.prices[f][data.term]);if(amounts.some(a=>!Number.isSafeInteger(a)||a<0))throw new TypeError('Price unavailable');
 const total=amounts.reduce((a,b)=>a+b,0);if(total<50)throw new TypeError('Sandbox order must total at least 50 cents');
 return {features:FEATURE_KEYS.filter(f=>data.features.includes(f)),term:data.term,renew:data.renew,total,amounts:Object.fromEntries(data.features.map((f,i)=>[f,amounts[i]])),revision:catalog.revision};
}
export function checkoutForm(order){
 const f=new URLSearchParams();const recurring=order.renew;f.set('mode',recurring?'subscription':'payment');f.set('success_url',order.appReturn?'https://piano-license-service.piano-lessons-84b215718d.workers.dev/purchase/return':ORIGIN+'/?sandbox_session={CHECKOUT_SESSION_ID}#sandbox');f.set('cancel_url',order.appReturn?'https://piano-license-service.piano-lessons-84b215718d.workers.dev/purchase/return':ORIGIN+'/#sandbox');f.set('customer_email',OWNER);f.set('client_reference_id',order.id);f.set('metadata[sandbox_order]',order.id);f.set('allowed_payment_method_types[0]','card');f.set('adaptive_pricing[enabled]','false');if(order.taxEnabled){f.set('automatic_tax[enabled]','true');f.set('billing_address_collection','required');}
 if(recurring)f.set('subscription_data[metadata][sandbox_order]',order.id);
 order.features.forEach((feature,i)=>{const k='line_items['+i+']';f.set(k+'[quantity]','1');f.set(k+'[price_data][currency]','usd');f.set(k+'[price_data][unit_amount]',String(order.amounts[feature]));f.set(k+'[price_data][product_data][name]','TEST - Piano Letter Recorder: '+NAMES[feature]);if(order.taxEnabled){f.set(k+'[price_data][tax_behavior]','exclusive');f.set(k+'[price_data][product_data][tax_code]',SOFTWARE_TAX_CODE);}if(recurring)f.set(k+'[price_data][recurring][interval]',order.term==='monthly'?'month':'year');});
 return f;
}
export async function start(storage,env,data,now){
 const existing=data.upgrade?await storage.get('sandbox-license:'+data.upgrade):null;if(data.upgrade&&(!existing||existing.deleted))throw new TypeError('Sandbox license not found');
 const catalog=await sandboxPricing(storage),q=quote(catalog,data,existing),id=data.appOrderId||rand(),order={...q,id,created:now,taxEnabled:true,upgrade:data.upgrade||null,reference:existing?.reference||id,appReturn:data.appReturn===true};
 await storage.put('sandbox-order:'+id,order);
 const session=await stripeCall(env,'checkout/sessions',checkoutForm(order),'melodiverse-test-'+id);
 if(!validId(session.id,'cs_test_')||typeof session.url!=='string'||new URL(session.url).origin!=='https://checkout.stripe.com')throw Error('Invalid sandbox checkout');
 await storage.put('sandbox-order:'+id,{...order,session:session.id});return {url:session.url,session:session.id,order:id,total:q.total};
}
const subId=invoice=>invoice.parent?.subscription_details?.subscription??invoice.subscription;
const invOrder=invoice=>invoice.parent?.subscription_details?.metadata?.sandbox_order??invoice.subscription_details?.metadata?.sandbox_order;
function termEnd(now,term){const d=new Date(now*1000),day=d.getUTCDate();d.setUTCDate(1);if(term==='monthly')d.setUTCMonth(d.getUTCMonth()+1);else d.setUTCFullYear(d.getUTCFullYear()+1);const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,max));return Math.floor(d.getTime()/1000);}
function invoiceEnd(invoice,now){const ends=invoice.lines?.data?.map(x=>x.period?.end).filter(x=>Number.isSafeInteger(x)&&x>now-366*86400)||[];if(!ends.length||invoice.lines?.has_more)throw Error('Missing subscription billing period');return Math.max(...ends);}
export function validTaxPayment(order,payment){const tax=payment.tax??0;return Number.isSafeInteger(tax)&&tax>=0&&payment.amount===order.total+tax&&(!order.taxEnabled?tax===0:payment.subtotal===order.total);}
function receiptText(order,license,payment,owner){return ['MELODIVERSE — TEST RECEIPT (no money collected)',owner?'Owner copy':'Sample buyer copy','Order: '+order.id,'Transaction: '+payment.id,'Subtotal (simulated): USD '+(order.total/100).toFixed(2),'Tax (simulated): USD '+((payment.tax??0)/100).toFixed(2),'Amount (simulated): USD '+(payment.amount/100).toFixed(2),'Term: '+order.term+(order.renew?' (automatic renewal)':''),'Features: '+license.features.map(x=>NAMES[x]).join(', '),'Sandbox license ID: '+license.license_id,owner?'':'Sandbox license key: '+license.license_key,'Expiry: '+(license.expires_utc||'Lifetime'),'This test license cannot activate production software.'].filter(Boolean).join('\n');}
// License, payment ledger, and receipt outbox commit together in the isolated registry.
// A stable transaction identifier prevents duplicate fulfillment from retries or reordered events.
export async function fulfill(storage,order,payment,now){
 if(!Number.isSafeInteger(payment.amount)||!validTaxPayment(order,payment)||!validId(payment.id,order.renew?'in_':'pi_')||!Number.isSafeInteger(payment.paidAt))throw new TypeError('Payment does not match order');
 if(order.renew&&(!validId(payment.subscription,'sub_')||!Number.isSafeInteger(payment.periodEnd)))throw new TypeError('Invalid paid subscription period');
 const fresh=await normalizeRow({license_key:'PN-'+rand().toUpperCase(),license_id:'TEST-'+rand().slice(0,24),status:'active',limit_mode:'public_ips',max_public_ips:2,max_activations:0,base:true,license_kind:'individual'});
 return storage.transaction(async tx=>{
  const prior=await tx.get('sandbox-payment:'+payment.id);if(prior){if(prior.order!==order.id)throw Error('Payment already bound to another order');return prior;}
  const current=await tx.get('sandbox-license:'+order.reference);
  if(current?.deleted)return {ignored:true,deleted:true,order:order.id,reference:order.reference};
  if(order.upgrade&&!current)throw Error('Missing test license');
  if(current&&current.term!==order.term)throw Error('Sandbox mixed terms are unsupported');
  if(current&&!order.upgrade&&current.order!==order.id)throw Error('Unexpected existing license');
  if(current&&order.renew&&current.subscription!==payment.subscription)throw Error('Subscription mismatch');
  const old=current?await tx.get('owner-register:'+current.kh):null;if(current&&!old)throw Error('Missing registry row');
  if(order.upgrade&&order.features.some(f=>old?.row[f]))throw Error('Feature already owned; manual refund review required');
  const features=FEATURE_KEYS.filter(f=>order.features.includes(f)||old?.row[f]);
  let expires=null;if(order.term!=='lifetime')expires=order.renew?Math.max(payment.periodEnd,current?.periodEnd||0):termEnd(payment.paidAt,order.term);
  const raw={...(old?.row||fresh.row),customer:'Melodiverse sandbox buyer',email:ownerMail(),amount_paid_minor:payment.amount,currency:'USD',paid_at:utc(payment.paidAt),transaction_id:payment.id,payment_provider:'stripe-test',expires_utc:expires?utc(expires):''};
  for(const f of FEATURE_KEYS)raw[f]=features.includes(f);
  const norm=await normalizeRow(raw);
  const saved=await saveManagedRow(tx,'/admin/manage-license',{operation:old?'update':'create',expected_revision:old?.revision??null,purchase_source:'api'},norm,now);
  const license={reference:order.reference,order:current?.order||order.id,kh:norm.kh,term:order.term,features,subscription:payment.subscription??null,periodEnd:expires,license_id:saved.row.license_id,license_key:saved.row.license_key,expires_utc:saved.row.expires_utc};
  await tx.put('sandbox-license:'+order.reference,license);
  const result={order:order.id,transaction:payment.id,license:license.license_id,reference:license.reference,amount:payment.amount,subtotal:order.total,tax:payment.tax??0,features,expires_utc:license.expires_utc,history_entry_id:saved.transaction?.entry_id||null};
  await tx.put('sandbox-payment:'+payment.id,result);await tx.put('app-fulfilled:'+order.id,result);
  await tx.put('sandbox-receipt:'+payment.id,{transaction:payment.id,buyer:{state:'pending',text:receiptText(order,license,payment,false)},owner:{state:'pending',text:receiptText(order,license,payment,true)}});
  return result;
 });
}
async function paymentFromInvoice(env,id,order,now){
 if(!validId(id,'in_'))throw Error('Invoice missing');
 const inv=await stripeCall(env,'invoices/'+id);
 if(inv.id!==id||inv.status!=='paid'||inv.currency!=='usd'||(!order.taxEnabled&&inv.amount_paid!==order.total)||invOrder(inv)!==order.id||!validId(subId(inv),'sub_'))throw Error('Invoice is not a matching paid sandbox order');
 const tax=order.taxEnabled?inv.amount_paid-inv.total_excluding_tax:0;if(order.taxEnabled&&(inv.automatic_tax?.enabled!==true||inv.automatic_tax?.status!=='complete'||inv.total_excluding_tax!==order.total||inv.total!==inv.amount_paid||!Array.isArray(inv.total_taxes)||inv.total_taxes.reduce((n,t)=>n+t.amount,0)!==tax||tax<0))throw Error('Invoice tax not confirmed');
 return {id,amount:inv.amount_paid,tax,subtotal:order.total,paidAt:inv.status_transitions?.paid_at,periodEnd:invoiceEnd(inv,now),subscription:subId(inv)};
}
async function sendReceipt(storage,env,transaction){
 const name='sandbox-receipt:'+transaction;let receipt=await storage.get(name);if(!receipt)return;
 if(!env.SANDBOX_EMAIL||!env.SANDBOX_EMAIL_FROM)return;
 for(const role of ['buyer','owner']){
  const attempt=await storage.transaction(async tx=>{const r=await tx.get(name);if(r?.[role]?.state!=='pending')return null;r[role].state='sending';await tx.put(name,r);return r[role].text;});if(!attempt)continue;
  let state='sent',messageId=null;
  try{const info=await env.SANDBOX_EMAIL.send({from:env.SANDBOX_EMAIL_FROM,to:OWNER,subject:'[TEST] Melodiverse '+(role==='owner'?'owner copy':'buyer receipt')+' '+transaction,text:attempt});messageId=info?.messageId||null;}catch{state='delivery-review';}
  await storage.transaction(async tx=>{const r=await tx.get(name);r[role].state=state;r[role].messageId=messageId;await tx.put(name,r);});
 }
}
export async function reconcile(storage,env,id,now){
 if(!validId(id,'cs_test_'))throw new TypeError('Invalid sandbox session');
 const session=await stripeCall(env,'checkout/sessions/'+id);
 const order=await storage.get('sandbox-order:'+session.metadata?.sandbox_order);
 if(!order||order.session!==id||session.client_reference_id!==order.id||session.status!=='complete'||session.payment_status!=='paid'||session.currency!=='usd'||(!order.taxEnabled&&session.amount_total!==order.total)||session.mode!==(order.renew?'subscription':'payment'))throw Error('Sandbox payment not confirmed');
 const tax=order.taxEnabled?session.total_details?.amount_tax:0;if(order.taxEnabled&&(session.automatic_tax?.enabled!==true||session.automatic_tax?.status!=='complete'||session.amount_subtotal!==order.total||!Number.isSafeInteger(tax)||tax<0||session.amount_total!==order.total+tax||session.total_details?.amount_discount!==0||session.total_details?.amount_shipping!==0))throw Error('Checkout tax not confirmed');
 let payment;if(order.renew){payment=await paymentFromInvoice(env,session.invoice,order,now);if(payment.subscription!==session.subscription)throw Error('Subscription mismatch');}
 else{const pi=await stripeCall(env,'payment_intents/'+session.payment_intent);if(pi.id!==session.payment_intent||pi.status!=='succeeded'||pi.currency!=='usd'||pi.amount_received!==session.amount_total)throw Error('Payment intent not confirmed');payment={id:pi.id,amount:pi.amount_received,tax,subtotal:order.total,paidAt:pi.created};}
 const result=await fulfill(storage,order,payment,now);await sendReceipt(storage,env,payment.id);return result;
}
async function webhook(storage,env,event,now){
 const obj=event.data?.object;if(event.type==='checkout.session.completed' || event.type==='checkout.session.async_payment_succeeded'){
  if(!obj?.metadata?.sandbox_order)return {ignored:true};return reconcile(storage,env,obj.id,now);
 }
 if(event.type==='invoice.paid'){
  const orderId=invOrder(obj);if(!orderId)return {ignored:true};
  const order=await storage.get('sandbox-order:'+orderId);if(!order?.renew)return {ignored:true};
  // First invoice may arrive before Checkout; confirm the initial session before renewals.
  const current=await storage.get('sandbox-license:'+order.reference);if(!current)throw Error('Awaiting initial Checkout fulfillment');
  const payment=await paymentFromInvoice(env,obj.id,order,now);if(payment.subscription!==current.subscription)throw Error('Subscription mismatch');
  const result=await fulfill(storage,order,payment,now);await sendReceipt(storage,env,payment.id);return result;
 }
 return {ignored:true};
}
export async function sandboxRoute(storage,env,path,data,now){
 if(path==='/admin/sandbox-delete')return cleanupSandbox(storage,data,now);
 if(path==='/admin/sandbox-state'){
  const catalog=await sandboxPricing(storage),licenses=[...(await storage.list({prefix:'sandbox-license:',limit:1000})).values()].filter(r=>!r.deleted),payments=[...(await storage.list({prefix:'sandbox-payment:',limit:1000})).values()].filter(r=>!r.deleted),receipts=[...(await storage.list({prefix:'sandbox-receipt:',limit:100})).values()].map(r=>({transaction:r.transaction,buyer:r.buyer.state,owner:r.owner.state}));
  return {catalog,ready:testKey(env),webhookConfigured:typeof env.STRIPE_SANDBOX_WEBHOOK==='string'&&env.STRIPE_SANDBOX_WEBHOOK.startsWith('whsec_'),mailConfigured:!!(env.SANDBOX_EMAIL&&env.SANDBOX_EMAIL_FROM),licenses,payments,receipts};
 }
 if(path==='/admin/sandbox-prices')return savePricing(storage,data);
 if(path==='/admin/sandbox-start')return start(storage,env,data,now);
 if(path==='/admin/sandbox-reconcile')return reconcile(storage,env,data.session,now);
 if(path==='/admin/sandbox-send'){await sendReceipt(storage,env,data.transaction);return {ok:true};}
 if(path==='/internal/sandbox-webhook')return webhook(storage,env,data,now);
 throw new TypeError('Unknown sandbox operation');
}
