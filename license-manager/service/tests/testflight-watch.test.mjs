import test from 'node:test';
import assert from 'node:assert/strict';
import {appleToken,checkApple,publicBeta,privateStatus,STATE_KEY} from '../src/testflight-watch.js';
import worker from '../src/worker.js';
const now=Math.floor(Date.now()/1000);
const env={ASC_APP_ID:'app',ASC_BUILD_ID:'build',ASC_GROUP_ID:'group',ASC_PRIVATE_KEY:'private-key',ASC_KEY_ID:'key',ASC_ISSUER_ID:'issuer'};
class Store{constructor(){this.map=new Map();}async get(k){return structuredClone(this.map.get(k));}async put(k,v){this.map.set(k,structuredClone(v));}}
function fixture(options={}){
 const store=new Store(),calls=[];let notified=false;
 const fetcher=async(url,args)=>{
  const path=new URL(url).pathname.replace('/v1','');calls.push({path,method:args.method});
  if(options.fail)return Response.json({errors:[{detail:'private vendor detail'}]},{status:503});
  let data;
  if(path.endsWith('/betaAppReviewSubmission'))data={attributes:{betaReviewState:options.review||'APPROVED'}};
  else if(path.endsWith('/buildBetaDetail'))data={attributes:{externalBuildState:notified?'IN_BETA_TESTING':options.external||'IN_BETA_TESTING'}};
  else if(path==='/builds/build')data={id:'build',attributes:{version:'13',processingState:options.processing||'VALID',expired:!!options.expired,expirationDate:new Date((now+(options.past?-1:86400))*1000).toISOString()},relationships:{app:{data:{id:options.wrongApp?'wrong':'app'}}}};
  else if(path==='/betaGroups/group')data={id:'group',attributes:{publicLinkEnabled:options.disabled!==true,publicLink:options.badLink?'https://untrusted.invalid/join/test':'https://testflight.apple.com/join/TEST1234'},relationships:{app:{data:{id:'app'}}}};
  else if(path.endsWith('/relationships/builds'))data=options.unassigned?[]:[{id:'build'}];
  else if(path==='/buildBetaNotifications'){
   if(options.forbidden)return Response.json({errors:[{detail:'private vendor detail'}]},{status:403});
   notified=true;return Response.json({data:{}},{status:201});
  }else throw new Error('Unexpected API path '+path);
  return Response.json({data});
 };
 return {store,calls,run:()=>checkApple(store,env,{fetcher,now,sign:async()=> 'private-jwt'})};
}
test('Apple JWT uses the established ES256 format and expires in five minutes',async()=>{
 const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const der=new Uint8Array(await crypto.subtle.exportKey('pkcs8',key.privateKey));
 const token=await appleToken({...env,ASC_PRIVATE_KEY:'-----BEGIN PRIVATE KEY-----\n'+Buffer.from(der).toString('base64')+'\n-----END PRIVATE KEY-----'},now);
 const [h,p,s]=token.split('.');assert.equal(JSON.parse(Buffer.from(h,'base64url')).alg,'ES256');
 const claims=JSON.parse(Buffer.from(p,'base64url'));assert.equal(claims.exp-now,300);assert.equal(claims.aud,'appstoreconnect-v1');
 assert(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key.publicKey,Buffer.from(s,'base64url'),new TextEncoder().encode(h+'.'+p)));
});
test('pending Apple review never sends notifications or publishes a link',async()=>{
 const f=fixture({review:'WAITING_FOR_REVIEW',external:'WAITING_FOR_BETA_REVIEW'}),r=await f.run();
 assert.equal(r.published,false);assert(!('link' in r));assert(!f.calls.some(c=>c.method==='POST'));assert.equal(publicBeta(await f.store.get(STATE_KEY),now),null);
});
test('approved and testing publishes the exact assigned build without exposing credentials in status',async()=>{
 const f=fixture(),r=await f.run();assert.equal(r.published,true);
 assert.equal(publicBeta(await f.store.get(STATE_KEY),now).url,'https://testflight.apple.com/join/TEST1234');
 assert(!JSON.stringify(r).includes('private-'));assert(!('link' in r));
});
test('approved ready build starts testing before publishing; retries do not send another notification',async()=>{
 const f=fixture({external:'READY_FOR_BETA_TESTING'});assert.equal((await f.run()).published,true);
 assert.equal(f.calls.filter(c=>c.path==='/buildBetaNotifications').length,1);
 assert.equal((await f.run()).published,true);assert.equal(f.calls.filter(c=>c.path==='/buildBetaNotifications').length,1);
});
test('Apple permission failure preserves a hidden invitation and a safe action-required status',async()=>{
 const f=fixture({external:'READY_FOR_BETA_TESTING',forbidden:true}),r=await f.run();
 assert.equal(r.published,false);assert.equal(r.apple_status,403);assert.match(r.action_required,/permission/);assert(!JSON.stringify(r).includes('private vendor'));
});
test('expired, rejected, processing, wrong app, unassigned, disabled and invalid-link builds fail closed',async()=>{
 for(const options of [{expired:true},{past:true},{review:'REJECTED'},{processing:'PROCESSING'},{wrongApp:true},{unassigned:true},{disabled:true},{badLink:true}]){
  const f=fixture(options),r=await f.run();assert.equal(r.published,false,JSON.stringify(options));assert.equal(publicBeta(await f.store.get(STATE_KEY),now),null);assert(!f.calls.some(c=>c.method==='POST'));
 }
});
test('an Apple outage removes a previously published link; stale publication cannot be served',async()=>{
 const f=fixture();await f.run();const state=await f.store.get(STATE_KEY);
 assert.equal(publicBeta(state,now+12*3600+1),null);
 assert.equal(privateStatus({...state,link:'https://bad.invalid'}).published,false);
 await checkApple(f.store,env,{now,sign:async()=> 'private-jwt',fetcher:async()=>{throw new Error('private vendor detail');}});
 assert.equal(publicBeta(await f.store.get(STATE_KEY),now),null);
 assert(!JSON.stringify(await f.store.get(STATE_KEY)).includes('private vendor detail'));
});
test('scheduled handler invokes the internal checker; unauthenticated callers cannot force checks',async()=>{
 const calls=[];const e={...env,ADMIN_TOKEN:'owner',LICENSES:{idFromName:()=>0,get:()=>({fetch:async(path,args)=>{calls.push(path);return Response.json({published:false});}})}};
 await worker.scheduled({},e);assert.deepEqual(calls,['https://registry/internal/support/cleanup','https://registry/internal/testflight/check','https://registry/internal/appstore/check']);
 const r=await worker.fetch(new Request('https://example.invalid/admin/testflight-check',{method:'POST'}),e,{});assert.equal(r.status,401);assert.equal(calls.length,3);
});
