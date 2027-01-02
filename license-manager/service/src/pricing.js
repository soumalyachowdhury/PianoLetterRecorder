import {VST_PRODUCTS} from './vst-products.js';
export const FEATURE_KEYS=['base','lyrics','chords','melody','lessons'];
export const TERMS=['monthly','yearly','lifetime'];
const KEY='commerce:pricing:v1';
export const emptyCatalog=()=>({currency:'USD',revision:0,prices:Object.fromEntries(FEATURE_KEYS.map(f=>[f,Object.fromEntries(TERMS.map(t=>[t,null]))])),checkoutEnabled:false});
export async function readPricing(storage){return await storage.get(KEY)||emptyCatalog();}
export async function savePricing(storage,data){
 if(!Number.isSafeInteger(data.revision)||data.currency!=='USD'||!data.prices||Object.keys(data.prices).length!==5)throw new TypeError('Provide the current USD pricing grid');
 const prices={};
 for(const f of FEATURE_KEYS){
  const row=data.prices[f];
  if(!row||Object.keys(row).length!==3)throw new TypeError('Every feature needs three price fields');
  prices[f]={};
  for(const t of TERMS){const n=row[t];if(n!==null&&(!Number.isSafeInteger(n)||n<0||n>10000000))throw new TypeError('Enter USD prices from $0 to $100,000 or leave blank');prices[f][t]=n;}
 }
 return storage.transaction(async tx=>{
  const old=await readPricing(tx);if(old.revision!==data.revision)throw new TypeError('Pricing changed. Reload before saving.');
  const next={currency:'USD',revision:old.revision+1,prices,checkoutEnabled:false};
  await tx.put(KEY,next);return next;
 });
}

const VST_KEY='commerce:vst-pricing:v1';
const vstIds=Object.keys(VST_PRODUCTS);
const masterId='melodiverse-master-mic';
const masterDefaults=()=>({monthly:100,yearly:1000,lifetime:2000});
export const emptyVstCatalog=()=>({currency:'USD',revision:0,prices:Object.fromEntries(vstIds.map(id=>[id,id===masterId?masterDefaults():Object.fromEntries(TERMS.map(t=>[t,null]))])),checkoutEnabled:false});
export async function readVstPricing(storage){
 const saved=await storage.get(VST_KEY);
 if(!saved)return emptyVstCatalog();
 if(!saved.prices||typeof saved.prices!=='object'||Array.isArray(saved.prices))throw new TypeError('Invalid VST price catalog');
 return Object.hasOwn(saved.prices,masterId)?saved:{...saved,prices:{...saved.prices,[masterId]:masterDefaults()}};
}
export async function saveVstPricing(storage,data){
 if(!Number.isSafeInteger(data.revision)||data.currency!=='USD'||!data.prices||Object.keys(data.prices).length!==vstIds.length)throw new TypeError('Provide all current VST prices in USD');
 const prices={};
 for(const id of vstIds){
  const row=data.prices[id];if(!row||Object.keys(row).length!==3)throw new TypeError('Every VST requires three price fields');
  prices[id]={};
  for(const term of TERMS){const n=row[term];if(n!==null&&(!Number.isSafeInteger(n)||n<1||n>10000000))throw new TypeError('Leave blank or enter a positive USD price');prices[id][term]=n;}
 }
 return storage.transaction(async tx=>{
  const old=await readVstPricing(tx);if(old.revision!==data.revision)throw new TypeError('VST prices changed. Reload before saving.');
  const next={currency:'USD',revision:old.revision+1,prices,checkoutEnabled:false};await tx.put(VST_KEY,next);return next;
 });
}

