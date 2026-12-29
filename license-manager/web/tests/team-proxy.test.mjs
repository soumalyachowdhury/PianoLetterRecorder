import test from 'node:test';import assert from 'node:assert/strict';import proxy from '../src/team-proxy.js';import app from '../src/worker.js';
const team='team.example',owner='owner.example',session='a'.repeat(64);
function setup(){let version='release-one';const env={TEAM_PORTAL_HOST:team,OWNER_EMAIL:'owner@example.test',ADMIN_TOKEN:'fixture-only',ASSETS:{fetch:async r=>new Response(version+' '+new URL(r.url).pathname)},LICENSE_SERVICE:{fetch:async r=>new URL(r.url).pathname==='/admin/team/session'?Response.json({identity:{email:'manager@example.test',role:'manager'}}):Response.json({path:new URL(r.url).pathname})}};return {env,binding:{ADMIN_MANAGER:{fetch:r=>app.fetch(r,env,{})}},update(){version='release-two';}};}
test('team forwarding preserves URL, cookies, method and body',async()=>{
 const original=new Request('https://'+team+'/api/save',{method:'POST',headers:{Cookie:'__Host-pn_team='+session},body:'{"test":true}'});let seen;const r=await proxy.fetch(original,{ADMIN_MANAGER:{fetch:async req=>{seen=req;return new Response('forwarded');}}});assert.equal(seen,original);assert.equal(seen.method,'POST');assert.match(seen.headers.get('Cookie'),/__Host/);assert.equal(await seen.text(),'{"test":true}');assert.equal(await r.text(),'forwarded');
});
test('one application release updates owner and team assets without updating the forwarding Worker',async()=>{
 const x=setup(),request=()=>new Request('https://'+team+'/app.js',{headers:{Cookie:'__Host-pn_team='+session}}),ownerRequest=()=>new Request('https://'+owner+'/app.js'),ctx={access:{getIdentity:async()=>({email:'owner@example.test'})}};
 assert.match(await(await proxy.fetch(request(),x.binding)).text(),/release-one/);assert.match(await(await app.fetch(ownerRequest(),x.env,ctx)).text(),/release-one/);
 x.update();assert.match(await(await proxy.fetch(request(),x.binding)).text(),/release-two/);assert.match(await(await app.fetch(ownerRequest(),x.env,ctx)).text(),/release-two/);
});
test('actual hostname selects the login flow; headers and manager sessions cannot bypass owner protection',async()=>{
 const x=setup();const spoof=new Request('https://'+owner+'/api/me',{headers:{Cookie:'__Host-pn_team='+session,'X-Forwarded-Host':team,'X-Original-URL':'https://'+team+'/','Cf-Access-Authenticated-User-Email':'owner@example.test'}});
 assert.equal((await app.fetch(spoof,x.env,{})).status,403);
 const identity=await proxy.fetch(new Request('https://'+team+'/api/me',{headers:{Cookie:'__Host-pn_team='+session}}),x.binding);assert.equal((await identity.json()).role,'manager');
 const forbidden=await proxy.fetch(new Request('https://'+team+'/api/team/invite',{method:'POST',headers:{Cookie:'__Host-pn_team='+session,Origin:'https://'+team,'Content-Type':'application/json','X-PN-Request':'owner-ui'},body:'{"role":"owner"}'}),x.binding);assert.equal(forbidden.status,403);
});
