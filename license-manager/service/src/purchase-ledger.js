// Owner-only append-only history. Amounts are supplied metadata, not payment verification.
const FEATURES=['base','lyrics','chords','melody','lessons'];
const PAYMENT=['amount_paid_minor','currency','paid_at'];
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),b=>b.toString(16).padStart(2,'0')).join('');
const identity=row=>row.transaction_id?String(row.payment_provider||'unspecified').toLowerCase()+'|'+row.transaction_id:null;
const hasPayment=row=>Boolean(row?.transaction_id||row?.paid_at||row?.amount_paid_minor!=null);
export class PurchaseConflict extends Error{}
async function append(tx,row,kh,revision,now,{source,kind,payment=true,id}={}){
 const entry_id=await hash(id||'license-event|'+kh+'|'+revision);
 const previous=await tx.get('purchase:'+entry_id);
 if(previous){
  if(previous.key_hash!==kh)throw new PurchaseConflict('This payment transaction is already linked to another license.');
  if(payment&&PAYMENT.some(k=>(previous[k]??null)!==(row[k]??null)))throw new PurchaseConflict('This transaction is already recorded with different payment details. Use a new transaction ID for a new purchase.');
  return null;
 }
 const record={entry_id,key_hash:kh,license_id:row.license_id,customer:row.customer||'',email:row.email||'',license_kind:row.license_kind||'individual',features:FEATURES.filter(f=>row[f]),license_revision:revision,expires_utc:row.expires_utc||null,source,kind,recorded_at:now,transaction_id:payment?row.transaction_id||'':'',payment_provider:payment?row.payment_provider||'':'',amount_paid_minor:payment?row.amount_paid_minor??null:null,currency:payment?row.currency||'':'',paid_at:payment?row.paid_at||'':''};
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
   const receipt=await append(tx,row,kh,revision,now,{source,kind:old?'upgrade':'purchase',id:'payment|'+identity(row)});
   await tx.put(await observedKey(row,kh),true);
   if(receipt)return receipt;
  }
 }else if(hasPayment(row)&&(!old||['amount_paid_minor','currency','paid_at','transaction_id','payment_provider'].some(k=>(old[k]??null)!==(row[k]??null)))){
  const receipt=await append(tx,row,kh,revision,now,{source,kind:old?'upgrade':'purchase'});
  await tx.put(await observedKey(row,kh),true);return receipt;
 }
 if(!old)return append(tx,row,kh,revision,now,{source,kind:'license_issued',payment:false});
 if(FEATURES.some(f=>Boolean(old[f])!==Boolean(row[f])))return append(tx,row,kh,revision,now,{source,kind:'feature_change',payment:false});
 return null;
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
  const searchable=[row.license_id,row.customer,row.email,row.transaction_id,row.payment_provider,row.paid_at,row.currency,row.amount_paid_minor,row.license_kind,row.kind,...row.features].join(' ').toLowerCase();
  if(terms.every(t=>searchable.includes(t))){const {key_hash,...visible}=row;rows.push(visible);}
 }
 return {rows,next:last&&scanned<page.size?last.slice(prefix.length):null,import_pending,scanned};
}
