// Fixed-build Apple approval gate. Apple credentials never enter page responses.
export const STATE_KEY='testflight:publication:v1';
const enc=new TextEncoder();
const urlPattern=/^https:\/\/testflight\.apple\.com\/join\/[A-Za-z0-9]+$/;
const b64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
export async function appleToken(env,now){
 if(!env.ASC_PRIVATE_KEY||!env.ASC_KEY_ID||!env.ASC_ISSUER_ID)throw new Error('configuration');
 const text=env.ASC_PRIVATE_KEY.replace(/-----[^-]+-----/g,'').replace(/\s/g,'');
 const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(text),c=>c.charCodeAt(0)),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const data=b64url(enc.encode(JSON.stringify({alg:'ES256',kid:env.ASC_KEY_ID,typ:'JWT'})))+'.'+b64url(enc.encode(JSON.stringify({iss:env.ASC_ISSUER_ID,iat:now,exp:now+300,aud:'appstoreconnect-v1'})));
 return data+'.'+b64url(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(data)));
}
export function publicBeta(state,now=Math.floor(Date.now()/1000)){
 if(!state?.published||state.review_state!=='APPROVED'||state.external_state!=='IN_BETA_TESTING'||state.processing_state!=='VALID'||state.expired||!state.assigned||!state.link_enabled||!urlPattern.test(state.link||'')||!Number.isFinite(state.last_checked)||now-state.last_checked>12*3600||now<state.last_checked-300||!Number.isFinite(state.expires_at)||state.expires_at<=now)return null;
 return {url:state.link,version:state.version,build:state.build_number,checked_at:state.last_checked};
}
export function privateStatus(state){
 if(!state)return {configured:false,published:false};
 const {link,...safe}=state;
 return {...safe,published:!!publicBeta(state)};
}
export async function readPublicBeta(env){
 const stub=env.LICENSES.get(env.LICENSES.idFromName('registry-v1'));
 try{const r=await stub.fetch('https://registry/internal/testflight/public');if(!r.ok)return null;const data=await r.json();return data.publication&&urlPattern.test(data.publication.url||'')?data.publication:null;}catch{return null;}
}
export async function checkApple(storage,env,{fetcher=fetch,now=Math.floor(Date.now()/1000),sign=appleToken}={}){
 const prior=await storage.get(STATE_KEY)||{};
 const state={last_checked:now,version:'0.1.6',build_number:'13',app_id:env.ASC_APP_ID,build_id:env.ASC_BUILD_ID,group_id:env.ASC_GROUP_ID,published:false,configured:!!env.ASC_PRIVATE_KEY};
 try{
  if(!env.ASC_APP_ID||!env.ASC_BUILD_ID||!env.ASC_GROUP_ID)throw new Error('configuration');
  const token=await sign(env,now);
  async function apple(path,body){
   const r=await fetcher('https://api.appstoreconnect.apple.com/v1'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
   if(!r.ok){const error=new Error('apple');error.status=r.status;throw error;}
   const text=await r.text();return text?JSON.parse(text):{};
  }
  const buildId=encodeURIComponent(env.ASC_BUILD_ID),groupId=encodeURIComponent(env.ASC_GROUP_ID);
  const [review,beta,build,group,members]=await Promise.all([
   apple('/builds/'+buildId+'/betaAppReviewSubmission'),apple('/builds/'+buildId+'/buildBetaDetail'),apple('/builds/'+buildId),apple('/betaGroups/'+groupId),apple('/betaGroups/'+groupId+'/relationships/builds?limit=200')
  ]);
  if(build.data?.id!==env.ASC_BUILD_ID||build.data?.attributes?.version!==state.build_number||group.data?.id!==env.ASC_GROUP_ID)throw new Error('identity');
  if(build.data.relationships?.app?.data?.id&&build.data.relationships.app.data.id!==env.ASC_APP_ID)throw new Error('identity');
  if(group.data.relationships?.app?.data?.id&&group.data.relationships.app.data.id!==env.ASC_APP_ID)throw new Error('identity');
  const a=build.data.attributes,g=group.data.attributes;
  Object.assign(state,{review_state:review.data?.attributes?.betaReviewState||'NOT_SUBMITTED',external_state:beta.data?.attributes?.externalBuildState||'UNKNOWN',processing_state:a.processingState,expired:!!a.expired,expires_at:Date.parse(a.expirationDate)/1000,assigned:members.data?.some(x=>x.id===env.ASC_BUILD_ID)===true,link_enabled:g.publicLinkEnabled===true});
  const approved=state.review_state==='APPROVED'&&state.processing_state==='VALID'&&!state.expired&&state.expires_at>now&&state.assigned;
  // Apple requires this distribution step if auto-notify was not selected.
  if(approved&&state.external_state==='READY_FOR_BETA_TESTING'){
   try{
    await apple('/buildBetaNotifications',{data:{type:'buildBetaNotifications',relationships:{build:{data:{type:'builds',id:env.ASC_BUILD_ID}}}}});
    state.notified_at=now;
    const refreshed=await apple('/builds/'+buildId+'/buildBetaDetail');state.external_state=refreshed.data?.attributes?.externalBuildState||state.external_state;
   }catch(e){state.action_required=e.status===403?'Apple API permission required to start external testing':'Could not start external testing';state.apple_status=e.status||null;}
  }
  if(approved&&state.external_state==='IN_BETA_TESTING'&&state.link_enabled&&urlPattern.test(g.publicLink||'')){
   state.link=g.publicLink;state.published=true;state.first_published_at=prior.first_published_at||now;
  }
  if(state.review_state==='REJECTED')state.action_required='Apple rejected this beta; review the App Store Connect response';
  if(state.expired||state.expires_at<=now)state.action_required='Beta build expired';
 }catch(e){
  state.error=e.message==='configuration'?'Apple check is not configured':e.message==='identity'?'Apple build or group identity did not match':'Apple status check unavailable';
  state.apple_status=Number.isInteger(e.status)?e.status:null;
 }
 await storage.put(STATE_KEY,state);
 return privateStatus(state);
}
