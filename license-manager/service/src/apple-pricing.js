import {appleToken} from './testflight-watch.js';
import {readPricing} from './pricing.js';
export const APPLE_PRICES_KEY='commerce:apple-prices:v1';
export const APPLE_FEATURES=['base','lessons']; // Do not sell unimplemented desktop add-ons on iOS.
export const appleProductId=(feature,term)=>'com.pianoletterrecorder.mobile.'+feature+'.'+term;
const rel=(type,id)=>({data:{type,id}});
const payload=(type,attributes,relationships)=>({data:{type,attributes,relationships}});
const cents=price=>/^\d+(\.\d{1,2})?$/.test(String(price))?Math.round(Number(price)*100):null;
export async function syncApplePrices(storage,env,data,{fetcher=fetch,sign=appleToken,now=Math.floor(Date.now()/1000)}={}){
 const catalog=await readPricing(storage);
 if(data.revision!==catalog.revision)throw new TypeError('Prices changed. Reload the saved catalog before publishing to Apple.');
 if(catalog.currency!=='USD')throw new TypeError('Apple publishing currently needs the USD catalog.');
 const result={revision:catalog.revision,currency:'USD',territory:'USA',updated_at:now,rows:[],note:'USD prices target the US storefront. Apple controls propagation, review and regional availability. Existing subscribers keep their current price. Only implemented mobile features are published.'};
 const token=await sign(env,now);
 async function api(path,body){
  if(!/^\/v[12]\//.test(path))throw Error('Invalid Apple resource');
  const r=await fetcher('https://api.appstoreconnect.apple.com'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
  if(!r.ok){let detail='Check agreements, metadata and permissions in App Store Connect.';try{const body=await r.json();detail=(body.errors||[]).map(e=>e.detail||e.title||e.code).join(' ').slice(0,360)||detail;}catch{}const e=Error('Apple ('+r.status+'): '+detail);e.status=r.status;throw e;}
  const text=await r.text();return text?JSON.parse(text):{};
 }
 const app=encodeURIComponent(env.ASC_APP_ID);
 const products=(await api('/v1/apps/'+app+'/inAppPurchasesV2?limit=200')).data||[];
 const groups=(await api('/v1/apps/'+app+'/subscriptionGroups?limit=200')).data||[];
 for(const feature of Object.keys(catalog.prices)){
  if(!APPLE_FEATURES.includes(feature)){result.rows.push({feature,state:'not-offered',message:'Desktop-only feature; not offered for sale in the current iPhone app.'});continue;}
  const name=feature==='base'?'Basic Studio':'Local MIDI Comparison';
  let group=groups.find(g=>g.attributes.referenceName==='Piano '+feature);
  let subscriptions=[];
  if(group)subscriptions=(await api('/v1/subscriptionGroups/'+group.id+'/subscriptions?limit=200')).data||[];
  for(const term of ['monthly','yearly','lifetime']){
   const amount=catalog.prices[feature][term],productId=appleProductId(feature,term);
   if(amount===null){result.rows.push({feature,term,productId,state:'not-offered'});continue;}
   if(!Number.isSafeInteger(amount)||amount<=0){result.rows.push({feature,term,productId,state:'needs-price',message:'Apple paid products require a positive price.'});continue;}
   try{
    let product;
    if(term==='lifetime'){
     product=products.find(p=>p.attributes.productId===productId);
     if(!product){product=(await api('/v2/inAppPurchases',payload('inAppPurchases',{name:name+' - Lifetime',productId,inAppPurchaseType:'NON_CONSUMABLE'}, {app:rel('apps',env.ASC_APP_ID)}))).data;products.push(product);}
     const localized=(await api('/v2/inAppPurchases/'+product.id+'/inAppPurchaseLocalizations')).data||[];
     if(!localized.some(l=>l.attributes.locale==='en-US'))await api('/v1/inAppPurchaseLocalizations',payload('inAppPurchaseLocalizations',{name:(feature==='base'?'Basic Studio':'MIDI Comparison')+' Lifetime',locale:'en-US',description:feature==='base'?'Lifetime access to recording, projects and exports.':'Local MIDI comparison. Basic Studio required.'},{inAppPurchaseV2:rel('inAppPurchases',product.id)}));
    }else{
     if(!group){group=(await api('/v1/subscriptionGroups',payload('subscriptionGroups',{referenceName:'Piano '+feature},{app:rel('apps',env.ASC_APP_ID)}))).data;groups.push(group);await api('/v1/subscriptionGroupLocalizations',payload('subscriptionGroupLocalizations',{name,locale:'en-US'},{subscriptionGroup:rel('subscriptionGroups',group.id)}));}
     product=subscriptions.find(p=>p.attributes.productId===productId);
     if(!product){product=(await api('/v1/subscriptions',payload('subscriptions',{name:name+' - '+term,productId,subscriptionPeriod:term==='monthly'?'ONE_MONTH':'ONE_YEAR',groupLevel:1},{group:rel('subscriptionGroups',group.id)}))).data;subscriptions.push(product);}
     const localized=(await api('/v1/subscriptions/'+product.id+'/subscriptionLocalizations')).data||[];
     if(!localized.some(l=>l.attributes.locale==='en-US'))await api('/v1/subscriptionLocalizations',payload('subscriptionLocalizations',{name:(feature==='base'?'Basic Studio':'MIDI Comparison')+' '+(term==='monthly'?'Monthly':'Yearly'),locale:'en-US',description:feature==='base'?'MIDI recording, rhythm, voice and worksheet exports.':'Compare two local MIDI parts. Basic Studio required.'},{subscription:rel('subscriptions',product.id)}));
    }
    if(term!=='lifetime'){
     const plans=(await api('/v1/subscriptions/'+product.id+'/planAvailabilities')).data||[];
     if(!plans.some(p=>p.attributes.planType==='UPFRONT'))await api('/v1/subscriptionPlanAvailabilities',payload('subscriptionPlanAvailabilities',{planType:'UPFRONT',availableInNewTerritories:false},{subscription:rel('subscriptions',product.id),availableTerritories:{data:[{type:'territories',id:'USA'}]}}));
    }
    const points=(await api((term==='lifetime'?'/v2/inAppPurchases/':'/v1/subscriptions/')+product.id+'/pricePoints?filter[territory]=USA&limit=8000')).data||[];
    const point=points.find(p=>cents(p.attributes.customerPrice)===amount);
    if(!point){result.rows.push({feature,term,productId,state:'needs-price-point',requested_minor:amount,message:'Apple has no exact matching USD price point. No price was substituted.'});continue;}
    if(term==='lifetime'){
     await api('/v1/inAppPurchasePriceSchedules',{data:{type:'inAppPurchasePriceSchedules',relationships:{inAppPurchase:rel('inAppPurchases',product.id),baseTerritory:rel('territories','USA'),manualPrices:{data:[{type:'inAppPurchasePrices',id:'${price1}'}]}}},included:[{type:'inAppPurchasePrices',id:'${price1}',attributes:{startDate:null,endDate:null},relationships:{inAppPurchaseV2:rel('inAppPurchases',product.id),inAppPurchasePricePoint:rel('inAppPurchasePricePoints',point.id)}}]});
    }else await api('/v1/subscriptionPrices',payload('subscriptionPrices',{startDate:null,preserveCurrentPrice:true,planType:'UPFRONT'},{subscription:rel('subscriptions',product.id),territory:rel('territories','USA'),subscriptionPricePoint:rel('subscriptionPricePoints',point.id)}));
    result.rows.push({feature,term,productId,apple_id:product.id,state:'submitted',price_minor:amount,product_state:product.attributes.state||'DRAFT',message:'Price submitted to Apple. Review, metadata and regional availability may still be required.'});
   }catch(e){result.rows.push({feature,term,productId,state:'error',message:e.message});}
   await storage.put(APPLE_PRICES_KEY,result);
  }
 }
 result.complete=result.rows.filter(r=>APPLE_FEATURES.includes(r.feature)).every(r=>['submitted','not-offered'].includes(r.state));
 await storage.put(APPLE_PRICES_KEY,result);
 return result;
}
