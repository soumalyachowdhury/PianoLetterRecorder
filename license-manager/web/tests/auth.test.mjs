import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
const owner='owner@example.com';
const ctx=email=>({access:{getIdentity:async()=>({email})}});
const env={OWNER_EMAIL:owner,ADMIN_TOKEN:'fixture-only',ASSETS:{fetch:async()=>new Response('<html>private</html>')},LICENSE_SERVICE:{fetch:async r=>Response.json({method:r.method,path:new URL(r.url).pathname,auth:r.headers.get('Authorization')})}};
test('missing Access context and forged identity headers never expose the page or API',async()=>{
 const r=await worker.fetch(new Request('https://manager.example/api/me',{headers:{'Cf-Access-Authenticated-User-Email':owner,'Cf-Access-Jwt-Assertion':'forged'}}),env,{});
 assert.equal(r.status,403);assert(!await r.text().then(s=>s.includes('fixture-only')));
 assert.equal((await worker.fetch(new Request('https://manager.example/'),env,ctx('other@example.com'))).status,403);
 assert.equal((await worker.fetch(new Request('https://manager.example/'),{...env,OWNER_EMAIL:''},ctx(owner))).status,403);
});
test('owner page has no-store, restrictive embedding and script policies',async()=>{
 const r=await worker.fetch(new Request('https://manager.example/'),env,ctx(owner));assert.equal(r.status,200);
 assert.match(r.headers.get('Cache-Control'),/no-store/);assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'self'/);assert.match(r.headers.get('Content-Security-Policy'),/script-src 'self'/);
});
test('mutations require same origin and explicit JSON header; arbitrary admin paths cannot be proxied',async()=>{
 for(const origin of ['https://attacker.example',null]){
  const r=await worker.fetch(new Request('https://manager.example/api/save',{method:'POST',headers:{...(origin?{Origin:origin}:{}),'Content-Type':'application/json','X-PN-Request':'owner-ui'},body:'{}'}),env,ctx(owner));assert.equal(r.status,403);
 }
 const r=await worker.fetch(new Request('https://manager.example/api/release',{method:'POST',headers:{Origin:'https://manager.example','Content-Type':'application/json','X-PN-Request':'owner-ui'},body:'{}'}),env,ctx(owner));assert.equal(r.status,404);
});
test('authenticated API uses the internal binding, never browser-supplied owner tokens',async()=>{
 const r=await worker.fetch(new Request('https://manager.example/api/save',{method:'POST',headers:{Origin:'https://manager.example','Content-Type':'application/json','X-PN-Request':'owner-ui',Authorization:'Bearer attacker'},body:'{}'}),env,ctx(owner));
 const d=await r.json();assert.equal(d.path,'/admin/manage-license');assert.equal(d.auth,'Bearer fixture-only');
});
test('main license deletion is owner-only and uses the fixed internal route',async()=>{
 const req=new Request('https://manager.example/api/delete-licenses',{method:'POST',headers:{Origin:'https://manager.example','Content-Type':'application/json','X-PN-Request':'owner-ui'},body:'{}'});
 assert.equal((await worker.fetch(req.clone(),env,{})).status,403);
 const r=await worker.fetch(req,env,ctx(owner));assert.equal((await r.json()).path,'/admin/delete-licenses');
 const foreign=new Request('https://manager.example/api/delete-licenses',{method:'POST',headers:{Origin:'https://attacker.example','Content-Type':'application/json','X-PN-Request':'owner-ui'},body:'{}'});
 assert.equal((await worker.fetch(foreign,env,ctx(owner))).status,403);
});
test('main transaction deletion requires owner and same-origin requests',async()=>{
 const req=new Request('https://manager.example/api/delete-transactions',{method:'POST',headers:{Origin:'https://manager.example','Content-Type':'application/json','X-PN-Request':'owner-ui'},body:'{}'});
 assert.equal((await worker.fetch(req.clone(),env,{})).status,403);const r=await worker.fetch(req,env,ctx(owner));assert.equal((await r.json()).path,'/admin/delete-transactions');
});

test('private transaction history uses owner authentication and the fixed internal route',async()=>{
 const request=new Request('https://manager.example/api/transactions',{method:'POST',headers:{Origin:'https://manager.example','Content-Type':'application/json','X-PN-Request':'owner-ui'},body:JSON.stringify({query:'buyer@example.invalid'})});
 assert.equal((await worker.fetch(request.clone(),env,{})).status,403);
 const r=await worker.fetch(request,env,ctx(owner)),d=await r.json();assert.equal(d.path,'/admin/transactions');assert.equal(d.auth,'Bearer fixture-only');
});
