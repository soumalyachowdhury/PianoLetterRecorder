import {VST_PRODUCTS} from './vst-products.js';
export const VST_TARGETS=['windows-x64','macos-arm64','macos-x64'];
const version=v=>{if(!/^\d+\.\d+\.\d+$/.test(v||''))throw new TypeError('VST release needs a numeric major.minor.patch version');return v.split('.').map(Number);};
const secure=u=>{try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password;}catch{return false;}};
function artifact(item,extension){
 if(!item||!secure(item.url)||!/^[-A-Za-z0-9_.]+$/.test(item.filename||'')||!item.filename.endsWith(extension)||!Number.isSafeInteger(item.bytes)||item.bytes<1000||item.bytes>2000000000||!/^[a-f0-9]{64}$/.test(item.sha256||''))throw new TypeError('VST artifact needs HTTPS, filename, signed size and SHA-256');
 return {url:item.url,filename:item.filename,bytes:item.bytes,sha256:item.sha256};
}
export function validateVstRelease(data){
 if(!Object.hasOwn(VST_PRODUCTS,data.product||''))throw new TypeError('Unknown VST product');version(data.version);
 const artifacts=Object.fromEntries(VST_TARGETS.map(target=>[target,artifact(data.artifacts?.[target],target==='windows-x64'?'.exe':'.zip')]));
 const documentation={help:artifact(data.documentation?.help,'.pdf'),video:artifact(data.documentation?.video,'.mp4')};
 for(const name of ['pluginval','ableton','reaper','mac_native'])if(data.validation?.[name]?.passed!==true||!secure(data.validation[name].report_url))throw new TypeError('Complete actual VST build and host validation before publishing: '+name);
 return {product:data.product,version:data.version,notes:String(data.notes||'').slice(0,4000),artifacts,documentation,validation:structuredClone(data.validation)};
}
export async function publishVstRelease(storage,data,now){
 const release=validateVstRelease(data);
 return storage.transaction(async tx=>{
  const key='vst-release:stable:'+release.product,previous=await tx.get(key);
  if(previous){const a=version(previous.version),b=version(release.version);let comparison=0;for(let i=0;i<3&&!comparison;i++)comparison=Math.sign(b[i]-a[i]);if(comparison<=0)throw new TypeError('Publish a newer VST version; existing releases stay unchanged');}
  await tx.put(key,{...release,published_at:now});return {published:true,product:release.product,version:release.version};
 });
}
