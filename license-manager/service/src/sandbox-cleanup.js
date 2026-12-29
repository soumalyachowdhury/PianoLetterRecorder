// Only called inside commerce-sandbox-v1 after owner authentication.
// Payment tombstones prevent Stripe retries from recreating deleted test data.
const hex=(s,n)=>typeof s==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(s);
async function purgePrefix(tx,prefix){let count=0;for(;;){const rows=await tx.list({prefix,limit:128});if(!rows.size)return count;await tx.delete([...rows.keys()]);count+=rows.size;}}
async function removeLedger(tx,entry){
 if(!hex(entry,64))return;
 const old=await tx.get('purchase:'+entry);
 if(old)await tx.put('purchase:'+entry,{entry_id:entry,key_hash:old.key_hash,deleted:true});
 let after;
 for(;;){const page=await tx.list({prefix:'purchase-log:',limit:128,...after?{startAfter:after}:{}});if(!page.size)break;after=[...page.keys()].at(-1);const keys=[...page].filter(([,r])=>r.entry_id===entry).map(([k])=>k);if(keys.length)await tx.delete(keys);if(page.size<128)break;}
}
export async function cleanupSandbox(storage,data,now){
 if(data.confirm!=='DELETE TEST DATA'||!['licenses','transactions'].includes(data.kind)||!Array.isArray(data.ids)||!data.ids.length||data.ids.length>50||new Set(data.ids).size!==data.ids.length)throw new TypeError('Select 1–50 test records and confirm deletion');
 if(data.ids.some(id=>data.kind==='licenses'?!hex(id,32):typeof id!=='string'||!/^(pi_|in_)[A-Za-z0-9_]{1,190}$/.test(id)))throw new TypeError('Invalid test record identifier');
 return storage.transaction(async tx=>{
  const rows=[];
  for(const id of data.ids){const r=await tx.get((data.kind==='licenses'?'sandbox-license:':'sandbox-payment:')+id);if(!r||r.deleted)continue;
   if(data.kind==='licenses'&&(!r.license_id?.startsWith('TEST-')||!hex(r.kh,64)))throw new TypeError('Only isolated TEST licenses can be deleted');
   rows.push([id,r]);
  }
  let usageRecords=0;
  for(const [id,row]of rows){
   if(data.kind==='licenses'){
    for(const prefix of ['seat:','network:','usage:','daily:','session:'])usageRecords+=await purgePrefix(tx,prefix+row.kh+':');
    for(const prefix of ['totals:','calls:']){if(await tx.get(prefix+row.kh)){await tx.delete(prefix+row.kh);usageRecords++;}}
    await tx.delete(['license:'+row.kh,'owner-register:'+row.kh]);
    await tx.put('sandbox-license:'+id,{reference:id,kh:row.kh,license_id:row.license_id,deleted:true,deleted_at:now});
   }else{
    await removeLedger(tx,row.history_entry_id);
    await tx.delete('sandbox-receipt:'+id);
    const license=await tx.get('sandbox-license:'+row.reference);
    if(license?.kh){const name='owner-register:'+license.kh,record=await tx.get(name);if(record?.row?.transaction_id===id){for(const f of ['transaction_id','amount_paid_minor','paid_at','payment_provider','currency'])delete record.row[f];await tx.put(name,record);}}
    await tx.put('sandbox-payment:'+id,{order:row.order,reference:row.reference,transaction:id,deleted:true,deleted_at:now});
    // Preserve only the fulfillment link needed by an already purchased license.
    if(row.order)await tx.put('app-fulfilled:'+row.order,{order:row.order,reference:row.reference});
   }
  }
  return {deleted:rows.length,usage_records_deleted:usageRecords,kind:data.kind};
 });
}
