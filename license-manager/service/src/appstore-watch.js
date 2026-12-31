// Publish a store link only for the exact submitted version once it is live.
import {appleToken} from './testflight-watch.js';
export const STORE_KEY='appstore:publication:v1';
const liveStates=new Set(['READY_FOR_SALE','READY_FOR_DISTRIBUTION']);
export function publicStore(state,now=Math.floor(Date.now()/1000)){
 if(!state?.published||!liveStates.has(state.store_state)||!state.lookup_confirmed||!state.build_valid||!/^\d+$/.test(state.app_id||'')||!Number.isFinite(state.last_checked)||now-state.last_checked>12*3600||now<state.last_checked-300)return null;
 return {url:'https://apps.apple.com/app/id'+state.app_id,version:state.version,checked_at:state.last_checked};
}
export function storeStatus(state){return state?{...state,published:!!publicStore(state)}:{configured:false,published:false};}
export async function readPublicStore(env){
 try{const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));const r=await stub.fetch('https://registry/internal/appstore/public');return r.ok?(await r.json()).publication:null;}catch{return null;}
}
export async function checkStore(storage,env,{fetcher=fetch,sign=appleToken,now=Math.floor(Date.now()/1000)}={}){
 const state={last_checked:now,app_id:env.ASC_APP_ID,version:env.ASC_STORE_VERSION,version_id:env.ASC_STORE_VERSION_ID,published:false,configured:!!(env.ASC_PRIVATE_KEY&&env.ASC_STORE_VERSION_ID&&env.ASC_STORE_VERSION)};
 try{
  if(!state.configured)throw Error('configuration');
  const token=await sign(env,now);
  const path='/apps/'+encodeURIComponent(env.ASC_APP_ID)+'/appStoreVersions?filter[platform]=IOS&filter[versionString]='+encodeURIComponent(env.ASC_STORE_VERSION)+'&include=build&limit=20';
  const r=await fetcher('https://api.appstoreconnect.apple.com/v1'+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Apple review status unavailable');
  const data=await r.json(),v=data.data?.find(v=>v.id===env.ASC_STORE_VERSION_ID);
  if(!v||v.attributes?.versionString!==env.ASC_STORE_VERSION||v.attributes?.platform!=='IOS')throw Error('App Store version identity did not match');
  state.store_state=v.attributes.appStoreState||v.attributes.appVersionState;
  const buildId=v.relationships?.build?.data?.id;
  const build=data.included?.find(b=>b.type==='builds'&&b.id===buildId);
  state.build_id=buildId||null;state.build_valid=!!build&&build.attributes.processingState==='VALID';
  // TestFlight expiry does not expire an App Store release.
  state.beta_expired=!!build?.attributes?.expired;
  if(state.build_valid&&liveStates.has(state.store_state)){
   const lookup=await fetcher('https://itunes.apple.com/lookup?id='+encodeURIComponent(env.ASC_APP_ID)+'&country=us',{signal:AbortSignal.timeout(15000)});
   if(!lookup.ok)throw Error('Public App Store availability check unavailable');
   const result=(await lookup.json()).results?.find(x=>String(x.trackId)===env.ASC_APP_ID&&x.bundleId===env.ASC_BUNDLE_ID&&x.version===env.ASC_STORE_VERSION);
   state.lookup_confirmed=!!result;
   state.published=!!result;
  }
 }catch(e){state.error=e.message==='configuration'?'App Store watch is not configured':e.message;}
 await storage.put(STORE_KEY,state);
 return storeStatus(state);
}
