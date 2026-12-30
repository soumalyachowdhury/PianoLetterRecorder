import {appFreeHttp,appFreeRoute} from './app-free-purchase.js';
import {appHttp,appRoute} from './app-purchase.js';
import {financials} from './financials.js';
import {teamUsers} from './team-users.js';
import {deleteLicenses} from './license-cleanup.js';
import {freeLicense} from './free-license.js';
import {taxPreview} from './tax-preview.js';
import {sandboxRoute,verifyStripeEvent,start,reconcile,stripeCall,sandboxPricing} from './stripe-sandbox.js';
import {readPricing,savePricing} from './pricing.js';
import {listPurchases,deletePurchases,PurchaseConflict} from './purchase-ledger.js';
import {integration,API_PATHS} from './integration.js';
import {ownerRegister,RegisterConflict} from './owner-register.js';
import {edgeNetwork,limits,seedUsage,enforceNetwork,contact,usageEvent,reportUsage,pruneUsage,licenseRequest} from './usage.js';
const FEATURES=['base','lyrics','chords','melody','lessons'];
const enc=new TextEncoder();
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function hash(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
function sorted(value){return Array.isArray(value)?value.map(sorted):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])])):value;}
const canonical=value=>JSON.stringify(sorted(value)).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const random=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
async function equal(a,b){return await hash(String(a))===await hash(String(b));}
class Denied extends Error{}

