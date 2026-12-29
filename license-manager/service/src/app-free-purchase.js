// Production free checkout bridge. Never opens Stripe and never modifies the sandbox registry.
import {readPricing,FEATURE_KEYS} from './pricing.js';
import {freeLicense} from './free-license.js';
const SITE='https://sound.melodiverse.cc', SERVICE='https://piano-license-service.piano-lessons-84b215718d.workers.dev';
const hex=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(v);
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,'0')).join('');
const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const fail=m=>{throw new TypeError(m);};
const response=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function eligible(old,policy,now){return !!(old&&policy&&old.row.status==='active'&&policy.status==='active'&&!policy.public_demo&&old.row.license_kind!=='demo'&&(policy.expiry==null||policy.expiry>now));}
async function owner(storage,p,now){
 const [old,policy,seat]=await Promise.all([storage.get('owner-register:'+p.kh),storage.get('license:'+p.kh),storage.get('seat:'+p.kh+':'+p.installation)]);
 if(!eligible(old,policy,now)||!seat||seat.secret_hash!==p.activationHash)fail('Existing license could not be verified. Refresh your activation in the app.');
 return old;
}
async function throttle(storage,bucket,now){
 const key='limit:app-free:'+bucket,cap=await storage.transaction(async tx=>{const old=await tx.get(key);if(old?.until>now&&old.hits>=15)return false;await tx.put(key,{hits:old?.until>now?old.hits+1:1,until:old?.until>now?old.until:now+600});return true;});
 if(!cap)fail('Too many requests. Try again later.');
}
function selection(d,catalog,old){
 const features=d.features,term=d.term;
 if(!Array.isArray(features)||!features.includes('base')||new Set(features).size!==features.length||features.some(f=>!FEATURE_KEYS.includes(f))||!['monthly','yearly','lifetime'].includes(term)||d.revision!==catalog.revision)fail('Select features using current prices.');
 if(old&&(!old.row.expires_utc)!==(term==='lifetime'))fail('Upgrade keeps your existing expiration date.');
 const selected=features.filter(f=>!old?.row[f]);
 if(selected.some(f=>catalog.prices[f]?.[term]!==0||(old?.row.expires_utc&&catalog.prices[f]?.[term==='monthly'?'yearly':'monthly']!==0)))fail('Only zero-price orders may use this service.');
 return {features,term,revision:d.revision};
}
export async function appFreeRoute(storage,env,path,d,bucket,now){
 if(env.FREE_LICENSE_ENABLED!=='true')fail('Free licenses are temporarily unavailable.');
 if(!d||typeof d!=='object'||Array.isArray(d))fail('Invalid request.');
 if(path==='start'){
  if(!hex(d.installation,32)||!hex(d.client_token,64)||typeof d.upgrade!=='boolean')fail('Invalid app request.');
  await throttle(storage,bucket,now);
  const id=(await hash(d.installation+'|'+d.client_token)).slice(0,32),key='app-free-order:'+id,tokenHash=await hash(d.client_token);
  const p={installation:d.installation,tokenHash,kh:null,activationHash:null,created:now,expires:now+1200,state:'pending'};
  if(d.upgrade){if(!hex(d.key_hash,64)||typeof d.activation_secret!=='string'||!d.activation_secret||d.activation_secret.length>200)fail('Activate your license before upgrading.');p.kh=d.key_hash;p.activationHash=await hash(d.activation_secret);await owner(storage,p,now);}
  const browserToken=secret();p.browserHash=await hash(browserToken);
  // Rotating browser tokens after an explicit retry invalidates an earlier browser link.
  await storage.transaction(async tx=>{const previous=await tx.get(key);if(previous){if(previous.tokenHash!==tokenHash||previous.kh!==p.kh||previous.state==='fulfilled')fail('Start a new request.');}await tx.put(key,p);});
  return {order:id,url:SITE+'/products/purchase/#app-free='+id+'.'+browserToken,environment:'production-free',expires_in:1200};
 }
 if(!hex(d.order,32))fail('Invalid order.');
 const key='app-free-order:'+d.order,p=await storage.get(key);
 if(!p)fail('Request expired. Start again in the app.');
 if(path==='status'){
  if(p.installation!==d.installation||!hex(d.client_token,64)||p.tokenHash!==await hash(d.client_token))fail('Purchase access denied.');
  if(p.state==='fulfilled'){
   if(now>p.expires+86400) return {state:'expired',environment:'production-free'};
   const row=await storage.get('owner-register:'+p.result.kh),policy=await storage.get('license:'+p.result.kh);if(!eligible(row,policy,now))fail('License is not active. Contact support.');return {state:'fulfilled',environment:'production-free',license_id:row.row.license_id,license_key:row.row.license_key,features:FEATURE_KEYS.filter(f=>row.row[f]),expires_utc:row.row.expires_utc||null,amount_paid_minor:0,transaction_id:p.result.transaction_id};
  }
  return {state:p.expires<=now?'expired':'pending',environment:'production-free'};
 }
 if(!hex(d.browser_token,64)||await hash(d.browser_token)!==p.browserHash||p.expires<=now)fail('Request expired. Start again in the app.');
 const old=p.kh?await owner(storage,p,now):null,catalog=await readPricing(storage);
 if(path==='context')return {state:p.state,upgrade:!!p.kh,license_id:old?.row.license_id||null,features:old?FEATURE_KEYS.filter(f=>old.row[f]):[],expires_utc:old?.row.expires_utc||null,catalog,environment:'production-free'};
 if(p.state==='fulfilled')return {state:'fulfilled',license_id:p.result.license_id,features:p.result.features,expires_utc:p.result.expires_utc,amount_paid_minor:0,environment:'production-free'};
 let result;
 if(path==='upgrade'){
  if(!old)fail('This is not an upgrade request.');
  const sel=selection(d,catalog,old);
  result=await freeLicense(storage,env,'upgrade',{...sel,license_key:old.row.license_key},{bucket,now});
 }else if(path==='email-start'){
  if(old)fail('Existing activated license does not require email verification.');
  const sel=selection(d,catalog,null);
  const c=await freeLicense(storage,env,'start',{...sel,email:d.email},{bucket,now});
  await storage.transaction(async tx=>{const fresh=await tx.get(key);if(fresh.browserHash!==p.browserHash||fresh.state!=='pending')fail('Request changed. Start again.');await tx.put(key,{...fresh,challenge:c.challenge});});
  return {state:'verification_required',expires_in:c.expires_in};
 }else if(path==='email-verify'){
  if(old||!p.challenge)fail('Request a verification code first.');
  result=await freeLicense(storage,env,'verify',{challenge:p.challenge,code:d.code},{bucket,now});
 }else fail('Unknown operation.');
 if(result.sandbox||result.amount_paid_minor!==0)fail('Invalid free-license result.');
 const resultHash=await hash(result.license_key);await storage.transaction(async tx=>{const fresh=await tx.get(key);if(fresh.browserHash!==p.browserHash)fail('Request changed.');if(fresh.state==='fulfilled')return;await tx.put(key,{...fresh,state:'fulfilled',result:{license_id:result.license_id,kh:resultHash,features:result.features,expires_utc:result.expires_utc,amount_paid_minor:0,transaction_id:result.transaction_id||null}});});
 // No license keys in browser responses. The authenticated app receives its result by polling.
 return {state:'fulfilled',license_id:result.license_id,features:result.features,expires_utc:result.expires_utc,amount_paid_minor:0,environment:'production-free'};
}
export async function appFreeHttp(request,env){
 const path=new URL(request.url).pathname,m=path.match(/^\/commerce\/app-free\/(start|status|context|upgrade|email-start|email-verify)$/);if(!m)return null;
 const action=m[1],browser=!['start','status'].includes(action),origin=request.headers.get('Origin'),cors=browser?{'Access-Control-Allow-Origin':SITE,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin'}:{};
 const out=(v,status)=>Response.json(v,{status,headers:{...cors,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(browser?origin!==SITE:!!origin&&!['capacitor://localhost','http://localhost','https://localhost',SERVICE].includes(origin))return out({error:'Origin not allowed'},403);
 if(request.method==='OPTIONS'&&browser)return new Response(null,{status:204,headers:cors});
 if(request.method!=='POST'||!request.headers.get('Content-Type')?.startsWith('application/json'))return out({error:'POST JSON required'},405);
 if(Number(request.headers.get('Content-Length'))>4096)return out({error:'Request too large'},413);
 try{const raw=await request.text();if(new TextEncoder().encode(raw).length>4096)return out({error:'Request too large'},413);const data=JSON.parse(raw),bucket=await hash(request.headers.get('CF-Connecting-IP')||'unknown');const registry=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));const r=await registry.fetch('https://registry/internal/app-free/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,bucket})});return new Response(r.body,{status:r.status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});}catch{return out({error:'Free app checkout unavailable'},503);}
}
