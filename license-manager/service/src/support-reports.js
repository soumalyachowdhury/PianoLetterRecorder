import {screenRequests,cleanScreens} from './support-screen.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const clean=(v,n=200)=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim().slice(0,n);
export function validateReport(data){
 if(!data||typeof data!=='object'||Array.isArray(data)||data.consent!==true)throw new TypeError('Review the report and agree to send it.');
 const report={name:clean(data.name,100),email:clean(data.email,254),phone:clean(data.phone,50),city:clean(data.city,100),device:clean(data.device,200),version:clean(data.version,40),summary:clean(data.summary,200),description:clean(data.description,10000)};
 if(!report.summary||!report.description)throw new TypeError('Describe the problem and the action that caused it.');
 if(report.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(report.email))throw new TypeError('Check the email address.');
 if(!report.email&&!report.phone)throw new TypeError('Provide an email address or phone number for follow-up.');
 report.diagnostics={};
 for(const k of ['system','machine','os_version','python','tk','window','midi_input','audio_mode','output','block_samples','last_error','installation_id'])if(data.diagnostics?.[k]!==undefined)report.diagnostics[k]=clean(data.diagnostics[k],k==='last_error'?6000:300);
 if(Array.isArray(data.diagnostics?.recent_actions))report.diagnostics.recent_actions=data.diagnostics.recent_actions.slice(-50).map(v=>clean(v,250));
 const image=data.screenshot||'';
 if(image&&(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image)||image.length>1400000))throw new TypeError('Use a PNG screenshot smaller than 1 MB.');
 if(image){const bytes=Uint8Array.from(atob(image.split(',')[1]),c=>c.charCodeAt(0));if(bytes.length>1048576||[137,80,78,71,13,10,26,10].some((n,i)=>bytes[i]!==n))throw new TypeError('Invalid PNG screenshot.');report.image=bytes;}
 return report;
}
export async function supportReports(storage,env,path,data,bucket,now){
 const existing=await storage.list({prefix:'support-report:',limit:1001});
 for(const [key,row] of existing){if(row.created_at<now-90*86400){if(row.screenshot_key)await env.RELEASE_FILES.delete(row.screenshot_key);await storage.delete(key);existing.delete(key);}}
 if(path==='/internal/support/cleanup'){await cleanScreens(storage,now);return json({cleaned:true});}
 if(path.startsWith('/internal/support/screen-'))return screenRequests(storage,path,data,now);
 if(path==='/internal/support/reply'){
  if(!/^[a-f0-9-]{36}$/.test(data.id||''))return json({error:'Report not found'},404);
  const key='support-report:'+data.id,row=await storage.get(key),message=clean(data.message,10000);
  if(!row)return json({error:'Report not found'},404);
  if(!message)return json({error:'Write a response first'},400);
  if(!row.email)return json({error:'No email address. Use the phone / WhatsApp composer.'},400);
  try{if(!env.FREE_EMAIL)throw Error();await env.FREE_EMAIL.send({from:'licenses@melodiverse.cc',to:row.email,subject:'Piano Letter Recorder support: '+row.summary,text:'Support report '+row.id+'\n\n'+message+'\n\nMelodiverse support'});}
  catch{return json({error:'Email service did not accept the response. Use Open email draft to send it from your email app.',email_sent:false},502);}
  row.responses=[...(row.responses||[]),{time:now,message,channel:'email',delivery:'accepted by email service'}].slice(-50);
  row.status=data.resolved===true?'resolved':'replied';row.updated_at=now;await storage.put(key,row);
  return json({email_sent:true,status:row.status,message:'Response accepted by email service. Inbox delivery is not guaranteed.'});
 }
 if(path==='/internal/support/submit'){
  const report=validateReport(data),slot=Math.floor(now/900),rateKey='support-rate:'+slot,rate=await storage.get(rateKey)||{total:0,buckets:{}};
  if(rate.total>=100||(rate.buckets[bucket]||0)>=5)return json({error:'Too many reports. Please try again in 15 minutes.'},429);
  if(existing.size>=1000)return json({error:'Support inbox is full. Please contact support by email.'},503);
  rate.total++;rate.buckets[bucket]=(rate.buckets[bucket]||0)+1;await storage.put(rateKey,rate);
  const id=crypto.randomUUID(),image=report.image;delete report.image;
  if(image){report.screenshot_key='support-private/'+id+'.png';await env.RELEASE_FILES.put(report.screenshot_key,image,{httpMetadata:{contentType:'image/png'}});}
  report.id=id;report.created_at=now;report.status='new';
  await storage.put('support-report:'+id,report);
  for(const [key] of await storage.list({prefix:'support-rate:',limit:100}))if(Number(key.split(':')[1])<slot-1)await storage.delete(key);
  return json({submitted:true,id,message:'Report received. Your contact details and screenshot are private.'},201);
 }
 if(path==='/internal/support/list'){
  const rows=await storage.list({prefix:'support-report:',limit:1000});return json({reports:[...rows.values()].sort((a,b)=>b.created_at-a.created_at).map(({screenshot_key,...r})=>({...r,has_screenshot:!!screenshot_key}))});
 }
 if(path==='/internal/support/image'){
  if(!/^[a-f0-9-]{36}$/.test(data.id||''))return json({error:'Report not found'},404);
  const row=await storage.get('support-report:'+data.id);if(!row?.screenshot_key)return json({error:'Screenshot not found'},404);
  const file=await env.RELEASE_FILES.get(row.screenshot_key);return file?new Response(file.body,{headers:{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}):json({error:'Screenshot not found'},404);
 }
 throw new TypeError('Unknown support action');
}