export default {async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(path.startsWith('/admin/team/')){
   if(request.method!=='POST')return reply({error:'POST required'},405);
   if(!env.ADMIN_TOKEN||!await equal(request.headers.get('Authorization'),'Bearer '+env.ADMIN_TOKEN))return reply({error:'Owner authentication required'},401);
   const raw=await request.text();if(enc.encode(raw).length>8192)return reply({error:'Request too large'},413);
   let data;try{data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw Error();}catch{return reply({error:'JSON object required'},400);}
   data.bucket=await hash(request.headers.get('CF-Connecting-IP')||'internal');
   const stub=env.LICENSES.get(env.LICENSES.idFromName('team-auth-v1'));
   return stub.fetch('https://registry'+path,{method:'POST',body:JSON.stringify({data})});
  }
  const freeAppResponse=await appFreeHttp(request,env);if(freeAppResponse)return freeAppResponse;
  const appResponse=await appHttp(request,env,{edgeNetwork,hash});if(appResponse)return appResponse;
  if(path==='/favicon.svg'&&['GET','HEAD'].includes(request.method))return new Response(request.method==='HEAD'?null:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#ffe1bf"/><stop offset="1" stop-color="#b185f9"/></linearGradient></defs><circle cx="32" cy="32" r="29" fill="#14121d" stroke="#e0ad7b" stroke-width="2.5"/><g fill="url(#a)" transform="translate(32 32) skewX(-12)"><rect x="-19" y="-12" width="6" height="24" rx="3"/><rect x="-9" y="-20" width="6" height="40" rx="3"/><rect x="1" y="-25" width="6" height="50" rx="3"/><rect x="11" y="-15" width="6" height="30" rx="3"/></g></svg>',{headers:{'Content-Type':'image/svg+xml; charset=utf-8','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}});
  const freeMatch=path.match(/^\/api\/v1\/free-license\/(start|verify|upgrade)$/),freeTest=path.match(/^\/admin\/free-test\/(start|verify|upgrade)$/);
  if(freeMatch||freeTest){
    const origin='https://sound.melodiverse.cc',headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin','Cache-Control':'no-store'};
    const out=(body,status=200)=>Response.json(body,{status,headers});
    if(freeTest){if(!env.ADMIN_TOKEN||!await equal(request.headers.get('Authorization'),'Bearer '+env.ADMIN_TOKEN))return out({error:'Owner authentication required'},401);}
    else {if(request.headers.get('Origin')!==origin)return out({error:'Invalid origin'},403);if(request.method==='OPTIONS')return new Response(null,{status:204,headers});}
    if(request.method!=='POST'||!request.headers.get('Content-Type')?.startsWith('application/json'))return out({error:'POST JSON required'},405);
    if(Number(request.headers.get('Content-Length'))>2048)return out({error:'Request too large'},413);
    try{const raw=await request.text();if(raw.length>2048)return out({error:'Request too large'},413);const data=JSON.parse(raw);
      const bucket=await hash(request.headers.get('CF-Connecting-IP')||'unknown');
      const registry=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
      const supplied=freeTest?await (await registry.fetch('https://registry/public/pricing')).json():null;
      const service=freeTest?env.LICENSES.get(env.LICENSES.idFromName('free-claim-test-v1')):registry;
      const r=await service.fetch('https://registry/internal/free-license/'+(freeTest?'test/':'live/')+(freeTest||freeMatch)[1],{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,bucket,supplied})});
      return new Response(r.body,{status:r.status,headers:{...headers,'Content-Type':'application/json'}});
    }catch{return out({error:'Free license service unavailable.'},503);}
  }
  const sandboxOwner=['/admin/sandbox-state','/admin/sandbox-prices','/admin/sandbox-start','/admin/sandbox-reconcile','/admin/sandbox-send','/admin/sandbox-delete'].includes(path);
  if(sandboxOwner||path==='/stripe/sandbox-webhook'){
    if(request.method!=='POST')return reply({error:'POST required'},405);
    if(sandboxOwner&&(!env.ADMIN_TOKEN||!await equal(request.headers.get('Authorization'),'Bearer '+env.ADMIN_TOKEN)))return reply({error:'Owner authentication required'},401);
    const raw=await request.text();if(enc.encode(raw).length>(sandboxOwner?16384:250000))return reply({error:'Request too large'},413);
    let data;
    if(sandboxOwner){try{data=JSON.parse(raw);if(!data||Array.isArray(data)||typeof data!=='object')throw Error();}catch{return reply({error:'JSON object required'},400);}}
    else{data=await verifyStripeEvent(raw,request.headers.get('Stripe-Signature'),env.STRIPE_SANDBOX_WEBHOOK,Math.floor(Date.now()/1000));if(!data)return reply({error:'Invalid sandbox webhook signature'},400);}
    const sandbox=env.LICENSES.get(env.LICENSES.idFromName('commerce-sandbox-v1'));
    return sandbox.fetch('https://registry'+(sandboxOwner?path:'/internal/sandbox-webhook'),{method:'POST',body:JSON.stringify({data}),headers:{'Content-Type':'application/json'}});
  }

  if(path==='/mobile')return Response.redirect(new URL('/mobile/',request.url),302);
  if((path==='/mobile/'||/^\/mobile\/0\.1\.[0-3]\//.test(path))&&['GET','HEAD'].includes(request.method)){
    const stable=path==='/mobile/',mobileVersion=stable?'0.1.1':path.split('/')[2];const tail=stable?'index.html':path.slice(('/mobile/'+mobileVersion+'/').length)||'index.html';
    if(!/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+$/.test(tail)||tail.includes('..')||!env.RELEASE_FILES)return reply({error:'File unavailable'},404);
    const object=await env.RELEASE_FILES.get('mobile-web/'+mobileVersion+'/'+tail);
    if(!object)return reply({error:'File unavailable'},404);
    const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',txt:'text/plain; charset=utf-8',sf2:'application/octet-stream'};
    const headers=new Headers({'Content-Type':types[tail.split('.').pop()]||'application/octet-stream','Content-Length':String(object.size),'ETag':object.httpEtag,'X-Content-Type-Options':'nosniff','Cache-Control':tail==='index.html'?'no-cache':'public, max-age=86400','Referrer-Policy':'same-origin'});
    if(stable){headers.delete('Content-Length');headers.set('Cache-Control','no-cache');return new Response(request.method==='HEAD'?null:(await object.text()).replace('<head>','<head><base href="/mobile/'+mobileVersion+'/">'),{headers});}
    return new Response(request.method==='HEAD'?null:object.body,{headers});
  }
  if(['/download/windows','/download/mac'].includes(path)&&['GET','HEAD'].includes(request.method)){
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1')),data=await(await stub.fetch('https://registry/releases/latest')).json(),key=path.endsWith('windows')?'windows-x64':'mac-universal',url=data.release?.payload?.artifacts?.[key]?.url;
    if(!url)return reply({error:'Installer temporarily unavailable'},503);
    return new Response(null,{status:302,headers:{Location:url,'Cache-Control':'no-store'}});
  }
  if(['/download/help','/download/chord-guide'].includes(path)&&['GET','HEAD'].includes(request.method)){
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1')),data=await(await stub.fetch('https://registry/releases/latest')).json(),v=data.release?.payload?.version;
    if(!v||!/^\d+(?:\.\d+){1,3}$/.test(v))return reply({error:'Guide temporarily unavailable'},503);
    const suffix=path==='/download/help'?'Feature-and-Help':'Chord-Pads';
    return new Response(null,{status:302,headers:{Location:'/downloads/releases/'+v+'/Piano-Letter-Recorder-'+v+'-'+suffix+'-Guide.pdf','Cache-Control':'no-store'}});
  }
  if(path==='/download/android')return new Response(null,{status:302,headers:{Location:'/downloads/releases/0.1.1/Piano-Letter-Recorder-Mobile-0.1.1-Preview.apk','Cache-Control':'no-store'}});
  if(path==='/download/ios'){
    if(env.PUBLIC_TESTFLIGHT_URL&&/^https:\/\/testflight.apple.com\/join\/[A-Za-z0-9]+$/.test(env.PUBLIC_TESTFLIGHT_URL))return new Response(null,{status:302,headers:{Location:env.PUBLIC_TESTFLIGHT_URL,'Cache-Control':'no-store'}});
    return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>iPhone and iPad testing</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><main style="font:18px/1.7 system-ui;max-width:650px;margin:10vh auto;padding:24px"><h1>iPhone and iPad testing</h1><p>The app is available to invited testers in TestFlight. A shared public invitation is being prepared for Apple beta review.</p><p>Existing testers: open TestFlight and tap Update. New testers: contact <a href="mailto:soumalyachowdhury@gmail.com">soumalyachowdhury@gmail.com</a> for an invitation. Personal invitations cannot be reused as public download links.</p><p><a href="/">Back to downloads</a></p></main>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  }
  if(path==='/privacy'&&request.method==='GET')return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>License and usage privacy</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><main style="font:17px/1.65 system-ui;max-width:800px;margin:40px auto;padding:20px"><h1>License and usage privacy</h1><p>License checks send the license identifier, a random installation ID, app version, platform and UTC check time. Your public connection IP is processed for network-based license limits. Updated apps disclose this before activation. An installation ID counts an app installation, not a physical device; public IPs count networks, not people or devices. MAC addresses are not collected or inferred.</p><p>Optional Share usage reporting is off by default. If enabled, the publisher receives session starts, foreground/active minutes, successful in-app update downloads, and approximate IP-based city/region/country. City may be wrong or reflect a VPN or mobile carrier. No GPS, postal address, personal-name lookup, microphone audio, notes, song titles or recordings are sent.</p><p>Recent IP/location details are visible for up to 30 days and removed by periodic cleanup. Daily usage is retained for 90 days. Registered network identifiers used for license enforcement remain until the owner releases them. Aggregate license/check counts and previously shared usage totals remain for license administration. You can turn off optional usage sharing in License; it stops future reports and removes optional detailed history for that installation. Required licensing checks still operate. Aggregate request counters include validly formed activation, refresh and deactivation requests claiming a known license, including retries or denied requests; these are not app-use counts. Malformed and rate-limited requests are excluded. Last successful license checks and optional usage reports have separate timestamps.</p><p>Initial public website downloads cannot be attributed to a license before activation. Offline use is not inferred. Restoring or clearing app data may create a new installation ID; ordinary updates keep the saved ID.</p><p>For purchases or demos, the publisher may record a supplied contact name/email and payment provider, transaction ID, amount/currency and payment time in the private license register. These support license delivery, support and purchase reconciliation; they are separate from optional app usage/location reporting. Payment details are provided by the publisher or its verified website backend, not inferred from an IP address. The license service does not collect card numbers or send purchase email automatically. Demo contact and payment fields are optional.</p><p>Only the authenticated license owner can access reports. Customer names appear only if the owner records them in their private register or the customer provides them.</p><p>Contact <a href="mailto:soumalyachowdhury@gmail.com">soumalyachowdhury@gmail.com</a> for license or privacy requests.</p><p><a href="/">Downloads</a></p></main>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
  if(path==='/'&&request.method==='GET'){
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));const data=await (await stub.fetch('https://registry/releases/latest')).json();
    const release=data.release?.payload;const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const demoKey=/^PN-[A-F0-9]{32}$/.test(env.PUBLIC_DEMO_KEY||'')?env.PUBLIC_DEMO_KEY:'Ask the owner for a demo key';
    const demo=`<div class="card" style="border-color:#65d0bf"><h2>Download and try the demo</h2><p><strong>Free demo key - all five features enabled</strong></p><p>Copy this key:</p><code style="display:block;padding:18px;background:#0a121b;color:#65d0bf;font-size:20px;word-break:break-all;user-select:all">${demoKey}</code><ol><li>Download the full <strong>Windows</strong> or <strong>Mac</strong> installer above.</li><li>Install and open Piano Letter Recorder.</li><li>Click <strong>License</strong> at the top, or <strong>Help → License and enabled features</strong>.</li><li>Paste the key and click <strong>Activate / upgrade license</strong>.</li></ol><p>Includes instruments, rhythm, voice and exports; lyrics; chord and note transcription; partner lessons and comparison.</p><p><strong>Three-month demo offer. Fixed expiry: March 9, 2027 at 00:00 UTC.</strong> This shared key can be used by multiple demo users. It does not restart a fresh three-month period on each installation.</p></div>`;
    const tutorial = `<div class="card" id="tutorial827">
      <h2>Smoother mixed playback and independent pad timing · 8.36</h2>
      <p>Open <strong>Help &gt; Memory and audio performance</strong>, or click the RAM indicator. Follow a bounded 30-minute memory trend alongside handles, threads, MIDI queues, actual audio blocks and missed audio deadlines. Export a local CSV for troubleshooting. Low average CPU does not rule out short audio stalls; memory growth alone does not prove a leak.</p>
      <p>CPU/RAM collection now runs in a separate process, and waveform drawing is batched to avoid interrupting real-time audio. Chord-pad patterns use an independent clock with output-latency compensation rather than waiting for screen timers. The selected ASIO buffer stays in effect; try 128 samples, then 256 if your measured stream crackles. Smart 50% and Next bar still intentionally launch pads at a musical boundary; choose Immediate for the current pattern phase.</p>
      <video controls playsinline preload="metadata" style="width:100%;border-radius:8px" src="/downloads/releases/8.36/Piano-Letter-Recorder-8.36-Performance-and-Latency.mp4"></video>
      <p>25-second captioned performance walkthrough, without audio.</p><p><a class="button" href="/downloads/releases/8.36/Piano-Letter-Recorder-8.36-Performance-and-Latency.mp4">Download performance walkthrough</a></p>
      <h2>Keyboard and chord-pad tones · 8.34</h2>
      <p>Click <strong>My MIDI</strong> in the track header to choose the keyboard instrument. Choose a separate <strong>Pad tone</strong> and pad <strong>Volume</strong>. The new <strong>Synth pad (warm)</strong> provides soft background fill. Keyboard notes stay blue; pad notes stay purple. Save projects to keep both tones for playback and export.</p>
      <p>Worksheets add a separate <strong>pink chord-pad row</strong> when pad notes are present. PDF keeps the color; plain text labels the row <strong>Chord pads</strong>.</p>
      <video controls playsinline preload="metadata" style="width:100%;border-radius:8px" src="/downloads/releases/8.34/Piano-Letter-Recorder-8.34-Keyboard-and-Pad-Tones.mp4"></video>
      <p>22-second captioned walkthrough, without audio.</p>
      <p><a class="button" href="/downloads/releases/8.34/Piano-Letter-Recorder-8.34-Keyboard-and-Pad-Tones.mp4">Download the tone and worksheet walkthrough</a></p>
      <h3 id="microphone-tutorial832">Earlier microphone tutorial</h3>
      <h2>Microphone chords and feature purchases</h2>
      <p>The microphone can estimate several pitched notes as editable MIDI. New recordings retain capture-time sample positions through queues, resampling and chord confirmation, so analysis buffering does not shift them along the timeline. See the workflow and feature picker in under one minute, with unhurried narration.</p>
      <video controls playsinline preload="metadata" style="width:100%;border-radius:8px" src="/downloads/releases/8.32/Piano-Letter-Recorder-8.32-Microphone-Chords-and-Features.mp4"></video>
      <p><a class="button" href="/downloads/releases/8.32/Piano-Letter-Recorder-8.32-Microphone-Chords-and-Features.mp4">Download the new feature tutorial</a></p>
      <p><strong>Purchase preview:</strong> Open License &gt; Purchase features to choose add-ons and a term, complete Stripe sandbox checkout, return to Check purchase, then apply the verified test license. Your original activation is preserved. <strong>Live payments are disabled.</strong> The older microphone video’s purchase section is superseded by the current guide and the captioned walkthrough below.</p><h2>Purchase and license walkthrough</h2><video controls playsinline preload="metadata" style="width:100%;border-radius:8px" src="/downloads/releases/8.33/Piano-Letter-Recorder-8.33-Purchase-Walkthrough.mp4"></video><p>27-second captioned walkthrough; no audio. Includes checkout, verified activation, upgrades and restoring a saved test key.</p><a class="button" href="/downloads/releases/8.33/Piano-Letter-Recorder-8.33-Purchase-Walkthrough.mp4">Download purchase walkthrough</a>
      <h2>Desktop walkthrough</h2>
      <p>Watch the full workflow, including the full-width studio, optional track hiding, and the transcription Wait / Cancel prompt. About four and a half minutes. The new ten-pad controls and repeat options are covered in the current guides below.</p>
      <video controls playsinline preload="metadata" style="width:100%;border-radius:8px" src="/downloads/releases/8.27/Piano-Letter-Recorder-8.27-Tutorial.mp4"></video>
      <p><a class="button" href="/downloads/releases/8.27/Piano-Letter-Recorder-8.27-Tutorial.mp4">Download the workflow tutorial</a></p>
      <p>Chapters: keyboard 0:13 \xB7 Record 0:30 \xB7 notation 0:50 \xB7 scale/raga 1:07 \xB7 chord pads 1:22 \xB7 rhythm 1:42 \xB7 voice 1:57 \xB7 audio reference 2:13 \xB7 partner Send / Accept 2:33 \xB7 comparison 3:08 \xB7 track visibility 3:24 \xB7 Wait / Cancel 3:49.</p>
      <p><a style="color:#65d0bf" href="/download/help">Download the updated illustrated help guide (PDF)</a></p>
      <p><a style="color:#65d0bf" href="/download/chord-guide">Download the updated chord-pad guide (PDF)</a></p>
      <p>Use the demo key and activation steps above. Create content or a video, post it on your timeline, then email the post link to <a style="color:#65d0bf" href="mailto:soumalyachowdhury@gmail.com">soumalyachowdhury@gmail.com</a> for review. Rewards apply to accepted content.</p>
    </div>`;
    const buttons=release?Object.entries(release.artifacts).map(([target,a])=>`<a class="button" href="/download/${target==='windows-x64'?'windows':'mac'}">Download ${target==='windows-x64'?'Windows installer':'Mac installer'}</a>`).join(' '):'<p>The first release is being prepared.</p>';
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Piano Letter Recorder downloads</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><style>body{margin:0;background:#101923;color:#edf4f8;font:17px system-ui;line-height:1.65}main{max-width:820px;margin:8vh auto;padding:30px}h1{font-size:40px;line-height:1.15}.tag{color:#65d0bf}.button{display:inline-block;background:#65d0bf;color:#10202a;padding:13px 20px;border-radius:8px;margin:12px 10px 12px 0;font-weight:700;text-decoration:none}pre{white-space:pre-wrap;font:inherit;color:#c6d5df}.card{border:1px solid #334654;padding:24px;border-radius:12px;margin-top:28px}small{color:#b9c8d1}</style><main><div class="tag">DESKTOP MUSIC STUDIO</div><h1>Piano Letter Recorder</h1><p>Record MIDI, work with rhythm and vocals, generate alphabetic music sheets, and practice with a partner.</p>${buttons}<p>Bookmark this page: its address and download buttons stay the same when updates are published.</p><p>Full installers for new users and existing installations. Ask the app owner for a license key; enter it in <strong>License → Activate / upgrade license</strong> after installation.</p>${demo}${tutorial}<div class="card"><h2>What’s new</h2><pre>${escape((release?.notes||'Release preparation is in progress.').replace(/\b\d+\.\d+(?:\.\d+)?\b/g,''))}</pre></div><div class="card"><h2>Installing and updating</h2><p>Windows: open the downloaded Setup file. Mac: unzip the download and run Install Piano Recorder.command. The Mac installer includes Intel and Apple Silicon runtimes.</p><p>Save your project and close the app before an update. Check for updates from Help → Product updates / installation history and download updates directly.</p><small>Mac build is unsigned and not notarized; macOS may require explicit approval. It has not been tested on physical Mac hardware here. Audio transcription is approximate and is best with a clear solo voice or instrument.</small></div><p><small>License checks use an installation ID, version and connection metadata for license limits. Optional usage sharing is controlled in the app. <a href="/privacy">License and usage privacy</a>. Recordings are not uploaded to this license or update service. No Cloudflare account is needed by app users.</small></p></main></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'}});
  }
  if(path==='/api/v1/tax-preview'){
    const origin='https://sound.melodiverse.cc',headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin','Cache-Control':'no-store'};
    const out=(body,status=200)=>Response.json(body,{status,headers});
    if(request.headers.get('Origin')!==origin)return out({error:'Invalid origin'},403);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(request.method!=='POST'||!request.headers.get('Content-Type')?.startsWith('application/json'))return out({error:'POST JSON required'},405);
    if(Number(request.headers.get('Content-Length'))>2048)return out({error:'Request too large'},413);
    try{const raw=await request.text();if(raw.length>2048)return out({error:'Request too large'},413);const data=JSON.parse(raw);
      const registry=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));const catalog=await(await registry.fetch('https://registry/public/pricing')).json();
      const bucket=await hash(request.headers.get('CF-Connecting-IP')||'unknown');
      const service=env.LICENSES.get(env.LICENSES.idFromName('tax-preview-sandbox-v1'));
      const response=await service.fetch('https://registry/internal/tax-preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,catalog,bucket})});
      return new Response(response.body,{status:response.status,headers:{...headers,'Content-Type':'application/json'}});
    }catch{return out({error:'Sandbox tax estimate unavailable.'},503);}
  }
  if(path==='/api/v1/pricing'&&request.method==='GET'){
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
    const response=await stub.fetch('https://registry/public/pricing');
    const headers=new Headers(response.headers);headers.set('Access-Control-Allow-Origin','https://sound.melodiverse.cc');headers.set('Vary','Origin');
    return new Response(response.body,{status:response.status,headers});
  }
  if(path==='/health'&&request.method==='GET')return reply({service:'piano-license-service',status:'up',version:1});
  if(path.startsWith('/downloads/')&&['GET','HEAD'].includes(request.method)){
    const key=decodeURIComponent(path.slice('/downloads/'.length));
    if(!/^releases\/[0-9]+(?:\.[0-9]+){1,3}\/[A-Za-z0-9_.-]+$/.test(key)||!env.RELEASE_FILES)return reply({error:'File unavailable'},404);
    const object=await env.RELEASE_FILES.get(key);
    if(!object){
      const index=await env.RELEASE_FILES.get(key+'.parts.json');if(!index)return reply({error:'File unavailable'},404);
      const info=await index.json();const stream=new FixedLengthStream(info.bytes);
      if(request.method!=='HEAD')ctx.waitUntil((async()=>{
        try{
          for(const part of info.parts){const item=await env.RELEASE_FILES.get(part);if(!item)throw Error('Missing release part');await item.body.pipeTo(stream.writable,{preventClose:true});}
          await stream.writable.getWriter().close();
        }catch(e){await stream.writable.abort(e);}
      })());
      return new Response(request.method==='HEAD'?null:stream.readable,{headers:{'Content-Type':'application/zip','Content-Length':String(info.bytes),'Cache-Control':'public, max-age=2592000, immutable','Content-Disposition':'attachment; filename="'+key.split('/').pop()+'"','X-Content-Type-Options':'nosniff'}});
    }
    const headers=new Headers();object.writeHttpMetadata(headers);headers.set('Content-Length',String(object.size));headers.set('ETag',object.httpEtag);headers.set('Cache-Control','public, max-age=2592000, immutable');headers.set('X-Content-Type-Options','nosniff');headers.set('Content-Disposition','attachment; filename="'+key.split('/').pop()+'"');
    return new Response(request.method==='HEAD'?null:object.body,{headers});
  }
  if(path==='/releases/latest'&&request.method==='GET'){
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));return stub.fetch('https://registry/releases/latest');
  }
  const integrationAPI=API_PATHS.includes(path);
  if(integrationAPI){
    if(request.method!=='POST')return reply({error:'Use POST from your website backend'},405);
    if(request.headers.has('Origin'))return reply({error:'Backend requests only; browser calls are not allowed'},403);
    if(!env.INTEGRATION_TOKEN)return reply({error:'Integration API is not configured'},503);
    if(!await equal(request.headers.get('Authorization'),`Bearer ${env.INTEGRATION_TOKEN}`))return reply({error:'Integration authentication required'},401);
  }
  if(request.method!=='POST'||!integrationAPI&&!['/activate','/refresh','/deactivate','/admin/upsert','/admin/delete-licenses','/admin/licenses','/admin/release','/admin/usage','/admin/release-network','/admin/financials','/admin/expense-save','/admin/transactions','/admin/delete-transactions','/admin/pricing','/admin/pricing-save','/admin/register-list','/admin/register-get','/admin/register-import','/admin/manage-license','/usage'].includes(path))return reply({error:'Not found'},404);
  if(path.startsWith('/admin/')&&(!env.ADMIN_TOKEN||!await equal(request.headers.get('Authorization'),`Bearer ${env.ADMIN_TOKEN}`)))return reply({error:'Owner authentication required'},401);
  if(!env.SIGNING_KEY)return reply({error:'Service is not configured'},503);
  if(Number(request.headers.get('Content-Length'))>16384)return reply({error:'Request too large'},413);
  const raw=await request.text();if(enc.encode(raw).length>16384)return reply({error:'Request too large'},413);
  let data;try{data=JSON.parse(raw);if(!data||Array.isArray(data)||typeof data!=='object')throw Error();}catch{return reply({error:'JSON object required'},400);}
  delete data._appSandbox;
  const network=edgeNetwork(request);if(network)network.id=await hash('network-v1|'+env.SIGNING_KEY+'|'+network.ip);
  const bucket=await hash(request.headers.get('CF-Connecting-IP')||'unknown');
  const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
  return stub.fetch('https://registry'+path,{method:'POST',body:JSON.stringify({data,bucket,network}),headers:{'Content-Type':'application/json'}});
}};

