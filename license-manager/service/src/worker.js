import {vstPage} from './vst-page.js';
import {syncApplePrices,APPLE_PRICES_KEY} from './apple-pricing.js';
import {vstProducts} from './vst-products.js';
import {VST_PRODUCTS} from './vst-products.js';
import {publishVstRelease} from './vst-releases.js';
import {checkStore,publicStore,storeStatus,readPublicStore,STORE_KEY} from './appstore-watch.js';
import {supportChatHttp, HelpChat} from './support-chat.js';
export {HelpChat};
import {screenSharePage} from './support-screen-page.js';
import {supportReports} from './support-reports.js';
import {supportPage} from './support-page.js';
import {checkApple,publicBeta,privateStatus,readPublicBeta,STATE_KEY} from './testflight-watch.js';
import {appFreeHttp,appFreeRoute} from './app-free-purchase.js';
import {appHttp,appRoute} from './app-purchase.js';
import {financials} from './financials.js';
import {teamUsers} from './team-users.js';
import {deleteLicenses} from './license-cleanup.js';
import {freeLicense} from './free-license.js';
import {taxPreview} from './tax-preview.js';
import {sandboxRoute,verifyStripeEvent,start,reconcile,stripeCall,sandboxPricing} from './stripe-sandbox.js';
import {readPricing,savePricing,readVstPricing,saveVstPricing} from './pricing.js';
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

