// Owner-only purchase history with explicit deletion tombstones for replay safety.
const FEATURES=['base','lyrics','chords','melody','lessons'];
import {VST_PRODUCTS,vstProducts} from './vst-products.js';
const PAYMENT=['amount_paid_minor','currency','paid_at'];
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');
const identity=row=>row.transaction_id?String(row.payment_provider||'unspecified').toLowerCase()+'|'+row.transaction_id:null;
const hasPayment=row=>Boolean(row?.transaction_id||row?.paid_at||row?.amount_paid_minor!=null);
export class PurchaseConflict extends Error{}
async function append(tx,row,kh,revision,now,{source,kind,payment=true,id,summary}={}){
 const entry_id=await hash(id||'license-event|'+kh+'|'+revision);
 const previous=await tx.get('purchase:'+entry_id);
 if(previous?.deleted){if(previous.key_hash!==kh)throw new PurchaseConflict('This payment transaction is already linked to another license.');return null;}
 if(previous){
  if(previous.key_hash!==kh)throw new PurchaseConflict('This payment transaction is already linked to another license.');
  if(payment&&PAYMENT.some(k=>(previous[k]??null)!==(row[k]??null)))throw new PurchaseConflict('This transaction is already recorded with different payment details. Use a new transaction ID for a new purchase.');
  return null;
 }
 const record={entry_id,key_hash:kh,license_id:row.license_id,customer:row.customer||'',email:row.email||'',license_kind:row.license_kind||'individual',features:FEATURES.filter(f=>row[f]),license_revision:revision,expires_utc:row.expires_utc||null,source,kind,summary:summary||(source==='imported_metadata'?'Imported latest saved purchase metadata; earlier changes were not retained.':kind==='license_issued'?'License created.':''),recorded_at:now,transaction_id:payment?row.transaction_id||'':'',payment_provider:payment?row.payment_provider||'':'',amount_paid_minor:payment?row.amount_paid_minor??null:null,currency:payment?row.currency||'':'',paid_at:payment?row.paid_at||'':''};
 record.vst_products=vstProducts(row.vst_products??[]);
 const order=String(9999999999999999n-BigInt(Math.floor(now*1000))).padStart(16,'0')+':'+entry_id;
 await tx.put('purchase:'+entry_id,record);await tx.put('purchase-log:'+order,record);
 return record;
}
const observedKey=async(row,kh)=>'purchase-observed:'+kh+':'+await hash(JSON.stringify([identity(row),...PAYMENT.map(k=>row[k]??null)]));
async function importKnown(tx,previous,kh,now){
 if(!previous||!hasPayment(previous.row))return;
 const row=previous.row,marker=await observedKey(row,kh);
 if(await tx.get(marker))return;
 try{await append(tx,row,kh,previous.revision,now,{source:'imported_metadata',kind:'imported_purchase',id:identity(row)?'payment|'+identity(row):'legacy-payment|'+marker});}
 catch(error){
  if(!(error instanceof PurchaseConflict))throw error;
  await append(tx,row,kh,previous.revision,now,{source:'imported_metadata',kind:'imported_purchase_conflict',id:'legacy-conflict|'+marker});
 }
 await tx.put(marker,true);
}
export async function recordLicensePurchase(tx,row,kh,previous,revision,now,source='manual'){
 await importKnown(tx,previous,kh,now);
 const old=previous?.row;
 if(identity(row)){
  if(old&&identity(row)===identity(old)){
   if(PAYMENT.some(k=>(old[k]??null)!==(row[k]??null)))throw new PurchaseConflict('An existing payment record cannot be overwritten. Use a new transaction ID for a new purchase.');
  }else{
   const receipt=await append(tx,row,kh,revision,now,{source,...changeReason(old,row,true),id:'payment|'+identity(row)});
   await tx.put(await observedKey(row,kh),true);
   if(receipt)return receipt;
  }
 }else if(hasPayment(row)&&(!old||['amount_paid_minor','currency','paid_at','transaction_id','payment_provider'].some(k=>(old[k]??null)!==(row[k]??null)))){
  const receipt=await append(tx,row,kh,revision,now,{source,...changeReason(old,row,true)});
  await tx.put(await observedKey(row,kh),true);return receipt;
 }
 if(!old)return append(tx,row,kh,revision,now,{source,kind:'license_issued',summary:'License created.',payment:false});
 const reason=changeReason(old,row,false);if(reason)return append(tx,row,kh,revision,now,{source,...reason,payment:false});
 return null;
}
function changeReason(old,row,paid){
 if(!old)return {kind:'purchase',summary:'License created; payment recorded.'};
 const labels={base:'Basic',lyrics:'Lyrics',chords:'Chords',melody:'Melody notes',lessons:'Partner lessons'};
 const added=FEATURES.filter(f=>row[f]&&!old[f]),removed=FEATURES.filter(f=>old[f]&&!row[f]);const parts=[];let kind=null;
 const oldVst=vstProducts(old.vst_products??[]),newVst=vstProducts(row.vst_products??[]);
 const addedVst=newVst.filter(id=>!oldVst.includes(id)),removedVst=oldVst.filter(id=>!newVst.includes(id));
 if(addedVst.length||removedVst.length){kind=paid?'upgrade':'feature_change';if(addedVst.length)parts.push('Added VSTs: '+addedVst.map(id=>VST_PRODUCTS[id]).join(', '));if(removedVst.length)parts.push('Removed VSTs: '+removedVst.map(id=>VST_PRODUCTS[id]).join(', '));}
 if(old.status!==row.status){kind=row.status==='active'?'reinstated':row.status==='revoked'?'revoked':'status_change';parts.push(row.status==='active'?'License reinstated':row.status==='revoked'?'License revoked':'Status changed to '+row.status);}
 if(added.length||removed.length){kind??=paid?'upgrade':'feature_change';if(added.length)parts.push('Added features: '+added.map(f=>labels[f]).join(', '));if(removed.length)parts.push('Removed features: '+removed.map(f=>labels[f]).join(', '));}
 const before=old.expires_utc?Date.parse(old.expires_utc):null,after=row.expires_utc?Date.parse(row.expires_utc):null;
 if(before!==after){const extended=before!==null&&after!==null&&after>before;kind??=extended?'renewal':'expiry_change';parts.push(after===null?'Removed expiry':(extended?'Renewed until ':'Expiry set to ')+row.expires_utc);}
 if(paid){kind??='payment';parts.push('Payment recorded');}
 return kind?{kind,summary:parts.join('; ')+'.'}:null;
}
export async function listPurchases(storage,data,now){
 if(data.after&&!/^\d{16}:[a-f0-9]{64}$/.test(data.after))throw new TypeError('Invalid transaction cursor');
 if(data.query!==undefined&&(typeof data.query!=='string'||data.query.length>200))throw new TypeError('Transaction search must be at most 200 characters');
 // Migrate only the latest purchase metadata that actually exists. Never invent
 // earlier payment dates, amounts or feature snapshots that were not retained.
 const migration=await storage.get('purchase-import-state');
 let import_pending=false;
 if(!migration?.done){
  const prefix='owner-register:',page=await storage.list({prefix,limit:100,...(migration?.after?{startAfter:prefix+migration.after}:{})});
  for(const [key,previous]of page)await storage.transaction(tx=>importKnown(tx,previous,key.slice(prefix.length),now));
  import_pending=page.size===100;
  await storage.put('purchase-import-state',{done:!import_pending,after:page.size?[...page.keys()].at(-1).slice(prefix.length):null});
 }
 const prefix='purchase-log:',page=await storage.list({prefix,limit:501,...(data.after?{startAfter:prefix+data.after}:{})});
 const terms=(data.query||'').toLowerCase().trim().split(/\s+/).filter(Boolean);
 const rows=[];let last=null,scanned=0;
 for(const [key,row]of page){
  if(scanned>=500||rows.length>=100)break;
  last=key;scanned++;
  const searchable=[row.license_id,row.customer,row.email,row.transaction_id,row.payment_provider,row.paid_at,row.currency,row.amount_paid_minor,row.license_kind,row.kind,row.summary,...row.features].join(' ').toLowerCase();
  if(terms.every(t=>searchable.includes(t))){const {key_hash,...visible}=row;rows.push(visible);}
 }
 return {rows,next:last&&scanned<page.size?last.slice(prefix.length):null,import_pending,scanned};
}
export async function deletePurchases(storage,data,now){
 if(data.confirm!=='DELETE TRANSACTIONS'||!Array.isArray(data.ids)||!data.ids.length||data.ids.length>50||new Set(data.ids).size!==data.ids.length||data.ids.some(id=>typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)))throw new TypeError('Select 1–50 transactions and confirm deletion');
 return storage.transaction(async tx=>{
  const rows=[];
  for(const id of data.ids){const r=await tx.get('purchase:'+id);if(!r)throw new PurchaseConflict('A selected transaction no longer exists. Reload the history.');if(r.deleted)continue;
   if(r.entry_id!==id||!/^[a-f0-9]{64}$/.test(r.key_hash||'')||!Number.isSafeInteger(r.recorded_at)||r.recorded_at<0)throw new TypeError('Invalid saved transaction');rows.push(r);}
  for(const r of rows){const order=String(9999999999999999n-BigInt(r.recorded_at)*1000n).padStart(16,'0')+':'+r.entry_id;
   await tx.delete('purchase-log:'+order);
   // Keep only an internal deduplication marker. License policy, register and usage are untouched.
   await tx.put('purchase:'+r.entry_id,{entry_id:r.entry_id,key_hash:r.key_hash,deleted:true,deleted_at:now});
  }
  return {deleted:rows.length};
 });
}
