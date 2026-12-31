import {ownerIdentity} from './auth.js';
import {ADMIN_RELEASE} from './release.generated.js';
import {teamIdentity,teamPublic,serviceCall} from './team-gateway.js';
const reply=(v,status=200)=>Response.json(v,{status});
const headers={
 'Cache-Control':'no-store, private','X-Admin-Release':ADMIN_RELEASE,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
};
function secure(response){const h=new Headers(response.headers);for(const [k,v]of Object.entries(headers))h.set(k,v);return new Response(response.body,{status:response.status,headers:h});}

const PORTAL_HOST='sound.melodiverse.cc', PORTAL_PREFIX='/my-melodiverse/tools';
const PORTAL_AUD='4a80db36d3f39f3832bc3ebc44b1bb818c59e9a5b0ad2277ce06e6926d23a817';
export function portalRequest(url){
 return url.hostname===PORTAL_HOST&&url.pathname.startsWith(PORTAL_PREFIX+'/')?{path:url.pathname.slice(PORTAL_PREFIX.length),prefix:PORTAL_PREFIX,aud:PORTAL_AUD}:null;
}

const portalChrome="<div class=\"mv-site-nav\"><a class=\"mv-brand\" href=\"https://sound.melodiverse.cc/\" target=\"_top\" aria-label=\"Melodiverse home\"><span class=\"mv-mark\" aria-hidden=\"true\"><i></i><i></i><i></i><i></i></span><span>melodi<em>verse</em></span></a><nav aria-label=\"Main navigation\"><a href=\"https://sound.melodiverse.cc/\" target=\"_top\">Home</a><a href=\"https://sound.melodiverse.cc/products/\" target=\"_top\">Products</a><a href=\"https://sound.melodiverse.cc/my-melodiverse/\" target=\"_top\" aria-current=\"page\"><span class=\"mv-lock\" aria-hidden=\"true\"></span>My Melodiverse</a></nav></div>";
const portalFooter="<footer class=\"mv-site-footer\"><span>© 2026 Melodiverse · Learn. Play. Create.</span><nav aria-label=\"Footer navigation\"><a href=\"https://sound.melodiverse.cc/\" target=\"_top\">Home</a><a href=\"https://sound.melodiverse.cc/products/\" target=\"_top\">Products</a><a href=\"https://sound.melodiverse.cc/my-melodiverse/\" target=\"_top\">My Melodiverse</a><a href=\"mailto:info@melodiverse.cc\">info@melodiverse.cc</a></nav></footer>";
const portalChromeCSS="\n/* Shared Melodiverse public-site chrome, including direct and embedded private routes. */\n.mv-site-nav{position:sticky;top:0;z-index:30;display:flex;align-items:center;justify-content:space-between;gap:24px;min-height:82px;padding:0 max(5.2%,calc((100% - 1192px)/2));background:#0b0b12f5;border-bottom:1px solid #ffffff20;backdrop-filter:blur(18px);font-family:Inter,ui-sans-serif,system-ui,-apple-system,\"Segoe UI\",sans-serif}\n.mv-site-nav a,.mv-site-footer a{color:#bcb9c6;text-decoration:none}\n.mv-site-nav .mv-brand{display:flex;align-items:center;gap:11px;font-size:1.42rem;font-weight:740;letter-spacing:-.045em;color:#f7f4ef;white-space:nowrap}\n.mv-brand em{color:#f0bc82;font-style:normal}\n.mv-mark{display:flex;justify-content:center;align-items:center;gap:3px;width:36px;height:36px;border:1px solid #e0ad7b;border-radius:50%;box-shadow:0 0 24px #eab87a22;flex:none}\n.mv-mark i{width:3px;height:14px;border-radius:2px;background:linear-gradient(#ffe1bf,#b185f9);transform:skew(-12deg)}\n.mv-mark i:nth-child(2){height:23px}.mv-mark i:nth-child(3){height:29px}.mv-mark i:nth-child(4){height:17px}\n.mv-site-nav nav{display:flex;align-items:center;gap:30px;margin:0}\n.mv-site-nav nav a{font-size:14px;padding:25px 0;position:relative;white-space:nowrap;margin:0}\n.mv-site-nav nav a[aria-current=page],.mv-site-nav a:hover,.mv-site-footer a:hover{color:#f7f4ef}\n.mv-site-nav nav a[aria-current=page]::after{content:\"\";position:absolute;left:0;right:0;bottom:12px;height:2px;background:#f0bc82}\n.mv-lock{display:inline-block;width:11px;height:10px;border:1px solid currentColor;border-radius:2px;position:relative;margin-right:7px}.mv-lock:before{content:\"\";position:absolute;height:6px;width:7px;border:1px solid currentColor;border-bottom:0;border-radius:6px 6px 0 0;left:1px;top:-7px}\n.mv-site-footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px;padding:28px 5.2%;border-top:1px solid #ffffff20;color:#bcb9c6;font-size:13px;background:#0b0b12}\n.mv-site-footer nav{display:flex;flex-wrap:wrap;gap:18px}\n.mv-site-nav a:focus-visible,.mv-site-footer a:focus-visible{outline:2px solid #f0bc82;outline-offset:4px;border-radius:3px}\n@media(max-width:650px){.mv-site-nav{min-height:auto;padding:13px 16px 0;flex-wrap:wrap;gap:5px}.mv-site-nav nav{width:100%;justify-content:space-between;gap:12px}.mv-site-nav nav a{padding:12px 0;font-size:13px}.mv-site-nav nav a[aria-current=page]::after{bottom:4px}.mv-site-footer{padding:18px 16px}}\n\nbody>header{position:static;}";
const b64hash=async text=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))));
export async function rewritePortalSupport(body,csp,prefix){
 const matches=[...body.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
 if(matches.length!==1)throw Error('Unexpected support script layout');
 const script=matches[0][1],oldHash="'sha256-"+await b64hash(script)+"'";
 if(!csp.includes(oldHash))throw Error('Support script hash mismatch');
 const next=script.replace(/(['"])(\/(?:support\/(?:reports|report-image|reply|screen-request|screen-cancel)|api\/v1\/support-report))\1/g,(_,quote,path)=>quote+prefix+path+quote);
 const newHash="'sha256-"+await b64hash(next)+"'";
 return {body:body.replace(matches[0][0],()=>'<script>'+next+'</script>'),csp:csp.replace(oldHash,newHash).replace("frame-ancestors 'none'","frame-ancestors 'self'")};
}

export default {async fetch(request,env,ctx){
 try{
  // The team address reaches this same application through a service binding.
  // Select its login flow using the actual request hostname, never user headers.
  if(env.TEAM_PORTAL_HOST)env={...env,TEAM_LOGIN_ENABLED:new URL(request.url).hostname===env.TEAM_PORTAL_HOST?'true':'false'};
  // Cloudflare-supplied, verified identity only. A forged email/JWT header is ignored.
  const url=new URL(request.url),portal=portalRequest(url),path=portal?.path||url.pathname;
  // Only this exact private path on the marketing hostname may use its Access audience.
  if(url.hostname===PORTAL_HOST&&!portal)return secure(reply({error:'Not found'},404));
  if(!portal){const publicResponse=await teamPublic(request,env);if(publicResponse)return secure(publicResponse);}
  const owner=portal?await ownerIdentity(request,{...env,ACCESS_AUD:portal.aud},{}):await ownerIdentity(request,env,ctx);
  const identity=owner?{...owner,role:'owner'}:!portal&&env.TEAM_LOGIN_ENABLED==='true'?await teamIdentity(request,env):null;
  if(!identity){if(env.TEAM_LOGIN_ENABLED==='true'&&!path.startsWith('/api/'))return secure(Response.redirect(new URL('/login/',url),302));return secure(reply({error:'Sign-in required.'},env.TEAM_LOGIN_ENABLED==='true'?401:403));}
  if(path==='/api/me')return secure(reply({email:identity.email,role:identity.role}));
  // Support is owner-only, not a team-manager privilege.
  if(['/support','/support/'].includes(path)){
    if(identity.role!=='owner')return secure(reply({error:'Only the primary owner may access support.'},403));
    if(!['GET','HEAD'].includes(request.method))return secure(reply({error:'GET required'},405));
    if(!env.ADMIN_TOKEN||!env.LICENSE_SERVICE)return secure(reply({error:'Private support unavailable'},503));
    const upstream=await env.LICENSE_SERVICE.fetch(new Request('https://license.internal/admin/support-page',{headers:{Authorization:'Bearer '+env.ADMIN_TOKEN}}));
    if(!upstream.ok)return secure(reply({error:'Private support unavailable'},503));
    const h=new Headers(upstream.headers);
    // Preserve the original script hash and restrictions; only permit the two trusted parent origins.
    const csp=h.get('Content-Security-Policy');
    if(!csp||!csp.includes("frame-ancestors 'none'"))return secure(reply({error:'Support page security configuration unavailable'},503));
    h.set('Content-Security-Policy',csp.replace("frame-ancestors 'none'","frame-ancestors 'self' https://sound.melodiverse.cc"));
    h.set('Cache-Control','no-store, private');h.set('X-Robots-Tag','noindex, nofollow, noarchive');h.set('Referrer-Policy','no-referrer');
    let body=(await upstream.text()).replace('<a href="/">Downloads</a>','');
    if(portal){const rewritten=await rewritePortalSupport(body,csp,portal.prefix);body=rewritten.body.replace('<body>','<body>'+portalChrome).replace('</style>',portalChromeCSS+'</style>').replace('</main>','</main>'+portalFooter);h.set('Content-Security-Policy',rewritten.csp);}
    return new Response(request.method==='HEAD'?null:body,{headers:h});
  }
  if(['/support/reports','/support/report-image','/support/reply','/support/screen-request','/support/screen-cancel','/api/v1/support-report'].includes(path)){
    if(identity.role!=='owner')return secure(reply({error:'Only the primary owner may access support.'},403));
    if(request.method!=='POST'||request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return secure(reply({error:'Same-origin support request required'},403));
    if(!env.LICENSE_SERVICE)return secure(reply({error:'Private support unavailable'},503));
    if(Number(request.headers.get('Content-Length'))>1500000)return secure(reply({error:'Report too large'},413));
    const raw=await request.text();if(new TextEncoder().encode(raw).length>1500000)return secure(reply({error:'Report too large'},413));
    const h=new Headers({'Content-Type':'application/json'});
    // Keep the separate existing support access code for inbox operations.
    if(path!=='/api/v1/support-report'){const auth=request.headers.get('Authorization');if(!auth?.startsWith('Bearer '))return secure(reply({error:'Support access code required'},401));h.set('Authorization',auth);}
    const response=await env.LICENSE_SERVICE.fetch(new Request('https://license.internal'+path,{method:'POST',headers:h,body:raw}));
    return secure(response);
  }
  if(path.startsWith('/api/')){
   if(request.method!=='POST')return secure(reply({error:'POST required'},405));
   if(request.headers.get('Origin')!==url.origin||request.headers.get('X-PN-Request')!=='owner-ui'||!request.headers.get('Content-Type')?.startsWith('application/json'))return secure(reply({error:'Same-origin owner request required'},403));
   const paths={'/api/vst-entitlements':'/admin/vst-entitlements','/api/vst-entitlements-save':'/admin/vst-entitlements-save','/api/financials':'/admin/financials','/api/expense-save':'/admin/expense-save','/api/team/list':'/admin/team/list','/api/team/invite':'/admin/team/invite','/api/team/status':'/admin/team/status','/api/delete-transactions':'/admin/delete-transactions','/api/delete-licenses':'/admin/delete-licenses','/api/sandbox-delete':'/admin/sandbox-delete','/api/free-test/start':'/admin/free-test/start','/api/free-test/verify':'/admin/free-test/verify','/api/free-test/upgrade':'/admin/free-test/upgrade','/api/sandbox-state':'/admin/sandbox-state','/api/sandbox-prices':'/admin/sandbox-prices','/api/sandbox-start':'/admin/sandbox-start','/api/sandbox-reconcile':'/admin/sandbox-reconcile','/api/sandbox-send':'/admin/sandbox-send','/api/apple-pricing':'/admin/apple-pricing','/api/apple-pricing-sync':'/admin/apple-pricing-sync','/api/pricing':'/admin/pricing','/api/pricing-save':'/admin/pricing-save','/api/transactions':'/admin/transactions','/api/licenses':'/admin/licenses','/api/register':'/admin/register-list','/api/save':'/admin/manage-license','/api/usage':'/admin/usage','/api/release-network':'/admin/release-network'};
   if(!paths[path])return secure(reply({error:'Not found'},404));
   const managerPaths=['/api/licenses','/api/register','/api/save','/api/usage','/api/release-network','/api/pricing','/api/pricing-save','/api/apple-pricing','/api/apple-pricing-sync','/api/transactions','/api/delete-transactions','/api/delete-licenses','/api/financials'];
   if(identity.role!=='owner'&&!managerPaths.includes(path))return secure(reply({error:'Only the primary owner can manage users or access these controls.'},403));
   const raw=await request.text();if(new TextEncoder().encode(raw).length>16384)return secure(reply({error:'Request too large'},413));
   let data;try{data=JSON.parse(raw);if(!data||Array.isArray(data)||typeof data!=='object')throw Error();}catch{return secure(reply({error:'JSON object required'},400));}
   if(!env.ADMIN_TOKEN||!env.LICENSE_SERVICE)return secure(reply({error:'Private service binding is not configured'},503));
   const response=await env.LICENSE_SERVICE.fetch(new Request('https://license.internal'+paths[path],{method:'POST',headers:{'Authorization':'Bearer '+env.ADMIN_TOKEN,'Content-Type':'application/json','User-Agent':'PN-Private-Web-Manager'},body:JSON.stringify(data)}));
   return secure(response);
  }
  if(request.method!=='GET'&&request.method!=='HEAD')return secure(reply({error:'Not allowed'},405));
  if(portal){
   const assetURL=new URL(url);assetURL.pathname=path;
   return secure(await env.ASSETS.fetch(new Request(assetURL,request)));
  }
  return secure(await env.ASSETS.fetch(request));
 }catch{return secure(reply({error:'Private manager temporarily unavailable. No changes were confirmed.'},503));}
}};




