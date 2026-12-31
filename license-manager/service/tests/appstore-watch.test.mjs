import test from 'node:test';
import assert from 'node:assert/strict';
import {checkStore,publicStore} from '../src/appstore-watch.js';
const now=1800000000,env={ASC_APP_ID:'6852974721',ASC_STORE_VERSION:'1.0',ASC_STORE_VERSION_ID:'version',ASC_BUNDLE_ID:'com.pianoletterrecorder.mobile',ASC_PRIVATE_KEY:'fixture'};
function setup(state='READY_FOR_SALE',lookup=true){
 let saved;
 const storage={put:async(k,v)=>{saved=v;}};
 const fetcher=async url=>Response.json(url.includes('itunes.apple.com')?{results:lookup?[{trackId:6852974721,bundleId:env.ASC_BUNDLE_ID,version:'1.0'}]:[]}:{data:[{id:'version',attributes:{versionString:'1.0',platform:'IOS',appStoreState:state},relationships:{build:{data:{id:'build'}}}}],included:[{type:'builds',id:'build',attributes:{expired:false,processingState:'VALID'}}]});
 return {storage,options:{now,fetcher,sign:async()=> 'fixture'},saved:()=>saved};
}
test('draft/review/approved-but-not-released never publish',async()=>{
 for(const state of ['PREPARE_FOR_SUBMISSION','WAITING_FOR_REVIEW','IN_REVIEW','PENDING_DEVELOPER_RELEASE','REJECTED']){
  const s=setup(state);await checkStore(s.storage,env,s.options);assert.equal(s.saved().published,false);assert.equal(publicStore(s.saved(),now),null);
 }
});
test('live matching version requires public availability',async()=>{
 for(const lookup of [true,false]){const s=setup('READY_FOR_SALE',lookup);await checkStore(s.storage,env,s.options);assert.equal(s.saved().published,lookup);assert.equal(!!publicStore(s.saved(),now),lookup);}
});
test('wrong target and failures hide prior link',async()=>{
 const s=setup();await checkStore(s.storage,{...env,ASC_STORE_VERSION_ID:'other'},s.options);assert.equal(s.saved().published,false);
 await checkStore(s.storage,env,{...s.options,fetcher:async()=>{throw Error('offline');}});assert.equal(s.saved().published,false);
});
test('cached public link expires and clock rollback hides it',()=>{
 const state={published:true,app_id:env.ASC_APP_ID,version:'1.0',store_state:'READY_FOR_DISTRIBUTION',lookup_confirmed:true,build_valid:true,last_checked:now};
 assert.ok(publicStore(state,now));assert.equal(publicStore(state,now+43201),null);assert.equal(publicStore(state,now-301),null);
});

test('a live App Store release survives its separate TestFlight expiry',async()=>{
 const s=setup(),fetcher=s.options.fetcher;
 await checkStore(s.storage,env,{...s.options,fetcher:async(...args)=>{const response=await fetcher(...args);const body=await response.json();if(body.included)body.included[0].attributes.expired=true;return Response.json(body);}});
 assert.equal(s.saved().published,true);assert.equal(s.saved().beta_expired,true);
});
