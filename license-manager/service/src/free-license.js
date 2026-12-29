import {FEATURE_KEYS,TERMS,readPricing} from './pricing.js';
import {normalizeRow,saveManagedRow} from './owner-register.js';
const enc=new TextEncoder();
const hash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)))].map(n=>n.toString(16).padStart(2,'0')).join('');
const token=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
const OWNER='soumalyachowdhury@gmail.com';
const fail=m=>{throw new TypeError(m);};
const response=(row,extra={})=>({license_id:row.license_id,license_key:row.license_key,features:FEATURE_KEYS.filter(f=>row[f]),expires_utc:row.expires_utc||null,amount_paid_minor:0,currency:'USD',...extra});
function selection(c,d,keys=d.features){
 if(!c||c.currency!=='USD'||c.revision!==d.revision||!TERMS.includes(d.term)||!Array.isArray(keys)||!keys.length||new Set(keys).size!==keys.length||keys.some(k=>!FEATURE_KEYS.includes(k)||c.prices[k]?.[d.term]!==0))fail('Selected features are not all free at the current prices. Reload and select again.');
 return FEATURE_KEYS.filter(k=>keys.includes(k));
}
function address(v){const email=String(v||'').trim().toLowerCase();if(email.length>254||!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))fail('Enter a valid email address.');return email;}
function expiry(term,now){if(term==='lifetime')return '';const d=new Date(now*1000);const day=d.getUTCDate();d.setUTCDate(1);if(term==='monthly')d.setUTCMonth(d.getUTCMonth()+1);else d.setUTCFullYear(d.getUTCFullYear()+1);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.toISOString();}
async function quota(tx,now,bucket,email,action){
 const hour=Math.floor(now/3600),day=Math.floor(now/86400);
 const name='free-quota:'+action, v=await tx.get(name), q=v?.hour===hour?v:{hour,ips:{},emails:{},n:0,day,total:v?.day===day?v.total:0};
 if(q.n>=50||q.total>=200||(q.ips[bucket]||0)>=10||(email&&(q.emails[email]||0)>=3))return false;
 q.n++;q.total++;q.ips[bucket]=(q.ips[bucket]||0)+1;if(email)q.emails[email]=(q.emails[email]||0)+1;await tx.put(name,q);return true;
}
async function catalog(tx,sandbox,supplied){return sandbox?supplied:await readPricing(tx);}
async function persist(tx,raw,previous,now){
 const normalized=await normalizeRow(raw);
 const saved=await saveManagedRow(tx,'/admin/manage-license',{operation:previous?'update':'create',expected_revision:previous?.revision??null,purchase_source:'free_checkout'},normalized,now);
 return response(saved.row,{transaction_recorded:!!saved.transaction,transaction_id:saved.transaction?.transaction_id||null});
}
function meta(now){return {payment_provider:'free',transaction_id:'FREE-'+token(),currency:'USD',amount_paid_minor:0,paid_at:new Date(now*1000).toISOString()};}
export async function freeLicense(storage,env,path,d,{sandbox=false,bucket='owner',supplied,now}){
 const mail=sandbox?env.SANDBOX_EMAIL:env.FREE_EMAIL;
 const sender=sandbox?env.SANDBOX_EMAIL_FROM:'licenses@melodiverse.cc';
 if(!sandbox&&env.FREE_LICENSE_ENABLED!=='true')fail('Free license registration is not open yet.');
 if(!mail||!sender)fail('Verification mail is not configured.');
 if(!d||Array.isArray(d)||typeof d!=='object')fail('Invalid request.');
 if(path==='start'){
  const email=address(d.email);if(sandbox&&email!==OWNER)fail('Tests are restricted to the owner email.');
  const id=token(),code=token().slice(0,12),proof=await hash(id+'|'+code);
  const ek=await hash(email);
  const q=await storage.transaction(async tx=>{
   const features=selection(await catalog(tx,sandbox,supplied),d);if(!features.includes('base'))fail('Basic is required.');
   if(!await quota(tx,now,bucket,ek,'mail'))return false;
   await tx.put('free-challenge:'+id,{email,ek,features,term:d.term,revision:d.revision,proof,expires:now+600,attempts:0,state:'pending'});return true;
  });if(!q)fail('Too many verification requests. Try again later.');
  try{await mail.send({from:sender,to:email,subject:(sandbox?'[TEST] ':'')+'Melodiverse email verification',text:'Your Melodiverse free-license verification code is '+code+'. Enter this code on the same page within 10 minutes. If you did not request this, ignore this email.'});}
  catch{await storage.delete('free-challenge:'+id);fail('Verification email could not be sent. Try again later.');}
  return {challenge:id,expires_in:600,sandbox};
 }
 if(path==='verify'){
  if(!/^[A-F0-9]{32}$/.test(d.challenge||'')||!/^[A-Fa-f0-9]{12}$/.test(d.code||''))fail('Invalid verification code.');
  const proof=await hash(d.challenge+'|'+d.code.toUpperCase());
  const result=await storage.transaction(async tx=>{
   const key='free-challenge:'+d.challenge,row=await tx.get(key);
   if(!row||row.expires<=now||row.attempts>=5)return {error:'Verification code expired or invalid.'};
   if(row.proof!==proof){await tx.put(key,{...row,attempts:row.attempts+1});return {error:'Verification code expired or invalid.'};}
   if(row.state==='done')return {...row.result,replayed:true};
   const features=selection(await catalog(tx,sandbox,supplied),row);
   const existing=await tx.get('free-email:'+row.ek);
   let result;
   if(existing){
    const old=await tx.get('owner-register:'+existing);if(!old||old.row.status!=='active')return {error:'Contact support about your existing free license.'};
    result=response(old.row,{already_exists:true,transaction_recorded:false});
   }else{
    const raw={license_id:(sandbox?'TEST-FREE-':'FREE-')+token().slice(0,24),license_key:'PN-'+token(),email:row.email,customer:'Verified email customer',license_kind:'individual',status:'active',max_devices:2,limit_mode:'public_ips',max_public_ips:2,max_activations:0,expires_utc:expiry(row.term,now),...Object.fromEntries(FEATURE_KEYS.map(k=>[k,features.includes(k)])),...meta(now)};
    result=await persist(tx,raw,null,now);await tx.put('free-email:'+row.ek,await hash(raw.license_key));
   }
   result={...result,sandbox};await tx.put(key,{...row,state:'done',result});return result;
  });
  if(result.error)fail(result.error);return result;
 }
 if(path==='upgrade'){
  const key=String(d.license_key||'').trim().toUpperCase();if(!/^PN-[A-F0-9]{32}$/.test(key))fail('Enter a valid existing license key.');
  const kh=await hash(key);
  const result=await storage.transaction(async tx=>{
   if(!await quota(tx,now,bucket,null,'upgrade'))return {error:'Too many upgrade requests. Try later.'};
   const old=await tx.get('owner-register:'+kh),policy=await tx.get('license:'+kh);
   if(!old||!policy||old.row.status!=='active'||policy.status!=='active'||policy.public_demo||old.row.license_kind==='demo'||(policy.expiry!==null&&policy.expiry!==undefined&&policy.expiry<=now))return {error:'License is not eligible for self-service upgrade. Contact support.'};
   if((!old.row.expires_utc)!==(d.term==='lifetime'))return {error:'Choose the existing license duration category. An upgrade keeps your current expiry.'};
   if(!Array.isArray(d.features)||d.features.some(k=>!FEATURE_KEYS.includes(k))||new Set(d.features).size!==d.features.length)return {error:'Choose valid features.'};
   const additions=d.features.filter(k=>!old.row[k]);if(!additions.length)return response(old.row,{already_exists:true,transaction_recorded:false,sandbox});
   const current=await catalog(tx,sandbox,supplied);selection(current,d,additions);if(old.row.expires_utc)selection(current,{...d,term:d.term==='monthly'?'yearly':'monthly'},additions);
   const raw={...old.row,...Object.fromEntries(additions.map(k=>[k,true])),...meta(now)};
   const r=await persist(tx,raw,old,now);return {...r,sandbox};
  });
  if(result.error)fail(result.error);return result;
 }
 fail('Unknown free license operation.');
}
