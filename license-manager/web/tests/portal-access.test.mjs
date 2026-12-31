import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import worker,{portalRequest,rewritePortalSupport} from '../src/worker.js';
const site='https://sound.melodiverse.cc',root=site+'/my-melodiverse/tools/',issuer='https://portal-test.cloudflareaccess.com',owner='owner@example.test';
test('same-origin portal requires correct signed owner Access audience, rejects failed logins, and routes assets and APIs securely',async()=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256'),jwk=await exportJWK(publicKey);jwk.kid='portal-test';
 const original=globalThis.fetch;globalThis.fetch=async url=>{assert.equal(String(url),issuer+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]});};
 try{
  const dest=portalRequest(new URL(root));assert.equal(dest.path,'/');assert.equal(portalRequest(new URL(site+'/my-melodiverse/tools-other/')),null);
  const token=async(email=owner,aud=dest.aud,expire='2m')=>new SignJWT({email}).setProtectedHeader({alg:'RS256',kid:jwk.kid}).setSubject('owner').setIssuedAt().setIssuer(issuer).setAudience(aud).setExpirationTime(expire).sign(privateKey);
  const env={OWNER_EMAIL:owner,ACCESS_TEAM_DOMAIN:issuer,ACCESS_AUD:'b'.repeat(64),ADMIN_TOKEN:'fixture',ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)},LICENSE_SERVICE:{fetch:async r=>Response.json({path:new URL(r.url).pathname,auth:r.headers.get('Authorization')})}};
  const request=(path,t,more={})=>new Request(root+path,{...more,headers:{...(t?{'Cf-Access-Jwt-Assertion':t}:{}),...more.headers}});
  const t=await token();
  for(const bad of [null,'invalid',await token('another@example.test'),await token(owner,'b'.repeat(64)),await token(owner,dest.aud,'-5m')]){
   assert.equal((await worker.fetch(request('',bad),env,{})).status,403);
   assert.equal((await worker.fetch(request('api/me',bad),env,{})).status,403);
  }
  // A fake identity context must not bypass verification on the portal hostname.
  assert.equal((await worker.fetch(request('',null),env,{access:{getIdentity:async()=>({email:owner})}})).status,403);
  let r=await worker.fetch(request('',t),env,{});assert.equal(r.status,200);assert.equal(await r.text(),'/');assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'self'/);
  assert.equal(await(await worker.fetch(request('app.js',t),env,{})).text(),'/app.js');
  assert.deepEqual(await(await worker.fetch(request('api/me',t),env,{})).json(),{email:owner,role:'owner'});
  const post={method:'POST',headers:{Origin:site,'Content-Type':'application/json','X-PN-Request':'owner-ui'},body:'{}'};
  assert.equal((await(await worker.fetch(request('api/financials',t,post),env,{})).json()).path,'/admin/financials');
  assert.equal((await worker.fetch(request('api/expense-save',t,{...post,headers:{...post.headers,Origin:'https://evil.example'}}),env,{})).status,403);
  assert.equal((await worker.fetch(request('api/untrusted',t,post),env,{})).status,404);
 }finally{globalThis.fetch=original}
});
test('support script is rewritten only if its original CSP hash matches; new policy keeps same-origin framing',async()=>{
 const code="fetch('/support/reports');fetch('/api/v1/support-report');";
 const hash=async s=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))));
 const csp="script-src 'sha256-"+await hash(code)+"'; frame-ancestors 'none'";
 const r=await rewritePortalSupport('<script>'+code+'</script>',csp,'/my-melodiverse/tools');
 assert.match(r.body,/\/my-melodiverse\/tools\/support\/reports/);
 assert.match(r.body,/\/my-melodiverse\/tools\/api\/v1\/support-report/);
 assert.match(r.csp,/frame-ancestors 'self'/);
 assert.ok(r.csp.includes("'sha256-"+await hash(r.body.slice(8,-9))+"'"));
 await assert.rejects(rewritePortalSupport('<script>modified</script>',csp,'/my-melodiverse/tools'),/hash mismatch/);
});