export class LicenseRegistry {
  constructor(state,env){this.state=state;this.env=env;this.signer=null;}
  async alarm(){
    const now=Math.floor(Date.now()/1000);const rows=await this.state.storage.list({prefix:'limit:'});
    const expired=[...rows].filter(([,v])=>v.until<=now).map(([k])=>k);
    if(expired.length)await this.state.storage.delete(expired);
    const claims=await this.state.storage.list({prefix:'free-challenge:',limit:1000});const expiredClaims=[...claims].filter(([,v])=>v.expires<=now).map(([k])=>k);if(expiredClaims.length)await this.state.storage.delete(expiredClaims);
    const pending=await this.state.storage.list({prefix:'app-free-order:',limit:1000});const expiredOrders=[...pending].filter(([,v])=>v.expires+(v.state==='fulfilled'?86400:0)<=now).map(([k])=>k);if(expiredOrders.length)await this.state.storage.delete(expiredOrders);
    await pruneUsage(this.state.storage,now);await this.state.storage.setAlarm(Date.now()+600000);
  }
  async signed(payload){
    if(!this.signer){const der=this.env.SIGNING_KEY.replace(/-----[^-]+-----/g,'').replace(/\s/g,'');this.signer=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(der),c=>c.charCodeAt(0)),{name:'Ed25519'},false,['sign']);}
    const bytes=new Uint8Array(await crypto.subtle.sign('Ed25519',this.signer,enc.encode(canonical(payload))));
    return {payload,signature:btoa(String.fromCharCode(...bytes))};
  }
  async fetch(request){
    try{
      if(new URL(request.url).pathname==='/releases/latest'){
        const release=await this.state.storage.get('release:stable');return reply(release?{release:await this.signed(release)}:{available:false});
      }
      if(new URL(request.url).pathname==='/public/pricing')return reply(await readPricing(this.state.storage));
      const path=new URL(request.url).pathname;const {data,bucket,network,catalog,supplied}=await request.json();const now=Math.floor(Date.now()/1000);
      if(path.startsWith('/admin/team/')){
       const work=(this.authQueue||Promise.resolve()).then(()=>teamUsers(this.state.storage,this.env,path,data,now));this.authQueue=work.catch(()=>{});const result=await work;return reply(result,result.error?(result.limited?429:403):200);
      }
      const free=path.match(/^\/internal\/free-license\/(test|live)\/(start|verify|upgrade)$/);
      if(free){if(!await this.state.storage.getAlarm())await this.state.storage.setAlarm(Date.now()+600000);return reply(await freeLicense(this.state.storage,this.env,free[2],data,{sandbox:free[1]==='test',bucket,supplied,now}));}
      if(path.startsWith('/internal/app-free/')){if(!await this.state.storage.getAlarm())await this.state.storage.setAlarm(Date.now()+600000);return reply(await appFreeRoute(this.state.storage,this.env,path.slice('/internal/app-free/'.length),data,bucket,now));}
      if(path==='/internal/tax-preview')return await taxPreview(this.state.storage,this.env,catalog,data,bucket,now);
      if(path.startsWith('/commerce/app/'))return await appRoute(this.state.storage,this.env,path,data,now,bucket,{start,reconcile,stripeCall,sandboxPricing,hash,equal});
      if(path.startsWith('/admin/sandbox-')||path==='/internal/sandbox-webhook')return reply(await sandboxRoute(this.state.storage,this.env,path,data,now));
      if(path==='/admin/release'){
        if(data.product!=='piano-letter-recorder'||!/^\d+(?:\.\d+){1,3}$/.test(data.version)||typeof data.notes!=='string'||data.notes.length>6000||!data.artifacts||!Object.keys(data.artifacts).length)throw new TypeError('Invalid release');
        for(const [target,a] of Object.entries(data.artifacts)){
          if(!['windows-x64','mac-universal'].includes(target)||!/^https:\/\//.test(a.url)||!Number.isSafeInteger(a.bytes)||a.bytes<1000||a.bytes>2000000000||!/^[-A-Za-z0-9_.]+$/.test(a.filename)||!/^([a-f0-9]{64})$/.test(a.sha256))throw new TypeError('Invalid installer artifact');
        }
        const release={product:data.product,version:data.version,notes:data.notes,artifacts:data.artifacts,published_at:now};
        await this.state.storage.put('release:stable',release);return reply({published:true,release:await this.signed(release)});
      }
      if(!path.startsWith('/admin/')){
        const limited=await this.state.storage.transaction(async tx=>{
          const name='limit:'+bucket+(path==='/usage'?':usage':':license');const limit=await tx.get(name);
          if(limit&&limit.until>now&&limit.hits>=(path==='/usage'?3000:300))return true;
          await tx.put(name,{hits:limit&&limit.until>now?limit.hits+1:1,until:limit&&limit.until>now?limit.until:now+600});return false;
        });
        if(limited)return reply({error:'Too many requests. Try again later.'},429);
        if(!await this.state.storage.getAlarm())await this.state.storage.setAlarm(Date.now()+600000);
      }
      if(API_PATHS.includes(path))return reply(await integration(this.state.storage,path,data,now));
      if(path==='/admin/pricing')return reply(await readPricing(this.state.storage));
      if(path==='/admin/pricing-save')return reply(await savePricing(this.state.storage,data));
      if(['/admin/financials','/admin/expense-save'].includes(path))return reply(await financials(this.state.storage,path,data,now));
      if(path==='/admin/transactions')return reply(await listPurchases(this.state.storage,data,now));
      if(path==='/admin/delete-transactions')return reply(await deletePurchases(this.state.storage,data,now));
      if(path==='/admin/delete-licenses')return reply(await deleteLicenses(this.state.storage,data,now));
      if(path==='/admin/licenses'){
        const rows=await this.state.storage.list({prefix:'license:'});const seats=await this.state.storage.list({prefix:'seat:'});
        return reply({licenses:[...rows.values()].map(r=>({...r,installations:[...seats].filter(([k])=>k.startsWith('seat:'+r.key_hash+':')).map(([k,v])=>({installation:k.split(':')[2],version:v.version||'unknown',first_seen:v.first_seen||v.last_seen,last_seen:v.last_seen}))}))});
      }
      if(['/admin/register-list','/admin/register-get','/admin/register-import','/admin/manage-license'].includes(path))return reply(await ownerRegister(this.state.storage,path,data,now));
      if(path==='/admin/usage')return reply(await reportUsage(this.state.storage,data,now));
      if(path==='/admin/release-network'){
        if(!/^[a-f0-9]{64}$/.test(data.key_hash||'')||!/^[a-f0-9]{64}$/.test(data.network_id||''))throw new TypeError('Select a registered network');
        await this.state.storage.delete('network:'+data.key_hash+':'+data.network_id);return reply({released:true});
      }
      if(path==='/admin/upsert'){
        if(await this.state.storage.get('license-deleted:'+data.key_hash))throw new RegisterConflict('This license was deleted. Create a new key.');
        if(!/^[a-f0-9]{64}$/.test(data.key_hash)||!/^[-A-Za-z0-9_]{1,80}$/.test(data.license_id)||!['active','revoked','draft'].includes(data.status)||!Array.isArray(data.features)||data.features.some(f=>!FEATURES.includes(f))||!Number.isInteger(data.max_devices)||data.max_devices<1||data.max_devices>20||(data.expiry!==null&&(!Number.isFinite(data.expiry)||data.expiry<0)))throw new TypeError('Invalid license record');
        const previous=await this.state.storage.get('license:'+data.key_hash);
        if(data.public_demo!==undefined&&typeof data.public_demo!=='boolean')throw new TypeError('Invalid demo flag');
        const publicDemo=data.public_demo??previous?.public_demo??false;
        if(publicDemo&&data.expiry===null)throw new TypeError('A shared public demo requires an expiry date');
        const policy=limits(data,previous);
        const record={...policy,key_hash:data.key_hash,license_id:data.license_id,status:data.status,features:[...new Set(data.features)],max_devices:data.max_devices,expiry:data.expiry,public_demo:publicDemo};
        await this.state.storage.transaction(async tx=>{if(await tx.get('license-deleted:'+data.key_hash))throw new RegisterConflict('This license was deleted. Create a new key.');await seedUsage(tx,data.key_hash);await tx.put('license:'+data.key_hash,record);});return reply({saved:true,license:record});
      }
      const install=data.installation;if(!/^[a-f0-9]{32}$/.test(install))throw new TypeError('Invalid installation identifier');
      const key=String(data.license_key||'').trim().toUpperCase();
      const kh=path==='/activate'?await hash(key):data.key_hash;
      if(!/^[a-f0-9]{64}$/.test(kh||''))throw new Denied('License is not active or has expired.');
      await licenseRequest(this.state.storage,kh,path,now);
      const secret=path==='/activate'?random():null;
      const secretHash=await hash(secret||String(data.activation_secret||''));
      const result=await this.state.storage.transaction(async tx=>{
        const record=await tx.get('license:'+kh);
        // Seat release works even after expiry/revocation.
        const seatKey='seat:'+kh+':'+install;const seat=await tx.get(seatKey);
        if(path==='/deactivate'){
          if(!seat||!await equal(seat.secret_hash,secretHash))throw new Denied('Activation is not valid.');
          await contact(tx,kh,install,path,data,network,now);await tx.delete(seatKey);return {deactivated:true};
        }
        if(path==='/usage'){
          if(!seat||!await equal(seat.secret_hash,secretHash))throw new Denied('Activation is not valid.');
          if(data.event!=='opt_out'&&(!record||record.status!=='active'||record.expiry!==null&&record.expiry<=now))throw new Denied('License is not active.');
          return {usage:await usageEvent(tx,kh,install,data,network,now)};
        }
        if(!record||record.status!=='active'||record.expiry!==null&&record.expiry<=now)throw new Denied('License is not active or has expired.');
        const totals=await seedUsage(tx,kh);
        if(path==='/activate'&&record.max_activations>0&&!await tx.get('usage:'+kh+':'+install)&&totals.installations>=record.max_activations)throw new Denied('The lifetime activation/restoration allowance is used. Ask the license owner to increase it.');
        await enforceNetwork(tx,record,kh,network,data,now,Denied);
        await contact(tx,kh,install,path,data,network,now);
        if(path==='/activate'){
          if(!record.public_demo&&record.limit_mode!=='public_ips'){
            const seats=await tx.list({prefix:'seat:'+kh+':'});
            if(!seat&&seats.size>=record.max_devices)throw new Denied('This license has reached its device limit. Deactivate another computer first.');
          }
          await tx.put(seatKey,{secret_hash:secretHash,first_seen:seat?.first_seen||now,last_seen:now,version:/^\d+(?:\.\d+){1,3}$/.test(data.app_version||'')?data.app_version:'unknown'});
        }else{
          if(!seat||!await equal(seat.secret_hash,secretHash))throw new Denied('Activation is not valid. Activate the license again.');
          await tx.put(seatKey,{...seat,last_seen:now,version:/^\d+(?:\.\d+){1,3}$/.test(data.app_version||'')?data.app_version:seat.version||'unknown'});
        }
        return {payload:{product:data._appSandbox?'piano-letter-recorder-sandbox':'piano-letter-recorder',license_id:record.license_id,installation:install,features:record.features,issued_at:now,valid_until:Math.min(now+604800,record.expiry??now+604800)}};
      });
      if(result.usage)return reply(result.usage);
      if(result.deactivated)return reply(result);
      const response={token:await this.signed(result.payload),key_hash:kh};if(secret)response.activation_secret=secret;
      return reply(response);
    }catch(e){
      if(e instanceof RegisterConflict||e instanceof PurchaseConflict)return reply({error:e.message,conflict:true},409);
      if(e instanceof Denied)return reply({error:e.message,denied:true},403);
      if(e instanceof TypeError)return reply({error:e.message},400);
      return reply({error:'License service temporarily unavailable. Try again later.'},503);
    }
  }
}

