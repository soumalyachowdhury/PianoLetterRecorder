// Customer app bridge. All orders and licenses stay in commerce-sandbox-v1.
const BASE='https://piano-license-service.piano-lessons-84b215718d.workers.dev';
const valid=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(v);
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function appHttp(request,env,h){
 const path=new URL(request.url).pathname;
 if(path==='/commerce/app/catalog'&&request.method==='GET'){
  const stub=env.LICENSES.get(env.LICENSES.idFromName('commerce-sandbox-v1'));
  return stub.fetch('https://registry/commerce/app/catalog',{method:'POST',body:JSON.stringify({data:{}})});
 }
 if(path==='/purchase/return'&&request.method==='GET')return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Return to Piano Letter Recorder</title><main style="font:18px/1.7 system-ui;max-width:620px;margin:10vh auto;padding:24px"><h1>Return to Piano Letter Recorder</h1><p>This is a Stripe sandbox test. No real money is collected.</p><p>Return to the app’s License page and choose <strong>Check purchase</strong>. The app verifies payment with the server before offering your test license. A cancelled or incomplete checkout does not unlock features.</p><p>Your existing license and projects stay in place. You can close this page.</p></main>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}});
 const purchase=['/commerce/app/start','/commerce/app/status','/commerce/app/cancel'].includes(path);
 const activation=['/sandbox/activate','/sandbox/refresh','/sandbox/deactivate','/sandbox/usage'].includes(path);
 if(!purchase&&!activation)return null;
 const origin=request.headers.get('Origin');
 const origins=['capacitor://localhost','http://localhost','https://localhost',BASE];
 if(origin&&!origins.includes(origin))return json({error:'Origin not allowed'},403);
 const cors=origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{};
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST'}});
 if(request.method!=='POST')return json({error:'POST required'},405);
 if(Number(request.headers.get('Content-Length'))>16384)return json({error:'Request too large'},413);
 const raw=await request.text();if(new TextEncoder().encode(raw).length>16384)return json({error:'Request too large'},413);
 let data;try{data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw Error();}catch{return json({error:'JSON object required'},400);}
 const network=h.edgeNetwork(request);if(network)network.id=await h.hash('network-v1|'+env.SIGNING_KEY+'|'+network.ip);
 const bucket=await h.hash(request.headers.get('CF-Connecting-IP')||'unknown');
 data._appSandbox=activation;
 const stub=env.LICENSES.get(env.LICENSES.idFromName('commerce-sandbox-v1'));
 const response=await stub.fetch('https://registry'+(activation?path.slice(8):path),{method:'POST',body:JSON.stringify({data,network,bucket}),headers:{'Content-Type':'application/json'}});
 const headers=new Headers(response.headers);for(const [k,v]of Object.entries(cors))headers.set(k,v);
 return new Response(response.body,{status:response.status,headers});
}
export async function appRoute(storage,env,path,data,now,bucket,h){
 if(path==='/commerce/app/catalog')return json({environment:'sandbox',catalog:await h.sandboxPricing(storage),live_payments:false});
 if(!valid(data.installation,32)||!valid(data.client_token,64))throw new TypeError('Invalid app purchase request');
 if(path==='/commerce/app/start'){
  const orderId=(await h.hash(data.installation+data.client_token)).slice(0,32);
  const previous=await storage.get('app-order:'+orderId);
  const fingerprint=JSON.stringify([data.features,data.term,data.renew,!!data.upgrade,data.key_hash||'']);
  if(previous){if(previous.fingerprint!==fingerprint)return json({error:'Start a new purchase to change the selection'},409);return json({...previous.result,environment:'sandbox'});}
  const rateKey='app-rate:'+bucket+':'+Math.floor(now/3600);
  const permitted=await storage.transaction(async tx=>{const count=await tx.get(rateKey)||0;if(count>=20)return false;await tx.put(rateKey,count+1);return true;});
  if(!permitted)return json({error:'Sandbox checkout limit reached. Try again later.'},429);
  let upgrade=null;
  if(data.upgrade){
   if(!/^[a-f0-9]{64}$/.test(data.key_hash||''))throw new TypeError('Activate the test license before upgrading');
   const seat=await storage.get('seat:'+data.key_hash+':'+data.installation);
   if(!seat||!await h.equal(seat.secret_hash,await h.hash(String(data.activation_secret||''))))return json({error:'Test license ownership could not be verified'},403);
   const entries=await storage.list({prefix:'sandbox-license:',limit:1000});
   upgrade=[...entries.values()].find(x=>x.kh===data.key_hash)?.reference;
   if(!upgrade)throw new TypeError('Sandbox license not found');
  }
  // Prices, features, ownership and test-mode restrictions are checked server-side.
  const result=await h.start(storage,env,{features:data.features,term:data.term,renew:data.renew,upgrade,appReturn:true,appOrderId:orderId},now);
  await storage.put('app-order:'+result.order,{installation:data.installation,token_hash:await h.hash(data.client_token),session:result.session,created:now,last_check:0,upgrade:!!upgrade,fingerprint,result});
  return json({...result,environment:'sandbox'});
 }
 if(!['/commerce/app/status','/commerce/app/cancel'].includes(path)||!valid(data.order,32))throw new TypeError('Invalid purchase identifier');
 const key='app-order:'+data.order,access=await storage.get(key);
 if(!access||access.installation!==data.installation||!await h.equal(access.token_hash,await h.hash(data.client_token)))return json({error:'Purchase access denied'},403);
 if(now-access.created>7*86400)return json({state:'expired',environment:'sandbox'});
 let done=await storage.get('app-fulfilled:'+data.order);
 if(path==='/commerce/app/cancel'){
  if(done)return json({error:'Payment is already verified. Apply the purchased license instead.'},409);
  const session=await h.stripeCall(env,'checkout/sessions/'+access.session);
  if(session.status==='complete')return json({error:'Checkout completed. Check purchase before making any changes.'},409);
  if(session.status==='open')await h.stripeCall(env,'checkout/sessions/'+access.session+'/expire',new URLSearchParams(),'app-expire-'+data.order);
  await storage.put(key,{...access,last_check:now,last_state:'expired'});
  return json({state:'expired',environment:'sandbox'});
 }
 if(!done){
  if(now-access.last_check<4)return json({state:access.last_state||'pending',environment:'sandbox'});
  const session=await h.stripeCall(env,'checkout/sessions/'+access.session);
  if(session.status==='expired'){await storage.put(key,{...access,last_check:now,last_state:'expired'});return json({state:'expired',environment:'sandbox'});}
  if(session.status!=='complete'||session.payment_status!=='paid'){await storage.put(key,{...access,last_check:now,last_state:'pending'});return json({state:'pending',environment:'sandbox'});}
  done=await h.reconcile(storage,env,access.session,now);
  await storage.put('app-fulfilled:'+data.order,done);
 }
 const license=await storage.get('sandbox-license:'+done.reference);
 if(license?.deleted)return json({error:'This test license was deleted by the owner.'},410);
 if(!license)throw Error('Paid license is still being prepared');
 return json({state:'fulfilled',environment:'sandbox',license_key:license.license_key,license_id:license.license_id,features:license.features,expires_utc:license.expires_utc,upgrade:access.upgrade});
}
