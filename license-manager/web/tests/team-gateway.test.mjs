import test from 'node:test';import assert from 'node:assert/strict';import worker from '../src/worker.js';
const origin='https://team.example',session='a'.repeat(64),owner='owner@example.test';
const env={TEAM_LOGIN_ENABLED:'true',OWNER_EMAIL:owner,ADMIN_TOKEN:'fixture',ASSETS:{fetch:async()=>new Response('fixture asset')},LICENSE_SERVICE:{fetch:async r=>{const path=new URL(r.url).pathname;if(path==='/admin/team/session')return Response.json({identity:{email:'manager@example.test',role:'manager'}});if(path==='/admin/team/login')return Response.json({session,expires:999});return Response.json({path});}}};
const req=(path,data={},headers={})=>new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-PN-Request':'owner-ui',Cookie:'__Host-pn_team='+session,...headers},body:JSON.stringify(data)});
test('manager can manage licenses, transactions and prices, but cannot manage users, expenses or sandbox',async()=>{
 for(const path of ['/api/licenses','/api/save','/api/delete-transactions','/api/pricing-save','/api/financials'])assert.equal((await worker.fetch(req(path),env,{})).status,200);
 for(const path of ['/api/team/list','/api/team/invite','/api/team/status','/api/expense-save','/api/sandbox-state'])assert.equal((await worker.fetch(req(path,{role:'owner'}),env,{})).status,403);
});
test('login uses secure HttpOnly cookies, does not return the session token, and rejects cross-origin requests',async()=>{
 const r=await worker.fetch(req('/team-auth/login',{email:'manager@example.test',password:'fixture'}),env,{});assert.equal(r.status,200);assert.match(r.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Strict/);assert(!JSON.stringify(await r.json()).includes(session));
 assert.equal((await worker.fetch(req('/team-auth/login',{}, {Origin:'https://other.example'}),env,{})).status,403);
 const out=await worker.fetch(req('/team-auth/logout'),env,{});assert.match(out.headers.get('Set-Cookie'),/Max-Age=0/);
});
test('team sessions are never accepted on the protected primary-owner site; unauthenticated team pages show only login',async()=>{
 assert.equal((await worker.fetch(req('/api/licenses'),{...env,TEAM_LOGIN_ENABLED:'false'},{})).status,403);
 const noCookie=new Request(origin+'/');const r=await worker.fetch(noCookie,env,{});assert.equal(r.status,302);assert.match(r.headers.get('Location'),/\/login\//);
 const canonical={...env,ASSETS:{fetch:async r=>new URL(r.url).pathname.endsWith('.html')?Response.redirect(origin+'/team-login',307):new Response('canonical asset')}};
 const page=await worker.fetch(new Request(origin+'/login/'),canonical,{});assert.equal(page.status,200);assert.match(page.headers.get('Content-Security-Policy'),/default-src 'self'/);
 assert.equal((await worker.fetch(new Request(origin+'/invite/'),canonical,{})).status,200);
});
