import {passwordHash,passwordEqual} from '../../web/src/password-hash.js';
export const PRIMARY_OWNER='soumalyachowdhury@gmail.com';
export const TEAM_URL='https://pn-accountant-team.piano-lessons-84b215718d.workers.dev';
const hex=(n=32)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('');
const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
function email(v){const s=String(v||'').trim().toLowerCase();if(s.length>254||!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s))throw new TypeError('Enter a valid email address');return s;}
function password(v){if(typeof v!=='string'||v.length<12||v.length>128)throw new TypeError('Use a password of 12–128 characters');return v;}
const visible=r=>({id:r.id,email:r.email,name:r.name,role:'manager',status:r.status,created_at:r.created_at,updated_at:r.updated_at});
const failure=()=>({error:'Sign-in failed. Check your email and password, or ask the owner for an invitation.'});
async function quota(s,bucket,now){return s.transaction(async tx=>{const slot=Math.floor(now/900),key='team-rate:'+slot,old=await tx.get(key)||{total:0,buckets:{},expires:(slot+1)*900};if(old.total>=60||(old.buckets[bucket]||0)>=8)return false;old.total++;old.buckets[bucket]=(old.buckets[bucket]||0)+1;await tx.put(key,old);return true;});}
export async function teamUsers(storage,env,path,data,now){
 if(path==='/admin/team/check'){const digest=await passwordHash('Runtime compatibility check only','0'.repeat(32));return {password_engine_ready:digest.length===64&&passwordEqual(digest,digest)};}
 if(path==='/admin/team/list'){const rows=await storage.list({prefix:'team-user:',limit:200});return {owner:{id:'owner',email:PRIMARY_OWNER,name:'Primary owner',role:'owner',status:'active',protected:true},users:[...rows.values()].map(visible),portal:TEAM_URL};}
 if(path==='/admin/team/invite'){
  const address=email(data.email);if(address===PRIMARY_OWNER)throw new TypeError('The primary owner cannot be replaced, reset or deactivated');
  const id=await sha(address),token=hex(),digest=await sha(token),old=await storage.get('team-user:'+id),version=(old?.version||0)+1;
  if(!old&&(await storage.list({prefix:'team-user:',limit:201})).size>=200)throw new TypeError('This workspace supports up to 200 invited managers');
  const user={id,email:address,name:String(data.name||'').trim().slice(0,100),status:'invited',role:'manager',version,created_at:old?.created_at||now,updated_at:now};
  await storage.transaction(async tx=>{await tx.put('team-user:'+id,user);await tx.put('team-invite:'+digest,{id,version,expires:now+48*3600});});
  const invitation=TEAM_URL+'/invite/#'+token;let sent=false;
  try{if(!env.FREE_EMAIL)throw Error();await env.FREE_EMAIL.send({from:'licenses@melodiverse.cc',to:address,subject:'Invitation to Melodiverse Accountant',text:'You have been invited to manage licenses, transactions and prices in Melodiverse Accountant. Set your own password using this one-use link within 48 hours:\n\n'+invitation+'\n\nSign in afterwards at '+TEAM_URL+'/login/. You cannot manage users or remove the primary owner. If you did not expect this invitation, ignore it.'});sent=true;}catch{}
  return {user:visible(user),invitation,email_sent:sent,message:sent?'Invitation email submitted.':'Invitation created, but email delivery was not accepted. Copy the invitation link and share it privately. Cloudflare may require the recipient to be verified for your plan.'};
 }
 if(path==='/admin/team/status'){
  if(data.id==='owner'||data.email===PRIMARY_OWNER)throw new TypeError('The primary owner is permanently protected');
  if(!/^[a-f0-9]{64}$/.test(data.id||'')||!['active','inactive'].includes(data.status))throw new TypeError('Select a user and status');
  return storage.transaction(async tx=>{const key='team-user:'+data.id,r=await tx.get(key);if(!r||r.email===PRIMARY_OWNER)throw new TypeError('Select an invited user');if(data.status==='active'&&!r.password_hash)throw new TypeError('Resend an invitation so the user can set a password');r.status=data.status;r.version++;r.updated_at=now;await tx.put(key,r);return {user:visible(r)};});
 }
 if(path==='/admin/team/session'){
  if(!/^[a-f0-9]{64}$/.test(data.session||''))return {identity:null};
  const session=await storage.get('team-session:'+await sha(data.session));if(!session||session.expires<=now)return {identity:null};
  const user=await storage.get('team-user:'+session.id);return {identity:user?.status==='active'&&user.version===session.version?{email:user.email,name:user.name,role:'manager',id:user.id}:null};
 }
 if(path==='/admin/team/logout'){if(/^[a-f0-9]{64}$/.test(data.session||''))await storage.delete('team-session:'+await sha(data.session));return {signed_out:true};}
 for(const prefix of ['team-session:','team-invite:','team-rate:']){const rows=await storage.list({prefix,limit:100}),expired=[...rows].filter(([,r])=>r.expires<=now).map(([k])=>k);if(expired.length)await storage.delete(expired);}
 if(!await quota(storage,String(data.bucket||'unknown'),now))return {error:'Too many attempts. Please try again in 15 minutes.',limited:true};
 if(path==='/admin/team/invite-info'||path==='/admin/team/accept'){
  if(!/^[a-f0-9]{64}$/.test(data.token||''))return {error:'Invitation is invalid or expired. Ask the owner for a new link.'};
  const digest=await sha(data.token),invite=await storage.get('team-invite:'+digest),user=invite?await storage.get('team-user:'+invite.id):null;
  if(!invite||invite.expires<=now||!user||user.status!=='invited'||invite.version!==user.version)return {error:'Invitation is invalid or expired. Ask the owner for a new link.'};
  if(path.endsWith('invite-info'))return {email:user.email,name:user.name,expires:invite.expires};
  const salt=hex(16),hashed=await passwordHash(password(data.password),salt);
  return storage.transaction(async tx=>{const current=await tx.get('team-user:'+user.id),valid=await tx.get('team-invite:'+digest);if(!valid||valid.expires<=now||current?.version!==invite.version||current.status!=='invited')return {error:'Invitation is invalid or expired.'};await tx.put('team-user:'+user.id,{...current,status:'active',salt,password_hash:hashed,updated_at:now});await tx.delete('team-invite:'+digest);return {accepted:true};});
 }
 if(path==='/admin/team/login'){
  let address;try{address=email(data.email);}catch{return failure();}
  if(address===PRIMARY_OWNER)return {error:'The primary owner signs in through the protected owner page.'};
  if(typeof data.password!=='string'||data.password.length>128)return failure();
  const user=await storage.get('team-user:'+await sha(address));
  const computed=await passwordHash(data.password,user?.salt||'0'.repeat(32));
  if(!user||user.status!=='active'||!user.password_hash||!passwordEqual(computed,user.password_hash))return failure();
  const token=hex(),key='team-session:'+await sha(token);
  return storage.transaction(async tx=>{const current=await tx.get('team-user:'+user.id);if(current?.status!=='active'||current.version!==user.version)return failure();await tx.put(key,{id:user.id,version:user.version,expires:now+8*3600});return {session:token,expires:now+8*3600};});
 }
 throw new TypeError('Unknown team action');
}
