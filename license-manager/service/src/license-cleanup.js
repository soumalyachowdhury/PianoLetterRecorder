import {RegisterConflict} from './owner-register.js';
export async function eraseLicenseHistory(tx,kh){
 let count=0;
 for(const prefix of ['seat:','network:','usage:','daily:','session:']){
  for(;;){const rows=await tx.list({prefix:prefix+kh+':',limit:128});if(!rows.size)break;await tx.delete([...rows.keys()]);count+=rows.size;}
 }
 for(const prefix of ['totals:','calls:'])if(await tx.get(prefix+kh)){await tx.delete(prefix+kh);count++;}
 return count;
}
export async function deleteLicenses(storage,data,now){
 if(data.confirm!=='DELETE LICENSES AND USAGE'||!Array.isArray(data.licenses)||!data.licenses.length||data.licenses.length>50)throw new TypeError('Select 1–50 licenses and confirm deletion');
 const seen=new Set();
 for(const r of data.licenses){if(!r||!/^[a-f0-9]{64}$/.test(r.key_hash||'')||!Number.isSafeInteger(r.revision)||r.revision<1||typeof r.license_id!=='string'||seen.has(r.key_hash))throw new TypeError('Invalid license selection');seen.add(r.key_hash);}
 return storage.transaction(async tx=>{
  const rows=[];
  // Validate the entire batch before touching any selected license.
  for(const r of data.licenses){const current=await tx.get('owner-register:'+r.key_hash);
   if(!current){if(await tx.get('license-deleted:'+r.key_hash))continue;throw new RegisterConflict('A selected license no longer exists. Reload the list.');}
   if(current.revision!==r.revision||current.row.license_id!==r.license_id)throw new RegisterConflict('A selected license changed. Reload and select it again before deleting.');
   rows.push(r);
  }
  let history=0;
  for(const r of rows){history+=await eraseLicenseHistory(tx,r.key_hash);await tx.delete(['license:'+r.key_hash,'owner-register:'+r.key_hash]);await tx.put('license-deleted:'+r.key_hash,{license_id:r.license_id,deleted_at:now});}
  return {deleted:rows.length,usage_records_deleted:history};
 });
}
