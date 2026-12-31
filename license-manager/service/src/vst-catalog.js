// Draft catalog only. Canonical IDs confirmed by native project on 2026-12-31.
import {recordVstEntitlementChange,PurchaseConflict} from './purchase-ledger.js';
export const VST_PRODUCTS=[
 {id:'melodiverse-instruments',name:'Melodiverse Instruments',description:'Multi-tone MIDI instrument with sustain, expression and tone shaping.'},
 {id:'melodiverse-vocal-space',name:'Melodiverse Vocal Space',description:'Voice and audio presets with EQ, compression, reverb and delay.'},
 {id:'melodiverse-transcribe',name:'Melodiverse Capture & Transcribe',description:'Capture authorized local audio, save WAV or MP3, and prepare transcription.'},
 {id:'melodiverse-audio-to-midi',name:'Melodiverse Audio to MIDI',description:'Convert authorized audio to editable MIDI timing, duration and velocity.'}
].map(p=>({...p,status:'draft',price:null,checkout_enabled:false,download_enabled:false}));
export const vstProduct=id=>VST_PRODUCTS.find(p=>p.id===id);
export function draftFeed(id){return {schema_version:1,product_id:id,channel:'stable',available:false,version:null,artifacts:{},reason:'release_not_ready'};}
// The standard legacy response is byte-shape compatible: no extra properties
// unless an explicitly VST-aware client requests them. A draft grant is NOT an
// activation authorization; the release-eligible list is deliberately empty.
export async function vstLeaseFields(tx,kh,include){
 if(include!==true)return {};
 const record=await tx.get('vst-entitlements:'+kh);
 const allowed=VST_PRODUCTS.map(p=>p.id).filter(id=>Array.isArray(record?.enabled)&&record.enabled.includes(id));
 return {vst_products:allowed,vst_available_products:[]};
}
export async function vstEntitlements(storage,path,data,now){
 const kh=data.key_hash;
 if(typeof kh!=='string'||!/^[a-f0-9]{64}$/.test(kh))throw new TypeError('Select a saved license.');
 const name='vst-entitlements:'+kh;
 return storage.transaction(async tx=>{
  const policy=await tx.get('license:'+kh),register=await tx.get('owner-register:'+kh);
  if(!policy||!register||await tx.get('license-deleted:'+kh))throw new TypeError('Select an existing saved license.');
  const prev=await tx.get(name)||{revision:0,enabled:[]};
  if(path==='/admin/vst-entitlements')return {catalog:VST_PRODUCTS,...prev};
  if(!Number.isInteger(data.expected_revision)||data.expected_revision!==prev.revision)throw new PurchaseConflict('VST permissions changed. Reload before saving.');
  if(!Array.isArray(data.enabled)||new Set(data.enabled).size!==data.enabled.length||data.enabled.some(id=>!vstProduct(id)))throw new TypeError('Unknown or duplicate VST product.');
  const enabled=VST_PRODUCTS.map(p=>p.id).filter(id=>data.enabled.includes(id));
  if(JSON.stringify(enabled)===JSON.stringify(prev.enabled))return {catalog:VST_PRODUCTS,...prev,changed:false};
  const revision=prev.revision+1;
  const next={revision,enabled,updated_at:now};
  const names=ids=>ids.map(id=>vstProduct(id)?.name||id);
  const added=names(enabled.filter(id=>!prev.enabled.includes(id))),removed=names(prev.enabled.filter(id=>!enabled.includes(id)));
  const summary=[added.length?'VST enabled: '+added.join(', '):'',removed.length?'VST disabled: '+removed.join(', '):''].filter(Boolean).join('; ')+'. No payment recorded.';
  await recordVstEntitlementChange(tx,{...register.row,...Object.fromEntries(['base','lyrics','chords','melody','lessons'].map(f=>[f,policy.features.includes(f)]))},kh,register.revision,revision,enabled,summary,now);
  await tx.put(name,next);
  return {catalog:VST_PRODUCTS,...next,changed:true};
 });
}

