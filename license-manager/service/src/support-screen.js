const json=(d,s=200)=>Response.json(d,{status:s,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
export function meetingUrl(raw){const u=new URL(String(raw||''));if(u.protocol!=='https:'||u.username||u.password||u.port||!(u.hostname==='zoom.us'||u.hostname.endsWith('.zoom.us'))||!/^\/(?:j|my)\/[A-Za-z0-9._-]+\/?$/.test(u.pathname)||u.href.length>2048)throw new TypeError('Use a Zoom HTTPS meeting link, such as https://zoom.us/j/… .');return u.href;}
export async function screenRequests(storage,path,data,now){
 if(path==='/internal/support/screen-request'){
  if(!/^[a-f0-9-]{36}$/.test(data.id||''))throw new TypeError('Choose a support report');
  const row=await storage.get('support-report:'+data.id);if(!row)return json({error:'Report not found'},404);
  const meeting=meetingUrl(data.meeting),token=random(),hash=await digest(token),old=await storage.get('support-screen:'+row.id);
  if(old)await storage.delete('support-screen-token:'+old.hash);
  const session={report:row.id,hash,meeting,created:now,expires:now+7200,state:'invited'};
  await storage.put('support-screen:'+row.id,session);await storage.put('support-screen-token:'+hash,{report:row.id,expires:session.expires});
  row.screen_view={provider:'Zoom',state:'invited',created:now,expires:session.expires};await storage.put('support-report:'+row.id,row);
  return json({invitation:'https://piano-license-service.piano-lessons-84b215718d.workers.dev/support/screen#'+token,expires:session.expires,state:'invited',message:'Invitation created. It does not start screen capture. The customer must accept and share in Zoom.'});
 }
 if(path==='/internal/support/screen-cancel'){
  const session=await storage.get('support-screen:'+String(data.id||''));if(!session)return json({cancelled:true});
  await storage.delete('support-screen-token:'+session.hash);await storage.delete('support-screen:'+session.report);
  const row=await storage.get('support-report:'+session.report);if(row){row.screen_view={...row.screen_view,state:'cancelled'};await storage.put('support-report:'+session.report,row);}
  return json({cancelled:true,message:'Invitation cancelled. End any meeting or screen share already running in Zoom separately.'});
 }
 if(!/^[a-f0-9]{64}$/.test(data.token||''))return json({error:'Invitation is invalid or expired'},404);
 const hash=await digest(data.token),index=await storage.get('support-screen-token:'+hash),session=index?await storage.get('support-screen:'+index.report):null;
 if(!session||session.hash!==hash||session.expires<=now)return json({error:'Invitation is invalid or expired'},404);
 if(path==='/internal/support/screen-info')return json({provider:'Zoom',supporter:'Melodiverse support',state:session.state,expires:session.expires,approval_required:true});
 if(path==='/internal/support/screen-decline'){
  const row=await storage.get('support-report:'+session.report);if(row){row.screen_view={...row.screen_view,state:'declined'};await storage.put('support-report:'+session.report,row);}
  await storage.delete('support-screen-token:'+hash);await storage.delete('support-screen:'+session.report);return json({declined:true});
 }
 if(path==='/internal/support/screen-accept'){
  if(data.approved!==true||!/^[a-f0-9]{64}$/.test(data.client||''))return json({error:'Explicit approval is required'},400);
  const client=await digest(data.client);
  if(session.client&&session.client!==client)return json({error:'This invitation has already been accepted on another browser'},409);
  session.client=client;session.state='accepted';session.accepted=now;await storage.put('support-screen:'+session.report,session);
  const row=await storage.get('support-report:'+session.report);if(row){row.screen_view={...row.screen_view,state:'accepted',accepted:now};await storage.put('support-report:'+session.report,row);}
  return json({meeting:session.meeting,state:'accepted',message:'Invitation accepted. Screen sharing starts only after you choose Share Screen in Zoom and approve your device’s prompt.'});
 }
 return json({error:'Unknown invitation action'},404);
}
export async function cleanScreens(storage,now){const rows=await storage.list({prefix:'support-screen:',limit:1000});for(const [key,s]of rows)if(s.expires<=now){await storage.delete(key);await storage.delete('support-screen-token:'+s.hash);}}
