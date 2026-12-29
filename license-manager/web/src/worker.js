import {ownerIdentity} from './auth.js';
const reply=(v,status=200)=>Response.json(v,{status});
const headers={
 'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
};
function secure(response){const h=new Headers(response.headers);for(const [k,v]of Object.entries(headers))h.set(k,v);return new Response(response.body,{status:response.status,headers:h});}
export default {async fetch(request,env,ctx){
 try{
  // Cloudflare-supplied, verified identity only. A forged email/JWT header is ignored.
  const identity=await ownerIdentity(request,env,ctx);
  if(!identity)return secure(reply({error:'Owner sign-in required. Cloudflare Access must protect this Worker.'},403));
  const url=new URL(request.url),path=url.pathname;
  if(path==='/api/me')return secure(reply({email:identity.email}));
  if(path.startsWith('/api/')){
   if(request.method!=='POST')return secure(reply({error:'POST required'},405));
   if(request.headers.get('Origin')!==url.origin||request.headers.get('X-PN-Request')!=='owner-ui'||!request.headers.get('Content-Type')?.startsWith('application/json'))return secure(reply({error:'Same-origin owner request required'},403));
   const paths={'/api/delete-transactions':'/admin/delete-transactions','/api/delete-licenses':'/admin/delete-licenses','/api/sandbox-delete':'/admin/sandbox-delete','/api/free-test/start':'/admin/free-test/start','/api/free-test/verify':'/admin/free-test/verify','/api/free-test/upgrade':'/admin/free-test/upgrade','/api/sandbox-state':'/admin/sandbox-state','/api/sandbox-prices':'/admin/sandbox-prices','/api/sandbox-start':'/admin/sandbox-start','/api/sandbox-reconcile':'/admin/sandbox-reconcile','/api/sandbox-send':'/admin/sandbox-send','/api/pricing':'/admin/pricing','/api/pricing-save':'/admin/pricing-save','/api/transactions':'/admin/transactions','/api/licenses':'/admin/licenses','/api/register':'/admin/register-list','/api/save':'/admin/manage-license','/api/usage':'/admin/usage','/api/release-network':'/admin/release-network'};
   if(!paths[path])return secure(reply({error:'Not found'},404));
   const raw=await request.text();if(new TextEncoder().encode(raw).length>16384)return secure(reply({error:'Request too large'},413));
   let data;try{data=JSON.parse(raw);if(!data||Array.isArray(data)||typeof data!=='object')throw Error();}catch{return secure(reply({error:'JSON object required'},400));}
   if(!env.ADMIN_TOKEN||!env.LICENSE_SERVICE)return secure(reply({error:'Private service binding is not configured'},503));
   const response=await env.LICENSE_SERVICE.fetch(new Request('https://license.internal'+paths[path],{method:'POST',headers:{'Authorization':'Bearer '+env.ADMIN_TOKEN,'Content-Type':'application/json','User-Agent':'PN-Private-Web-Manager'},body:JSON.stringify(data)}));
   return secure(response);
  }
  if(request.method!=='GET'&&request.method!=='HEAD')return secure(reply({error:'Not allowed'},405));
  return secure(await env.ASSETS.fetch(request));
 }catch{return secure(reply({error:'Private manager temporarily unavailable. No changes were confirmed.'},503));}
}};

