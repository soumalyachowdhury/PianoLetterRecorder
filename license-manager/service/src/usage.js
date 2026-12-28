// License operations are essential; detailed usage/location is optional.
// No hardware IDs, MAC lookup, GPS, audio, notes or customer names are collected.
const DAY=86400;
const integer=(v,max=1000000000)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const text=(v,max=80)=>typeof v==='string'?v.replace(/[\x00-\x1f\x7f]/g,'').slice(0,max):'';
const uid=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
export function edgeNetwork(request){
 const ip=request.headers.get('CF-Connecting-IP')||'';
 if(ip.length>45||!(/^[0-9.]+$/.test(ip)||/^[a-fA-F0-9:.]+$/.test(ip)&&ip.includes(':')))return null;
 const cf=request.cf||{};
 return {ip,city:text(cf.city),region:text(cf.region),country:text(cf.country,2),timezone:text(cf.timezone)};
}
export function limits(data,previous={}){
 const mode=data.limit_mode??previous.limit_mode??'installations';
 const networks=data.max_public_ips??previous.max_public_ips??2;
 const activations=data.max_activations??previous.max_activations??0;
 if(!['installations','public_ips'].includes(mode)||!integer(networks,1000)||networks<1||!integer(activations,1000000))throw new TypeError('Invalid activation/network limits');
 return {limit_mode:mode,max_public_ips:networks,max_activations:activations};
}
function empty(installation,now){return {installation,first_seen:now,last_seen:now,activation_count:0,refresh_count:0,deactivation_count:0,session_starts:0,foreground_seconds:0,active_seconds:0,update_downloads:0,usage_consent:false,networks:[],history_since:now};}
export async function seedUsage(tx,kh){
 let totals=await tx.get('totals:'+kh);
 if(totals)return totals;
 totals={installations:0,activation_count:0,refresh_count:0,session_starts:0,foreground_seconds:0,active_seconds:0,update_downloads:0,history_since:Math.floor(Date.now()/1000)};
 const seats=await tx.list({prefix:'seat:'+kh+':'});
 for(const [key,seat]of seats){const id=key.split(':')[2],summaryKey='usage:'+kh+':'+id;
  if(!await tx.get(summaryKey))await tx.put(summaryKey,{...empty(id,seat.first_seen||seat.last_seen),version:seat.version||'unknown',last_seen:seat.last_seen,history_since:totals.history_since});
  totals.installations++;
 }
 await tx.put('totals:'+kh,totals);return totals;
}
function visibleNetwork(network,now,consent,privacy){
 if(!network)return null;
 return {id:network.id,seen:now,...(privacy?{ip:network.ip,details_seen:now}:{}),...(consent?{location_seen:now,city:network.city,region:network.region,country:network.country,timezone:network.timezone}:{})};
}
export async function enforceNetwork(tx,record,kh,network,data,now,Denied){
 if(record.limit_mode!=='public_ips')return;
 if(!network?.id)throw Error('Trusted connection metadata unavailable');
 const key='network:'+kh+':'+network.id,previous=await tx.get(key);
 if(!previous){const rows=await tx.list({prefix:'network:'+kh+':',limit:1001});if(rows.size>=record.max_public_ips)throw new Denied('This license has reached its public-IP/network limit. Ask the owner to release a previous network.');}
 const detail=visibleNetwork(network,now,data.usage_consent===true,data.privacy_version===1);
 await tx.put(key,{...previous,...detail,first_seen:previous?.first_seen||now,last_seen:now});
}
export async function contact(tx,kh,install,path,data,network,now){
 const totals=await seedUsage(tx,kh),key='usage:'+kh+':'+install;
 let row=await tx.get(key);
 if(!row){row=empty(install,now);totals.installations++;}
 row.last_seen=now;
 row.last_license_check=now;totals.last_license_check=now;
 const field=path==='/activate'?'activation_count':path==='/refresh'?'refresh_count':'deactivation_count';row[field]++;
 totals[field]=(totals[field]||0)+1;
 const v=text(data.app_version,40);if(/^\d+(?:\.\d+){1,3}(?:-preview)?$/.test(v))row.version=v;
 if(data.platform)row.platform=text(data.platform,40);
 row.active=path!=='/deactivate';
 if(data.usage_consent!==undefined){if(typeof data.usage_consent!=='boolean')throw new TypeError('Invalid usage preference');if(!data.usage_consent)row.usage_consent=false;else if(!row.opted_out_at)row.usage_consent=true;}
 if(data.privacy_version===1){row.privacy_version=1;if(network)row.last_license_network=visibleNetwork(network,now,false,true);}
 if(row.usage_consent&&network){
  const detail=visibleNetwork(network,now,true,true);
  row.networks=[...(row.networks||[]).filter(n=>n.id!==detail.id&&n.seen>=now-30*DAY),detail].slice(-16);
 }else if(!row.usage_consent)row.networks=[];
 await tx.put(key,row);await tx.put('totals:'+kh,totals);return row;
}
// Aggregate validly formed requests claiming a known license, including denials.
// This is a request count, never an inferred open/play/session count.
export async function licenseRequest(storage,kh,path,now){
 if(!['/activate','/refresh','/deactivate'].includes(path))return;
 await storage.transaction(async tx=>{
  if(!await tx.get('license:'+kh))return;
  const key='calls:'+kh,row=await tx.get(key)||{count:0,activate:0,refresh:0,deactivate:0,first_seen:now};
  row.count++;row[path.slice(1)]++;row.last_seen=now;
  await tx.put(key,row);
 });
}
export async function usageEvent(tx,kh,install,data,network,now){
 const key='usage:'+kh+':'+install;
 const totals=await seedUsage(tx,kh);let row=await tx.get(key);
 if(!row){row=empty(install,now);totals.installations++;}
 if(data.event==='opt_out'){
  row.usage_consent=false;row.networks=[];row.opted_out_at=now;row.revoked_sessions=[...(row.revoked_sessions||[]),...(uid(data.session)?[data.session]:[])].slice(-32);await tx.put(key,row);
  const daily=await tx.list({prefix:'daily:'+kh+':'+install+':'});if(daily.size)await tx.delete([...daily.keys()]);
  const sessions=await tx.list({prefix:'session:'+kh+':'+install+':'});if(sessions.size)await tx.delete([...sessions.keys()]);
  await tx.put('totals:'+kh,totals);return {received:true,usage_consent:false};
 }
 if(data.usage_consent!==true||data.privacy_version!==1)throw new TypeError('Optional usage reporting is not enabled');
 if(!['session','heartbeat','download'].includes(data.event)||!uid(data.session)||!integer(data.sequence))throw new TypeError('Invalid usage event');
 if(row.revoked_sessions?.includes(data.session))throw new TypeError('This usage session was opted out');
 if(data.event!=='session'&&!row.usage_consent)throw new TypeError('Start a new opted-in session');
 const sessionKey='session:'+kh+':'+install+':'+data.session;
 let session=await tx.get(sessionKey);
 if(!session&&data.event!=='session')throw new TypeError('Start a session before reporting usage');
 if(session&&data.sequence<=session.sequence)return {received:true,duplicate:true};
 const day=new Date(now*1000).toISOString().slice(0,10),dailyKey='daily:'+kh+':'+install+':'+day;
 const daily=await tx.get(dailyKey)||{day,session_starts:0,foreground_seconds:0,active_seconds:0,update_downloads:0,networks:[]};
 if(!session){session={created:now,last_seen:now,sequence:-1};row.session_starts++;totals.session_starts++;daily.session_starts++;}
 let foreground=0,active=0;
 if(data.event==='heartbeat'){
  if(!integer(data.foreground_seconds,120)||!integer(data.active_seconds,120)||data.active_seconds>data.foreground_seconds)throw new TypeError('Invalid session duration');
  foreground=Math.min(data.foreground_seconds,Math.max(0,now-session.last_seen)+5,120);
  active=Math.min(data.active_seconds,foreground);
 }
 if(data.event==='download'){
  if(!/^\d+(?:\.\d+){1,3}$/.test(data.download_version||''))throw new TypeError('Invalid download version');
  // A retry of the same completed product update is counted once per session.
  session.downloaded=session.downloaded||[];
  if(!session.downloaded.includes(data.download_version)){session.downloaded.push(data.download_version);session.downloaded=session.downloaded.slice(-20);row.update_downloads++;totals.update_downloads++;daily.update_downloads++;}
 }
 for(const item of [row,totals,daily]){item.foreground_seconds+=foreground;item.active_seconds+=active;}
 row.last_used=now;row.usage_consent=true;row.last_seen=now;
 if(data.platform)row.platform=text(data.platform,40);
 if(data.app_version)row.version=text(data.app_version,40);
 if(network){const detail=visibleNetwork(network,now,true,true);row.networks=[...(row.networks||[]).filter(n=>n.id!==detail.id&&n.seen>=now-30*DAY),detail].slice(-16);daily.networks=[...daily.networks.filter(n=>n.id!==detail.id),detail].slice(-8);}
 session.last_seen=now;session.sequence=data.sequence;
 await tx.put(sessionKey,session);await tx.put(dailyKey,daily);await tx.put(key,row);await tx.put('totals:'+kh,totals);
 return {received:true,usage_consent:true};
}
function redactRegistered(row,now){const clean={...row};if((row.details_seen||row.seen||0)<now-30*DAY){delete clean.ip;delete clean.details_seen;clean.details_expired=true;}if((row.location_seen||row.seen||0)<now-30*DAY)for(const field of ['city','region','country','timezone','location_seen'])delete clean[field];return clean;}
function redact(row,now){const clean={...row,networks:(row.networks||[]).filter(n=>n.seen>=now-30*DAY)};if(clean.last_license_network?.seen<now-30*DAY)delete clean.last_license_network;return clean;}
export async function reportUsage(storage,data,now){
 const kh=data.key_hash;
 if(!/^[a-f0-9]{64}$/.test(kh||''))throw new TypeError('Select a license');
 const record=await storage.get('license:'+kh);if(!record)throw new TypeError('Unknown license');
 await storage.transaction(tx=>seedUsage(tx,kh));
 const prefix='usage:'+kh+':';
 if(data.after&&(!data.after.startsWith(prefix)||!/^[a-f0-9]{32}$/.test(data.after.slice(prefix.length))))throw new TypeError('Invalid report cursor');
 const rows=await storage.list({prefix,limit:100,...(data.after?{startAfter:data.after}:{})});
 const installations=[];
 for(const [key,row]of rows){const seat=await storage.get('seat:'+kh+':'+row.installation);installations.push({...redact(row,now),active:!!seat});}
 const networks=await storage.list({prefix:'network:'+kh+':',limit:1000});
 const registered=[...networks.values()].map(n=>redactRegistered(n,now));
 const total=await storage.get('totals:'+kh);
 let days=[];
 if(data.installation){if(!uid(data.installation))throw new TypeError('Invalid installation');const rows=await storage.list({prefix:'daily:'+kh+':'+data.installation+':',limit:90,reverse:true});days=[...rows.values()].filter(d=>d.day>=new Date((now-90*DAY)*1000).toISOString().slice(0,10)).map(d=>redact(d,now));}
 return {license:{license_id:record.license_id,status:record.status,limit_mode:record.limit_mode||'installations',max_devices:record.max_devices,max_public_ips:record.max_public_ips||2,max_activations:record.max_activations||0,public_demo:!!record.public_demo},requests:await storage.get('calls:'+kh)||null,totals:total,registered_networks:registered,installations,next:rows.size===100?[...rows.keys()].at(-1):null,daily:days,retention:{network_details_days:30,daily_days:90},caveats:['Installation IDs are not physical device IDs. IPs identify networks, not devices or people.','City is an approximate IP estimate, not a MAC-address or GPS location.','Request counts include denials and retries for known license identifiers, exclude malformed/rate-limited traffic, and are not app-use counts.','Usage begins only after opting in. Offline activity and pre-activation website downloads are not inferred.']};
}
export async function pruneUsage(storage,now){
 // Sweep a bounded page per alarm so maintenance does not grow with the demo.
 for(const prefix of ['session:','daily:','usage:','network:']){
  const cursorKey='cleanup:'+prefix,cursor=await storage.get(cursorKey),rows=await storage.list({prefix,limit:100,...(cursor?{startAfter:cursor}:{})});
  for(const [key,row]of rows){
   if(prefix==='session:'&&row.last_seen<now-2*DAY)await storage.delete(key);
   else if(prefix==='daily:'&&row.day<new Date((now-90*DAY)*1000).toISOString().slice(0,10))await storage.delete(key);
   else if(prefix==='daily:'&&row.day<new Date((now-30*DAY)*1000).toISOString().slice(0,10)&&row.networks?.length)await storage.put(key,{...row,networks:[]});
   else if(prefix==='usage:'){const clean=redact(row,now);if(JSON.stringify(clean)!==JSON.stringify(row))await storage.put(key,clean);}
   else if(prefix==='network:'){const clean=redactRegistered(row,now);if(JSON.stringify(clean)!==JSON.stringify(row))await storage.put(key,clean);}
  }
  if(rows.size===100)await storage.put(cursorKey,[...rows.keys()].at(-1));else await storage.delete(cursorKey);
 }
}
