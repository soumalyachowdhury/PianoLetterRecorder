// Owner-only main register selection. No deletion happens without confirmation.
export function licenseCleanup({api,reload,lock,status,invalidate}){
 const chosen=new Map();let rows=[],working=false,locked=false;
 const host=document.querySelector('#license-list'),bar=document.createElement('div');bar.className='test-cleanup-controls';
 const all=document.createElement('button'),clear=document.createElement('button'),remove=document.createElement('button'),count=document.createElement('span');
 for(const b of [all,clear,remove])b.type='button';
 all.textContent='Select all shown';clear.textContent='Clear selection';remove.textContent='Delete selected licenses';remove.className='danger';count.setAttribute('aria-live','polite');
 bar.append(all,clear,remove,count);host.before(bar);
 function update(){count.textContent=chosen.size+' selected';all.disabled=working||locked||!rows.length;clear.disabled=working||locked||!chosen.size;remove.disabled=working||locked||!chosen.size;for(const box of host.querySelectorAll('[data-license-select]'))box.disabled=working||locked;}
 all.onclick=()=>{for(const r of rows)chosen.set(r._key_hash,r);decorate();};clear.onclick=()=>{chosen.clear();decorate();};
 function decorate(){for(const box of host.querySelectorAll('[data-license-select]'))box.checked=chosen.has(box.dataset.licenseSelect);update();}
 remove.onclick=async()=>{
  if(working||locked||!chosen.size)return;
  const selected=[...chosen.values()];
  const names=selected.slice(0,12).map(r=>'• '+r.license_id).join('\n')+(selected.length>12?'\n… and '+(selected.length-12)+' more':'');
  if(!confirm('Permanently delete '+selected.length+' selected licenses?\n\n'+names+'\n\nTheir usage, sessions, device activations and network history will also be deleted. They can no longer activate or refresh. Offline access may continue until its existing lease expires. Payment history stays; this does not refund payments or cancel subscriptions. This cannot be undone.'))return;
  working=true;lock(true);update();let deleted=0,history=0,error='';const removed=[];
  try{for(let n=0;n<selected.length;n+=50){const batch=selected.slice(n,n+50);status('Deleting selected licenses: '+Math.min(n+50,selected.length)+' of '+selected.length+'…');const r=await api('delete-licenses',{licenses:batch.map(x=>({key_hash:x._key_hash,license_id:x.license_id,revision:x._cloud_revision})),confirm:'DELETE LICENSES AND USAGE'});deleted+=r.deleted;history+=r.usage_records_deleted;for(const x of batch){chosen.delete(x._key_hash);removed.push(x._key_hash);}}}
  catch(e){error=e.message;}
  finally{invalidate(removed);lock(false);await reload();working=false;update();status((deleted?'Deleted '+deleted+' licenses and '+history+' usage/history records. Payment history was kept. ':'')+(error?error+' Reloaded the list; any remaining selection has not been deleted.':deleted?'':'No licenses were deleted.'));}
 };
 return {
  render(visible,allRows){rows=visible;const valid=new Map(allRows.map(r=>[r._key_hash,r]));for(const [id,r]of chosen)if(!valid.has(id))chosen.delete(id);else if(valid.get(id)._cloud_revision!==r._cloud_revision)chosen.delete(id);decorate();},
  checkbox(r){const box=document.createElement('input');box.type='checkbox';box.dataset.licenseSelect=r._key_hash;box.checked=chosen.has(r._key_hash);box.disabled=locked||working;box.setAttribute('aria-label','Select license '+r.license_id);box.onchange=()=>{box.checked?chosen.set(r._key_hash,r):chosen.delete(r._key_hash);update();};return box;},
  setBusy(value){locked=value;update();}
 };
}
