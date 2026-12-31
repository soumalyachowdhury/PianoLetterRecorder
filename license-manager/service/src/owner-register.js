import {recordLicensePurchase} from './purchase-ledger.js';
import {purchaseFields,PURCHASE_FIELDS} from './purchase-fields.js';
import {limits,seedUsage} from './usage.js';
import {vstProducts} from './vst-products.js';
const features=['base','lyrics','chords','melody','lessons'];
const yes=v=>v===true||['true','yes','1','on'].includes(String(v).toLowerCase());
const clean=(v,n)=>String(v??'').replace(/[\x00-\x1f\x7f]/g,'').slice(0,n);
export class RegisterConflict extends Error{}
export async function normalizeRow(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new TypeError('License row required');
 const row={license_id:clean(raw.license_id,80),license_key:String(raw.license_key||'').trim().toUpperCase(),customer:clean(raw.customer,200),status:raw.status==='suspended'?'revoked':raw.status,expires_utc:String(raw.expires_utc||'').trim(),max_devices:Number(raw.max_devices??2),...limits({...raw,max_public_ips:Number(raw.max_public_ips??2),max_activations:Number(raw.max_activations??0)}),notes:clean(raw.notes,2000)};
 if(!/^PN-[A-F0-9]{32}$/.test(row.license_key)||!/^[-A-Za-z0-9_]{1,80}$/.test(row.license_id)||!['active','draft','revoked'].includes(row.status)||!Number.isInteger(row.max_devices)||row.max_devices<1||row.max_devices>20)throw new TypeError('Invalid license identity, status or installation limit');
 Object.assign(row,purchaseFields(raw));
 const expiry=row.expires_utc?Date.parse(row.expires_utc):null;
 if(expiry!==null&&(!Number.isFinite(expiry)||!/(Z|[+-]\d\d:\d\d)$/.test(row.expires_utc)))throw new TypeError('Expiry must include a UTC Z or explicit time-zone offset');
 if(expiry!==null)row.expires_utc=new Date(expiry).toISOString();
 for(const f of features)row[f]=yes(raw[f]);
 if(Object.hasOwn(raw,'vst_products'))row.vst_products=vstProducts(raw.vst_products);
 const kh=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(row.license_key)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 return {row,kh,expiry:expiry===null?null:expiry/1000};
}
function revision(data,previous){
 if((data.expected_revision??null)!==(previous?.revision??null))throw new RegisterConflict('This license changed in the cloud. Reload it before saving; your changes were not published.');
}
function visible(value){return {...value.row,_key_hash:value.key_hash,_cloud_revision:value.revision,_cloud_updated_at:value.updated_at};}
export async function ownerRegister(storage,path,data,now){
 if(path==='/admin/register-list'){
  if(data.after&&!/^[a-f0-9]{64}$/.test(data.after))throw new TypeError('Invalid register cursor');
  const prefix='owner-register:',rows=await storage.list({prefix,limit:100,...(data.after?{startAfter:prefix+data.after}:{})});
  return {rows:[...rows.values()].map(visible),next:rows.size===100?[...rows.keys()].at(-1).slice(prefix.length):null};
 }
 if(path==='/admin/register-get'){
  if(!/^[a-f0-9]{64}$/.test(data.key_hash||''))throw new TypeError('Select a license');
  const r=await storage.get('owner-register:'+data.key_hash);return {row:r?visible(r):null};
 }
 const {row,kh,expiry}=await normalizeRow(data.row);
 return storage.transaction(tx=>saveManagedRow(tx,path,data,{row,kh,expiry},now));
}
export async function saveManagedRow(tx,path,data,{row,kh,expiry},now){
  if(await tx.get('license-deleted:'+kh))throw new RegisterConflict('This license was deleted. Create a new license with a new key.');
  const name='owner-register:'+kh,previous=await tx.get(name);revision(data,previous);
  for(const field of PURCHASE_FIELDS)if(!Object.hasOwn(row,field)&&Object.hasOwn(previous?.row||{},field))row[field]=previous.row[field];
  if(row.amount_paid_minor!=null&&!row.currency)throw new TypeError('Currency is required with a paid amount');
  const policy=await tx.get('license:'+kh);
  // Cached/older owner forms must not silently remove VST access.
  row.vst_products=vstProducts(row.vst_products??previous?.row?.vst_products??policy?.vst_products??[]);
  if(path==='/admin/manage-license'){
   if(!['create','update'].includes(data.operation))throw new TypeError('Choose create or update');
   if(data.operation==='create'&&(policy||previous))throw new RegisterConflict('This license already exists. Choose Update existing license.');
   if(data.operation==='update'&&!policy)throw new TypeError('Existing server license not found');
   if(policy&&policy.license_id!==row.license_id)throw new TypeError('An existing license keeps its ID and key');
   if(policy?.public_demo&&expiry===null)throw new TypeError('A shared demo needs an expiry date');
   await seedUsage(tx,kh);
   await tx.put('license:'+kh,{...policy,key_hash:kh,license_id:row.license_id,status:row.status,features:features.filter(f=>row[f]),vst_products:row.vst_products,max_devices:row.max_devices,...limits(row),expiry,public_demo:policy?.public_demo||false});
  }
  const value={row,key_hash:kh,revision:(previous?.revision||0)+1,created_at:previous?(previous.created_at??null):now,updated_at:now};
  const transaction=path==='/admin/manage-license'?await recordLicensePurchase(tx,row,kh,previous,value.revision,now,data.purchase_source||'manual'):null;
  await tx.put(name,value);
  return {saved:true,published:path==='/admin/manage-license',row:visible(value),transaction};
}