export default {
 async scheduled(event,env){
  const support=env.LICENSES.get(env.LICENSES.idFromName('support-v1'));
  await support.fetch('https://registry/internal/support/cleanup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{}})});
  const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
  const r=await stub.fetch('https://registry/internal/testflight/check',{method:'POST'});
  if(!r.ok)throw new Error('Scheduled TestFlight check failed');
  const store=await stub.fetch('https://registry/internal/appstore/check',{method:'POST'});
  if(!store.ok)throw new Error('Scheduled App Store check failed');
 },
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  const help=await supportChatHttp(request,env);if(help)return help;
  if(['/admin/appstore-status','/admin/appstore-check'].includes(path)){
   if(request.method!=='POST')return reply({error:'POST required'},405);
   if(!env.ADMIN_TOKEN||!await equal(request.headers.get('Authorization'),'Bearer '+env.ADMIN_TOKEN))return reply({error:'Owner authentication required'},401);
   const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
   return stub.fetch('https://registry/internal/appstore/'+(path.endsWith('-check')?'check':'status'),{method:'POST'});
  }
  if(['/admin/testflight-status','/admin/testflight-check'].includes(path)){
   if(request.method!=='POST')return reply({error:'POST required'},405);
   if(!env.ADMIN_TOKEN||!await equal(request.headers.get('Authorization'),'Bearer '+env.ADMIN_TOKEN))return reply({error:'Owner authentication required'},401);
   const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
   return stub.fetch('https://registry/internal/testflight/'+(path.endsWith('-check')?'check':'status'),{method:'POST'});
  }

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

  if((path==='/support/screen'||path==='/support/screen/')&&request.method==='GET')return screenSharePage();
  if(['/support/screen-request','/support/screen-cancel','/api/v1/support-screen-info','/api/v1/support-screen-accept','/api/v1/support-screen-decline'].includes(path)){
    if(request.method!=='POST')return reply({error:'POST required'},405);
    const owner=path.startsWith('/support/');
    if(owner&&(!env.SUPPORT_VIEW_TOKEN||!await equal(request.headers.get('Authorization'),'Bearer '+env.SUPPORT_VIEW_TOKEN)))return reply({error:'Support owner sign-in required'},401);
    if(Number(request.headers.get('Content-Length'))>6000)return reply({error:'Request too large'},413);
    try{const raw=await request.text();if(enc.encode(raw).length>6000)return reply({error:'Request too large'},413);const data=JSON.parse(raw);const stub=env.LICENSES.get(env.LICENSES.idFromName('support-v1'));
      const action=path.split('/').pop().replace('support-','');return await stub.fetch('https://registry/internal/support/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})});
    }catch{return reply({error:'Check the report, invitation and Zoom meeting link.'},400);}
  }
  // The public support URL leads to the existing authenticated owner workspace.
  // Only the private admin Worker can retrieve the support UI with its existing secret.
  if(path==='/support'||path==='/support/'){
    if(!['GET','HEAD'].includes(request.method))return reply({error:'GET required'},405);
    return new Response(null,{status:302,headers:{Location:'https://pn-license-manager.piano-lessons-84b215718d.workers.dev/support/','Cache-Control':'no-store, private'}});
  }
  if(path==='/admin/support-page'){
    if(request.method!=='GET')return reply({error:'GET required'},405);
    if(!env.ADMIN_TOKEN||!await equal(request.headers.get('Authorization'),'Bearer '+env.ADMIN_TOKEN))return reply({error:'Owner authentication required'},401);
    return supportPage();
  }
  if(['/api/v1/support-report','/support/reports','/support/report-image','/support/reply'].includes(path)){
    if(request.method!=='POST')return reply({error:'POST required'},405);
    const owner=path!=='/api/v1/support-report';
    if(owner&&(!env.SUPPORT_VIEW_TOKEN||!await equal(request.headers.get('Authorization'),'Bearer '+env.SUPPORT_VIEW_TOKEN)))return reply({error:'Support owner sign-in required'},401);
    if(Number(request.headers.get('Content-Length'))>1500000)return reply({error:'Report too large'},413);
    try{const raw=await request.text();if(enc.encode(raw).length>1500000)return reply({error:'Report too large'},413);const data=JSON.parse(raw),bucket=await hash(request.headers.get('CF-Connecting-IP')||'unknown');
      const stub=env.LICENSES.get(env.LICENSES.idFromName('support-v1'));
      return await stub.fetch('https://registry/internal/support/'+(owner?(path.endsWith('/reply')?'reply':path.endsWith('report-image')?'image':'list'):'submit'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,bucket})});
    }catch{return reply({error:'Report could not be submitted. Check its fields and screenshot, or try again.'},400);}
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
  if(['/download/help','/download/chord-guide','/download/video'].includes(path)&&['GET','HEAD'].includes(request.method)){
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1')),data=await(await stub.fetch('https://registry/releases/latest')).json(),release=data.release?.payload,v=release?.version;
    if(!v||!/^\d+(?:\.\d+){1,3}$/.test(v))return reply({error:'Guide temporarily unavailable'},503);
    const kind=path.split('/').pop(),published=release?.documentation?.[kind]?.url;
    if(published)return new Response(null,{status:302,headers:{Location:published,'Cache-Control':'no-store'}});
    if(kind==='video')return new Response(null,{status:302,headers:{Location:'/downloads/releases/8.36/Piano-Letter-Recorder-8.36-Performance-and-Latency.mp4','Cache-Control':'no-store'}});
    const suffix=path==='/download/help'?'Feature-and-Help':'Chord-Pads';
    return new Response(null,{status:302,headers:{Location:'/downloads/releases/'+v+'/Piano-Letter-Recorder-'+v+'-'+suffix+'-Guide.pdf','Cache-Control':'no-store'}});
  }
  if(path==='/download/android')return new Response(null,{status:302,headers:{Location:'/downloads/releases/0.1.1/Piano-Letter-Recorder-Mobile-0.1.1-Preview.apk','Cache-Control':'no-store'}});
  if(path==='/download/ios'){
    const testflightUrl=(await readPublicBeta(env))?.url;
    if(testflightUrl&&/^https:\/\/testflight.apple.com\/join\/[A-Za-z0-9]+$/.test(testflightUrl))return new Response(null,{status:302,headers:{Location:testflightUrl,'Cache-Control':'no-store'}});
    return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>iPhone and iPad testing</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><main style="font:18px/1.7 system-ui;max-width:650px;margin:10vh auto;padding:24px"><h1>iPhone and iPad testing</h1><p>The app is available to invited testers in TestFlight. A shared public invitation is being prepared for Apple beta review.</p><p>Existing testers: open TestFlight and tap Update. New testers: contact <a href="mailto:soumalyachowdhury@gmail.com">soumalyachowdhury@gmail.com</a> for an invitation. Personal invitations cannot be reused as public download links.</p><p><a href="/">Back to downloads</a></p></main><script>(()=>{if(window.parent===window)return;const origin=\'https://sound.melodiverse.cc\';function send(action,url){window.parent.postMessage({type:\'melodiverse-navigation\',action,url},origin)}document.addEventListener(\'click\',e=>{const a=e.target.closest(\'a[href]\');if(!a||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const u=new URL(a.href);if((u.origin===location.origin&&[\'/\',\'/privacy\',\'/download/ios\',\'/mobile/\'].includes(u.pathname))||(u.origin===origin&&[\'/\',\'/products/\',\'/products/demo/\',\'/products/purchase/\'].includes(u.pathname))){e.preventDefault();send(\'open\',u.href)}});document.addEventListener(\'keydown\',e=>{if(e.key===\'Escape\'){e.preventDefault();send(\'close\')}})})();</script>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"frame-ancestors https://sound.melodiverse.cc; script-src 'sha256-9TPBunz7LhWBBuxOMCBXrcFQebmVLpZRoKkKoSEiwmA='"}});
  }
  if(path==='/privacy'&&request.method==='GET')return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>License and usage privacy</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><main style="font:17px/1.65 system-ui;max-width:800px;margin:40px auto;padding:20px"><h1>License and usage privacy</h1><h2>iPhone and iPad App Store edition 1.0</h2><p>Music projects, MIDI notes, imported rhythm files and microphone recordings are stored on your device. The App Store edition does not send these files, an installation identifier or optional usage reports to the developer. Microphone access is requested only for features you choose, and recording starts only when you start it. You can remove recordings and projects in the app or remove all local app data by deleting the app.</p><p>Apple processes and verifies in-app purchases through StoreKit. The app checks Apple-verified purchase entitlements on your device; it does not send your Apple Account, receipt or purchase history to the developer license server. Apple handles billing under its privacy policy. Exporting or sharing a file sends it only to the destination you select. Opening the external support website is separate from recording: information or screenshots you voluntarily submit there are sent to the private support inbox so we can reply. Contact the email below for deletion requests concerning a support report.</p><h2>Desktop and other editions using developer licenses</h2><p>License checks send the license identifier, a random installation ID, app version, platform and UTC check time. Your public connection IP is processed for network-based license limits. Updated apps disclose this before activation. An installation ID counts an app installation, not a physical device; public IPs count networks, not people or devices. MAC addresses are not collected or inferred.</p><p>Optional Share usage reporting is off by default. If enabled, the publisher receives session starts, foreground/active minutes, successful in-app update downloads, and approximate IP-based city/region/country. City may be wrong or reflect a VPN or mobile carrier. No GPS, postal address, personal-name lookup, microphone audio, notes, song titles or recordings are sent.</p><p>Recent IP/location details are visible for up to 30 days and removed by periodic cleanup. Daily usage is retained for 90 days. Registered network identifiers used for license enforcement remain until the owner releases them. Aggregate license/check counts and previously shared usage totals remain for license administration. You can turn off optional usage sharing in License; it stops future reports and removes optional detailed history for that installation. Required licensing checks still operate. Aggregate request counters include validly formed activation, refresh and deactivation requests claiming a known license, including retries or denied requests; these are not app-use counts. Malformed and rate-limited requests are excluded. Last successful license checks and optional usage reports have separate timestamps.</p><p>Initial public website downloads cannot be attributed to a license before activation. Offline use is not inferred. Restoring or clearing app data may create a new installation ID; ordinary updates keep the saved ID.</p><p>For purchases or demos, the publisher may record a supplied contact name/email and payment provider, transaction ID, amount/currency and payment time in the private license register. These support license delivery, support and purchase reconciliation; they are separate from optional app usage/location reporting. Payment details are provided by the publisher or its verified website backend, not inferred from an IP address. The license service does not collect card numbers or send purchase email automatically. Demo contact and payment fields are optional.</p><p>Only the authenticated license owner can access reports. Customer names appear only if the owner records them in their private register or the customer provides them.</p><p>Contact <a href="mailto:soumalyachowdhury@gmail.com">soumalyachowdhury@gmail.com</a> for license or privacy requests.</p><p><a href="/">Downloads</a></p></main><script>(()=>{if(window.parent===window)return;const origin=\'https://sound.melodiverse.cc\';function send(action,url){window.parent.postMessage({type:\'melodiverse-navigation\',action,url},origin)}document.addEventListener(\'click\',e=>{const a=e.target.closest(\'a[href]\');if(!a||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const u=new URL(a.href);if((u.origin===location.origin&&[\'/\',\'/privacy\',\'/download/ios\',\'/mobile/\'].includes(u.pathname))||(u.origin===origin&&[\'/\',\'/products/\',\'/products/demo/\',\'/products/purchase/\'].includes(u.pathname))){e.preventDefault();send(\'open\',u.href)}});document.addEventListener(\'keydown\',e=>{if(e.key===\'Escape\'){e.preventDefault();send(\'close\')}})})();</script>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"frame-ancestors https://sound.melodiverse.cc; script-src 'sha256-9TPBunz7LhWBBuxOMCBXrcFQebmVLpZRoKkKoSEiwmA='"}});
  if(path==='/'&&request.method==='GET'){
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));const data=await (await stub.fetch('https://registry/releases/latest')).json();
    const testflightUrl=(await readPublicBeta(env))?.url;
     const appStore=await readPublicStore(env);
     const mobileEditionDetails=appStore?'<p>The iPhone/iPad edition includes the touch keyboard, chord pads, local MIDI, rhythm and voice tracks, and worksheet exports. Recording and export require Basic Studio; Local MIDI Comparison is an optional add-on. Purchases, restore and subscription management use Apple. Prices are shown in the app in your local currency. Desktop internet lessons, transcription, MP4 export and full vocal effects are not included.</p>':'<p>The iPhone/iPad preview has fewer features than the desktop studio. It does not yet include desktop partner exchange, word/audio-to-note transcription, MP4 export or full vocal effects. Optional purchases in this preview use a no-charge sandbox.</p>';
    const release=data.release?.payload;const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const demoKey=/^PN-[A-F0-9]{32}$/.test(env.PUBLIC_DEMO_KEY||'')?env.PUBLIC_DEMO_KEY:'Ask the owner for a demo key';
    const demo=`<div class="card" style="border-color:#f0bc82"><h2>Download and try the demo</h2><p><strong>Free demo key - all five features enabled</strong></p><p>Copy this key:</p><code style="display:block;padding:18px;background:#0b0b12;color:#f0bc82;font-size:20px;word-break:break-all;user-select:all">${demoKey}</code><ol><li>Download the full <strong>Windows</strong> or <strong>Mac</strong> installer above.</li><li>Install and open Piano Letter Recorder.</li><li>Click <strong>License</strong> at the top, or <strong>Help â†’ License and enabled features</strong>.</li><li>Paste the key and click <strong>Activate / upgrade license</strong>.</li></ol><p>Includes instruments, rhythm, voice and exports; lyrics; chord and note transcription; partner lessons and comparison.</p><p><strong>Three-month demo offer. Fixed expiry: March 9, 2027 at 00:00 UTC.</strong> This shared key can be used by multiple demo users. It does not restart a fresh three-month period on each installation.</p></div>`;
    const tutorial = `<section class="card" id="guides"><div class="eyebrow">GET STARTED</div><h2>Your studio, step by step.</h2>
      <p>Watch the current one-minute walkthrough, or keep the illustrated guides beside you while you play.</p>
      <video controls playsinline preload="metadata" src="/download/video" aria-label="Current Piano Letter Recorder studio walkthrough"></video>
      <div class="actions"><a class="button secondary" href="/download/help">Illustrated help Â· PDF</a><a class="button secondary" href="/download/chord-guide">Chord-pad guide Â· PDF</a><a class="button secondary" href="/download/video">Download video</a></div>
      <p>For standard notation, choose <strong>Sheet or Export â†’ Staff notation</strong>, select My MIDI or Partner MIDI, prepare the preview and export PDF or MusicXML.</p>
      <p>Create content with the app and post it on your timeline. Send the post link to <a href="mailto:soumalyachowdhury@gmail.com">soumalyachowdhury@gmail.com</a> for review. Rewards apply to accepted content.</p></section>`;
    const buttons=release?Object.entries(release.artifacts).map(([target,a])=>`<a class="button" href="/download/${target==='windows-x64'?'windows':'mac'}">Download ${target==='windows-x64'?'Windows installer':'Mac installer'}</a>`).join(' '):'<p>The first release is being prepared.</p>';
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Piano Letter Recorder downloads</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><meta name="theme-color" content="#0b0b12"><style>
:root{color-scheme:dark;--bg:#0b0b12;--panel:#14141f;--ink:#f7f4ef;--muted:#bcb9c6;--line:#ffffff20;--gold:#f0bc82;--lav:#b7a1fb;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font-size:17px;line-height:1.65}a{color:var(--gold)}a:focus-visible,video:focus-visible{outline:3px solid var(--gold);outline-offset:4px}.wrap{max-width:1220px;padding:0 5.2%;margin:auto}.header{border-bottom:1px solid var(--line);background:#0b0b12ed}.header-inner{min-height:82px;display:flex;align-items:center;justify-content:space-between;gap:24px}.brand{display:flex;align-items:center;gap:11px;font-size:1.42rem;font-weight:740;letter-spacing:-.045em;color:var(--ink);text-decoration:none}.mark{height:36px;width:36px;border:1px solid #e0ad7b;border-radius:50%;display:flex;justify-content:center;align-items:center;gap:3px;box-shadow:0 0 24px #eab87a22}.mark i{width:3px;border-radius:2px;background:linear-gradient(#ffe1bf,#b185f9);height:14px;transform:skew(-12deg)}.mark i:nth-child(2){height:23px}.mark i:nth-child(3){height:29px}.mark i:nth-child(4){height:17px}.brand em{font-style:normal;color:var(--gold)}nav{display:flex;gap:26px}nav a{color:var(--muted);font-size:.94rem;text-decoration:none}nav a:hover{color:var(--ink)}main{padding-top:65px;padding-bottom:65px;background:radial-gradient(ellipse at 90% 0%,#53387845,transparent 38%)}h1,h2,h3{line-height:1.12;letter-spacing:-.035em}h1{font-size:clamp(3rem,7vw,5.8rem);max-width:950px;font-weight:650;margin:20px 0}h2{font-size:clamp(1.7rem,3vw,2.5rem);font-weight:620;margin:0 0 18px}p{color:var(--muted)}strong{color:var(--ink)}.tag,.eyebrow{color:var(--gold);font-size:.82rem;letter-spacing:.16em;text-transform:uppercase;font-weight:750}.eyebrow{margin-bottom:18px}.release-tag{display:inline-block;color:var(--lav);border:1px solid #b7a1fb55;background:#b7a1fb12;padding:6px 12px;border-radius:5px;font-size:.85rem;margin-bottom:20px}.intro{max-width:770px;font-size:1.16rem}.button{display:inline-flex;align-items:center;justify-content:center;min-height:51px;background:linear-gradient(120deg,#f8d1a4,#dfa165);color:#171017;padding:12px 23px;border:1px solid transparent;border-radius:7px;margin:8px 10px 8px 0;font-weight:720;font-size:.94rem;text-decoration:none}.button:hover{filter:brightness(1.1)}.button.secondary{background:#ffffff08;color:var(--ink);border-color:#ffffff42}.actions{display:flex;flex-wrap:wrap;gap:4px}.card{border:1px solid var(--line);background:linear-gradient(145deg,#1a1927,#11111b);border-radius:12px;padding:clamp(22px,4vw,38px);margin-top:30px;box-shadow:0 10px 30px #0003}pre{white-space:pre-wrap;font:inherit;color:var(--muted)}small{color:var(--muted)}video{width:100%;aspect-ratio:16/9;display:block;background:#08080e;border:1px solid var(--line);border-radius:9px;margin:25px 0 18px}code{font-size:clamp(.9rem,2vw,1.15rem)!important;overflow-wrap:anywhere}li{color:var(--muted);margin:8px 0}.footer{border-top:1px solid var(--line);padding:30px 0;font-size:.88rem;color:var(--muted)}.footer-inner{display:flex;justify-content:space-between;gap:20px}.mobile-preview{border-color:#b7a1fb55}.mobile-preview .release-tag{margin:0}.fine{font-size:.92rem;max-width:800px}@media(max-width:620px){.wrap{padding-left:20px;padding-right:20px}.header-inner{align-items:flex-start;flex-direction:column;padding-top:18px;padding-bottom:16px;gap:16px}nav{gap:20px;font-size:.88rem}main{padding-top:40px}.button{width:100%;margin-right:0}.actions{display:block}.card{padding:22px}h1{font-size:3.1rem}.footer-inner{flex-direction:column}code{padding:13px!important}}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style><body><header class="header"><div class="wrap header-inner"><a class="brand" href="https://sound.melodiverse.cc/" aria-label="Melodiverse home"><span class="mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span>melodi<em>verse</em></span></a><nav aria-label="Main navigation"><a href="https://sound.melodiverse.cc/">Home</a><a href="https://sound.melodiverse.cc/products/">Products</a><a href="#guides">Guides</a><a href="/vst">VSTs</a></nav></div></header><main><div class="wrap"><div class="tag">MELODIVERSE Â· DESKTOP MUSIC STUDIO</div><h1>Piano Letter Recorder</h1><p class="intro">Record MIDI, work with rhythm and vocals, create readable music sheets, and practise with a partner.</p><div class="release-tag">Current desktop release Â· ${escape(release?.version||'Preparing')}</div><div class="actions">${buttons}</div><p>Bookmark this page: its address and download buttons stay the same when updates are published.</p><p>Full installers for new users and existing installations. Ask the app owner for a license key; enter it in <strong>License â†’ Activate / upgrade license</strong> after installation.</p>${demo}${tutorial}<section class="card mobile-preview" id="mobile-preview"><span class="release-tag">iPhone &amp; iPad Â· mobile preview</span><h2 style="margin-top:20px">Test on your phone or tablet.</h2>${appStore?'<p>The iPhone/iPad edition is available on the App Store.</p><a class="button" href="/download/app-store">Download on the App Store</a>':''}${testflightUrl&&/^https:\/\/testflight.apple.com\/join\/[A-Za-z0-9]+$/.test(testflightUrl)?'<p>The iPhone/iPad mobile preview is available through Apple TestFlight. Install TestFlight, then join the public beta.</p><a class="button" href="/download/ios">Join iPhone / iPad public beta</a>':'<p>Version 0.1.6 (build 13) has been submitted to Apple for external TestFlight review. Public testing is waiting for Apple approval; the invitation will appear here when it is approved.</p>'}${mobileEditionDetails}</section><div class="card"><h2>Whatâ€™s new</h2><pre>${escape((release?.notes||'Release preparation is in progress.'))}</pre></div><div class="card"><h2>Installing and updating</h2><p>Windows: open the downloaded Setup file. Mac: unzip the download and run Install Piano Recorder.command. The Mac installer includes Intel and Apple Silicon runtimes.</p><p>Save your project and close the app before an update. Check for updates from Help â†’ Product updates / installation history and download updates directly.</p><small>Mac build is unsigned and not notarized; macOS may require explicit approval. It has not been tested on physical Mac hardware here. Audio transcription is approximate and is best with a clear solo voice or instrument.</small></div><p><small>License checks use an installation ID, version and connection metadata for license limits. Optional usage sharing is controlled in the app. <a href="/privacy">License and usage privacy</a>. Recordings are not uploaded to this license or update service. No Cloudflare account is needed by app users.</small></p></div></main><footer class="footer"><div class="wrap footer-inner"><span>melodiverse Â· Music, instruments &amp; technology</span><a href="/support" target="_blank" rel="noopener">Get support / FAQ</a><a href="https://sound.melodiverse.cc/products/">Explore products</a></div></footer><script>(()=>{if(window.parent===window)return;const origin='https://sound.melodiverse.cc';function send(action,url){window.parent.postMessage({type:'melodiverse-navigation',action,url},origin)}document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(!a||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;const u=new URL(a.href);if((u.origin===location.origin&&['/','/privacy','/download/ios','/download/app-store','/mobile/'].includes(u.pathname))||(u.origin===origin&&['/','/products/','/products/demo/','/products/purchase/'].includes(u.pathname))){e.preventDefault();send('open',u.href)}});document.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();send('close')}})})();</script></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; img-src 'self'; base-uri 'none'; script-src 'sha256-9TPBunz7LhWBBuxOMCBXrcFQebmVLpZRoKkKoSEiwmA='; frame-ancestors https://sound.melodiverse.cc",'X-Content-Type-Options':'nosniff'}});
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
  if(['/api/v1/pricing','/api/v1/vst-pricing'].includes(path)&&request.method==='GET'){
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
    const response=await stub.fetch('https://registry/public/'+(path.endsWith('vst-pricing')?'vst-pricing':'pricing'));
    const headers=new Headers(response.headers);headers.set('Access-Control-Allow-Origin','https://sound.melodiverse.cc');headers.set('Vary','Origin');
    return new Response(response.body,{status:response.status,headers});
  }
  if(path==='/health'&&request.method==='GET')return reply({service:'piano-license-service',status:'up',version:1});
  if(path==='/vst'&&request.method==='GET')return vstPage(env);
  if(path.startsWith('/downloads/')&&['GET','HEAD'].includes(request.method)){
    const key=decodeURIComponent(path.slice('/downloads/'.length));
    if(!/^releases\/(?:vst\/)?[0-9]+(?:\.[0-9]+){1,3}\/[A-Za-z0-9_.-]+$/.test(key)||!env.RELEASE_FILES)return reply({error:'File unavailable'},404);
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
  const vstFeed=path.match(/^\/releases\/vst\/([a-z0-9-]+)\/latest$/);
  const vstDownload=path.match(/^\/download\/vst\/([a-z0-9-]+)\/(windows-x64|macos-arm64|macos-x64)$/);
  if((vstFeed||vstDownload)&&['GET','HEAD'].includes(request.method)){
    const product=(vstFeed||vstDownload)[1];if(!Object.hasOwn(VST_PRODUCTS,product))return reply({error:'Unknown VST product'},404);
    const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
    const response=await stub.fetch('https://registry/releases/vst/'+product+'/latest');
    if(vstFeed)return response;
    const data=await response.json(),artifact=data.release?.payload?.artifacts?.[vstDownload[2]];
    return artifact?new Response(null,{status:302,headers:{Location:artifact.url,'Cache-Control':'no-store'}}):reply({available:false,message:'This VST installer is not published yet'},404);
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
  if(request.method!=='POST'||!integrationAPI&&!['/activate','/refresh','/deactivate','/admin/upsert','/admin/delete-licenses','/admin/licenses','/admin/release','/admin/vst-release','/admin/usage','/admin/release-network','/admin/financials','/admin/expense-save','/admin/transactions','/admin/delete-transactions','/admin/pricing','/admin/pricing-save','/admin/vst-pricing','/admin/vst-pricing-save','/admin/apple-pricing','/admin/apple-pricing-sync','/admin/register-list','/admin/register-get','/admin/register-import','/admin/manage-license','/usage'].includes(path))return reply({error:'Not found'},404);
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
      const flightPath=new URL(request.url).pathname;
      if(flightPath==='/internal/appstore/public')return reply({publication:publicStore(await this.state.storage.get(STORE_KEY))});
      if(flightPath==='/internal/appstore/status')return reply(storeStatus(await this.state.storage.get(STORE_KEY)));
      if(flightPath==='/internal/appstore/check'){
       if(!this.storeJob)this.storeJob=checkStore(this.state.storage,this.env);
       try{return reply(await this.storeJob);}finally{this.storeJob=null;}
      }
      if(flightPath==='/internal/testflight/public')return reply({publication:publicBeta(await this.state.storage.get(STATE_KEY))});
      if(flightPath==='/internal/testflight/status')return reply(privateStatus(await this.state.storage.get(STATE_KEY)));
      if(flightPath==='/internal/testflight/check'){
       if(!this.flightJob)this.flightJob=checkApple(this.state.storage,this.env);
       try{return reply(await this.flightJob);}finally{this.flightJob=null;}
      }
      const vstFeed=new URL(request.url).pathname.match(/^\/releases\/vst\/([a-z0-9-]+)\/latest$/);
      if(vstFeed){
        if(!Object.hasOwn(VST_PRODUCTS,vstFeed[1]))return reply({error:'Unknown VST product'},404);
        const release=await this.state.storage.get('vst-release:stable:'+vstFeed[1]);return reply(release?{release:await this.signed(release)}:{available:false,product:vstFeed[1]});
      }
      if(new URL(request.url).pathname==='/releases/latest'){
        const release=await this.state.storage.get('release:stable');return reply(release?{release:await this.signed(release)}:{available:false});
      }
      if(new URL(request.url).pathname==='/public/vst-pricing')return reply(await readVstPricing(this.state.storage));
      if(new URL(request.url).pathname==='/public/pricing')return reply(await readPricing(this.state.storage));
      const path=new URL(request.url).pathname;const {data,bucket,network,catalog,supplied}=await request.json();const now=Math.floor(Date.now()/1000);
      if(path==='/admin/vst-release')return reply(await publishVstRelease(this.state.storage,data,now));
      if(path.startsWith('/internal/support/')){
       const work=(this.supportQueue||Promise.resolve()).then(()=>supportReports(this.state.storage,this.env,path,data,bucket,now));this.supportQueue=work.catch(()=>{});return await work;
      }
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
        const [releaseMajor,releaseMinor]=data.version.split('.').map(Number);
        if((releaseMajor>8||releaseMajor===8&&releaseMinor>=38)&&!data.documentation)throw new TypeError('Release requires matching help and video');
        if(data.documentation){
          for(const kind of ['help','chord-guide','video']){
            const d=data.documentation[kind],suffix=kind==='video'?'-Studio-Walkthrough.mp4':kind==='help'?'-Feature-and-Help-Guide.pdf':'-Chord-Pads-Guide.pdf';
            if(!d||d.filename!=='Piano-Letter-Recorder-'+data.version+suffix||!/^https:\/\//.test(d.url)||!d.url.endsWith('/releases/'+data.version+'/'+d.filename)||!Number.isSafeInteger(d.bytes)||d.bytes<1000||!/^([a-f0-9]{64})$/.test(d.sha256))throw new TypeError('Invalid version-matched documentation');
          }
        }
        const release={product:data.product,version:data.version,notes:data.notes,artifacts:data.artifacts,...(data.documentation?{documentation:data.documentation}:{}),published_at:now};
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
      if(path==='/admin/vst-pricing')return reply(await readVstPricing(this.state.storage));
      if(path==='/admin/vst-pricing-save')return reply(await saveVstPricing(this.state.storage,data));
      if(path==='/admin/pricing')return reply(await readPricing(this.state.storage));
      if(path==='/admin/pricing-save'){
       if(this.applePricingJob)return reply({error:'Apple price publication is running. Wait before editing the catalog.'},409);
       return reply(await savePricing(this.state.storage,data));
      }
      if(path==='/admin/apple-pricing')return reply(await this.state.storage.get(APPLE_PRICES_KEY)||{rows:[],complete:false});
      if(path==='/admin/apple-pricing-sync'){
       if(this.applePricingJob)return reply({error:'Apple price publication is already running.'},409);
       this.applePricingJob=syncApplePrices(this.state.storage,this.env,data);
       try{return reply(await this.applePricingJob);}finally{this.applePricingJob=null;}
      }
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
        const record={...policy,key_hash:data.key_hash,license_id:data.license_id,status:data.status,features:[...new Set(data.features)],vst_products:vstProducts(data.vst_products??previous?.vst_products??[]),max_devices:data.max_devices,expiry:data.expiry,public_demo:publicDemo};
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
        return {payload:{product:data._appSandbox?'piano-letter-recorder-sandbox':'piano-letter-recorder',license_id:record.license_id,installation:install,features:record.features,vst_products:vstProducts(record.vst_products??[]),issued_at:now,valid_until:Math.min(now+604800,record.expiry??now+604800)}};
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





