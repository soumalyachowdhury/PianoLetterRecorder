import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{LicenseRegistry} from '../src/worker.js';
import {edgeNetwork,pruneUsage,usageEvent} from '../src/usage.js';
const kh='a'.repeat(64),install='b'.repeat(32),network={id:'c'.repeat(64),ip:'203.0.113.10',city:'Example City',region:'Example region',country:'XX',timezone:'Etc/UTC'};
test('upgrading features on an existing license preserves its activation and lifetime allowance',async()=>{
 const f=await activationFixture({max_activations:1});const a=await f.call('/activate',{license_key:f.key});assert.equal(a.status,200);
 const policy=await f.storage.get('license:'+f.hash);
 const updated=await f.call('/admin/upsert',{...policy,features:['base','lyrics','chords']});assert.equal(updated.status,200);
 const r=await f.call('/refresh',{activation_secret:a.body.activation_secret});assert.equal(r.status,200);
 assert.deepEqual(r.body.token.payload.features,['base','lyrics','chords']);assert.equal((await f.storage.get('totals:'+f.hash)).installations,1);
 assert.equal((await f.storage.list({prefix:'seat:'+f.hash+':'})).size,1);
});
test('request counts include known-license denials without consuming quota; telemetry does not change last license check',async()=>{
 const f=await activationFixture({max_activations:1});
 const a=await f.call('/activate',{license_key:f.key,privacy_version:1,usage_consent:true});
 assert.equal(a.status,200);
 assert.equal((await f.call('/refresh',{activation_secret:a.body.activation_secret})).status,200);
 assert.equal((await f.call('/activate',{license_key:f.key,installation:'d'.repeat(32)})).status,403);
 const before=(await f.call('/admin/usage')).body;
 assert.equal(before.requests.count,3);assert.equal(before.requests.activate,2);assert.equal(before.requests.refresh,1);
 assert.equal(before.totals.installations,1);assert.equal(before.installations[0].refresh_count,1);
 const last=before.installations[0].last_license_check;
 await f.storage.transaction(tx=>usageEvent(tx,f.hash,install,{event:'session',session:'1'.repeat(32),sequence:0,usage_consent:true,privacy_version:1},network,last+60));
 const after=(await f.call('/admin/usage')).body;
 assert.equal(after.installations[0].last_seen,last+60);assert.equal(after.installations[0].last_license_check,last);
 assert.deepEqual(after.requests,before.requests);assert.equal(after.installations[0].networks[0].country,'XX');
});
class Store{
 constructor(){this.rows=new Map();this.alarm=null;}
 async get(k){return structuredClone(this.rows.get(k));}
 async put(k,v){this.rows.set(k,structuredClone(v));}
 async delete(keys){for(const k of Array.isArray(keys)?keys:[keys])this.rows.delete(k);}
 async list({prefix='',limit=100000,reverse=false,startAfter}={}){let keys=[...this.rows.keys()].filter(k=>k.startsWith(prefix)).sort();if(reverse)keys.reverse();if(startAfter)keys=keys.filter(k=>reverse?k<startAfter:k>startAfter);return new Map(keys.slice(0,limit).map(k=>[k,structuredClone(this.rows.get(k))]));}
 async transaction(fn){const saved=structuredClone(this.rows);try{return await fn(this);}catch(e){this.rows=saved;throw e;}}
 async getAlarm(){return this.alarm;}async setAlarm(t){this.alarm=t;}
}
test('complete release switches installers and matching documentation together; mismatched assets preserve the old release',async()=>{
 const f=await fixture();
 const artifact={filename:'PianoRecorder-8.38-Windows-Setup.exe',url:'https://example.invalid/releases/8.38/PianoRecorder-8.38-Windows-Setup.exe',bytes:2000,sha256:'a'.repeat(64)};
 const data={product:'piano-letter-recorder',version:'8.38',notes:'Staff notation and smooth audio',artifacts:{'windows-x64':artifact}};
 assert.equal((await f.call('/admin/release',data)).status,400);
 const doc=suffix=>({filename:'Piano-Letter-Recorder-8.38'+suffix,url:'https://example.invalid/releases/8.38/Piano-Letter-Recorder-8.38'+suffix,bytes:2000,sha256:'b'.repeat(64)});
 data.documentation={help:doc('-Feature-and-Help-Guide.pdf'),'chord-guide':doc('-Chord-Pads-Guide.pdf'),video:doc('-Studio-Walkthrough.mp4')};
 assert.equal((await f.call('/admin/release',data)).status,200);
 const before=await f.storage.get('release:stable');assert.deepEqual(before.documentation,data.documentation);
 assert.deepEqual(before.artifacts,data.artifacts);
 const bad=structuredClone(data);bad.documentation.video.url=bad.documentation.video.url.replace('/8.38/','/8.36/');
 assert.equal((await f.call('/admin/release',bad)).status,400);
 assert.deepEqual(await f.storage.get('release:stable'),before);
});
async function fixture(policy={}){
 const storage=new Store(),reg=new LicenseRegistry({storage},{});reg.signed=async payload=>({payload,signature:'test'});
 await storage.put('license:'+kh,{key_hash:kh,license_id:'TEST',status:'active',features:['base'],max_devices:1,expiry:null,public_demo:false,limit_mode:'public_ips',max_public_ips:2,max_activations:2,...policy});
 const call=async(path,data={},net=network)=>{const r=await reg.fetch(new Request('https://registry'+path,{method:'POST',body:JSON.stringify({data:{installation:install,key_hash:kh,app_version:'8.29',...data},bucket:'test',network:net})}));return {status:r.status,body:await r.json()};};
 return {storage,reg,call};
}
// For activation, the registry hashes a real test key. Use the same setup hash.
async function activationFixture(policy={}){
 const f=await fixture(policy),key='PN-'+'1'.repeat(32),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const record=await f.storage.get('license:'+kh);await f.storage.delete('license:'+kh);await f.storage.put('license:'+hash,{...record,key_hash:hash});
 const call=async(path,data={},net=network)=>f.call(path,{key_hash:hash,...data},net);
 return {...f,call,key,hash};
}
test('VST grants are signed separately; legacy Piano Recorder features and installation remain unchanged',async()=>{
 const f=await activationFixture({vst_products:['melodiverse-transcribe']});
 const a=await f.call('/activate',{license_key:f.key,privacy_version:1});assert.equal(a.status,200);
 assert.deepEqual(a.body.token.payload.features,['base']);
 assert.deepEqual(a.body.token.payload.vst_products,['melodiverse-transcribe']);
 const refreshed=await f.call('/refresh',{activation_secret:a.body.activation_secret});
 assert.equal(refreshed.status,200);assert.equal(refreshed.body.token.payload.installation,install);
 assert.deepEqual(refreshed.body.token.payload.vst_products,['melodiverse-transcribe']);
 assert.equal((await f.storage.get('totals:'+f.hash)).installations,1);
});
test('same network can serve multiple installations; a third network is rejected atomically',async()=>{
 const f=await activationFixture({max_activations:0});
 let a=await f.call('/activate',{license_key:f.key,privacy_version:1});assert.equal(a.status,200);
 let b=await f.call('/activate',{license_key:f.key,installation:'d'.repeat(32),privacy_version:1});assert.equal(b.status,200);
 const net2={...network,id:'e'.repeat(64),ip:'203.0.113.11'};
 assert.equal((await f.call('/refresh',{activation_secret:a.body.activation_secret},net2)).status,200);
 const before=await f.storage.get('totals:'+f.hash);
 const rejected=await f.call('/activate',{license_key:f.key,installation:'f'.repeat(32)},{...network,id:'f'.repeat(64)});
 assert.equal(rejected.status,403);assert.match(rejected.body.error,/public-IP/);assert.deepEqual(await f.storage.get('totals:'+f.hash),before);
});
test('updates and repeat activation keep the lifetime count; deactivation does not reset the allowance',async()=>{
 const f=await activationFixture({max_activations:1});const a=await f.call('/activate',{license_key:f.key});assert.equal(a.status,200);
 assert.equal((await f.call('/refresh',{activation_secret:a.body.activation_secret,app_version:'8.30'})).status,200);
 assert.equal((await f.storage.get('totals:'+f.hash)).installations,1);
 assert.equal((await f.call('/deactivate',{activation_secret:a.body.activation_secret})).status,200);
 const b=await f.call('/activate',{license_key:f.key});assert.equal(b.status,200);
 assert.equal((await f.call('/activate',{license_key:f.key,installation:'e'.repeat(32)})).status,403);
 assert.equal((await f.storage.get('totals:'+f.hash)).installations,1);
});
test('legacy installation limits still work and no raw IP/city is retained for undisclosed legacy clients',async()=>{
 const f=await activationFixture({limit_mode:'installations'});await f.call('/activate',{license_key:f.key});
 assert.equal((await f.call('/activate',{license_key:f.key,installation:'d'.repeat(32)})).status,403);
 const r=await f.call('/admin/usage',{key_hash:f.hash});assert.equal(r.body.installations.length,1);assert.deepEqual(r.body.installations[0].networks,[]);
 assert(!JSON.stringify([...f.storage.rows.values()]).includes(network.ip));
});
test('usage is opt-in, heartbeat sequences are idempotent and arbitrary durations are rejected',async()=>{
 const f=await activationFixture(),a=await f.call('/activate',{license_key:f.key,privacy_version:1});const auth={activation_secret:a.body.activation_secret,session:'1'.repeat(32),sequence:0};
 assert.equal((await f.call('/usage',{...auth,event:'session'})).status,400);
 const usage={...auth,usage_consent:true,privacy_version:1};assert.equal((await f.call('/usage',{...usage,event:'session'})).status,200);
 const event={...usage,event:'heartbeat',sequence:1,foreground_seconds:90,active_seconds:90};
 assert.equal((await f.call('/usage',event)).status,200);const row=await f.storage.get('usage:'+f.hash+':'+install);assert(row.foreground_seconds<=5);
 assert.equal((await f.call('/usage',event)).body.duplicate,true);assert.deepEqual(await f.storage.get('usage:'+f.hash+':'+install),row);
 assert.equal((await f.call('/usage',{...event,sequence:2,foreground_seconds:9999})).status,400);
});
test('opt-out works after expiry and removes optional location/session/daily history',async()=>{
 const f=await activationFixture(),a=await f.call('/activate',{license_key:f.key,privacy_version:1,usage_consent:true}),auth={activation_secret:a.body.activation_secret,session:'1'.repeat(32),sequence:0,usage_consent:true,privacy_version:1};
 await f.call('/usage',{...auth,event:'session'});const record=await f.storage.get('license:'+f.hash);await f.storage.put('license:'+f.hash,{...record,status:'revoked'});
 assert.equal((await f.call('/usage',{activation_secret:a.body.activation_secret,event:'opt_out'})).status,200);
 const row=await f.storage.get('usage:'+f.hash+':'+install);assert.equal(row.usage_consent,false);assert.deepEqual(row.networks,[]);
 assert.equal((await f.storage.list({prefix:'daily:'})).size,0);assert.equal((await f.storage.list({prefix:'session:'})).size,0);
});
test('owner network release restores a slot without changing the lifetime activation history',async()=>{
 const f=await activationFixture({max_public_ips:1,max_activations:0});await f.call('/activate',{license_key:f.key});
 const net2={...network,id:'2'.repeat(64)};assert.equal((await f.call('/activate',{license_key:f.key,installation:'e'.repeat(32)},net2)).status,403);
 assert.equal((await f.call('/admin/release-network',{key_hash:f.hash,network_id:network.id})).status,200);
 assert.equal((await f.call('/activate',{license_key:f.key,installation:'e'.repeat(32)},net2)).status,200);
 assert.equal((await f.storage.get('totals:'+f.hash)).installations,2);
});
test('public admin reports require owner authentication and client-supplied IP/city are not trusted',async()=>{
 let forwarded;const env={SIGNING_KEY:'configured',ADMIN_TOKEN:'owner',LICENSES:{idFromName:()=>0,get:()=>({fetch:async(_,args)=>{forwarded=JSON.parse(args.body);return Response.json({ok:true});}})}};
 const admin=await worker.fetch(new Request('https://service/admin/usage',{method:'POST',body:'{}'}),env,{});assert.equal(admin.status,401);
 const req=new Request('https://service/refresh',{method:'POST',headers:{'CF-Connecting-IP':'203.0.113.10'},body:JSON.stringify({ip:'evil',city:'fake'})});Object.defineProperty(req,'cf',{value:{city:'Edge city',country:'GB',latitude:'private',postalCode:'private'}});
 await worker.fetch(req,env,{});assert.equal(forwarded.network.ip,'203.0.113.10');assert.equal(forwarded.network.city,'Edge city');assert(!('latitude'in forwarded.network));assert(!('postalCode'in forwarded.network));
});
test('retention clears old raw network data while keeping quota identifiers and aggregate counts',async()=>{
 const f=await activationFixture(),now=Math.floor(Date.now()/1000),old=now-40*86400;await f.call('/activate',{license_key:f.key,privacy_version:1,usage_consent:true});
 await f.storage.put('network:'+f.hash+':'+network.id,{...network,first_seen:old,last_seen:old});await f.storage.put('daily:'+f.hash+':'+install+':old',{day:new Date(old*1000).toISOString().slice(0,10),networks:[{...network,seen:old}]});
 await pruneUsage(f.storage,now);const n=await f.storage.get('network:'+f.hash+':'+network.id);assert.equal(n.id,network.id);assert.equal(n.ip,undefined);
 const daily=[...(await f.storage.list({prefix:'daily:'})).values()][0];assert.deepEqual(daily.networks,[]);
});
test('location is opt-in while disclosed license IP remains distinguishable from optional usage',async()=>{
 const f=await activationFixture();await f.call('/activate',{license_key:f.key,privacy_version:1,usage_consent:false});
 const r=await f.call('/admin/usage',{key_hash:f.hash}),row=r.body.installations[0];assert.equal(row.last_license_network.ip,network.ip);assert.equal(row.last_license_network.city,undefined);assert.deepEqual(row.networks,[]);
});
test('owner reports paginate installation histories instead of returning an unbounded table',async()=>{
 const f=await activationFixture({max_activations:0});
 for(let i=0;i<105;i++){const id=i.toString(16).padStart(32,'0');await f.storage.put('usage:'+f.hash+':'+id,{installation:id,first_seen:1,last_seen:2,networks:[]});}
 const first=await f.call('/admin/usage',{key_hash:f.hash});assert.equal(first.body.installations.length,100);assert(first.body.next);
 const second=await f.call('/admin/usage',{key_hash:f.hash,after:first.body.next});assert.equal(second.body.installations.length,5);assert.equal(second.body.next,null);
});
test('malformed license limits cannot replace the existing policy',async()=>{
 const f=await activationFixture(),record=await f.storage.get('license:'+f.hash);
 const result=await f.call('/admin/upsert',{...record,limit_mode:'public_ips',max_public_ips:0});assert.equal(result.status,400);assert.deepEqual(await f.storage.get('license:'+f.hash),record);
});
