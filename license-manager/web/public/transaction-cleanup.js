export function transactionCleanup({api,reload,status,invalidate}){
 let rows=[],working=false,loading=false;const chosen=new Map();
 const body=document.querySelector('#transaction-body'),bar=document.createElement('div');bar.className='test-cleanup-controls';
 const all=document.createElement('button'),clear=document.createElement('button'),remove=document.createElement('button'),count=document.createElement('span');
 for(const b of [all,clear,remove])b.type='button';all.textContent='Select all shown';clear.textContent='Clear selection';remove.textContent='Delete selected transactions';remove.className='danger';count.setAttribute('aria-live','polite');bar.append(all,clear,remove,count);body.closest('.table-wrap').before(bar);
 const th=document.createElement('th');th.textContent='Select';body.closest('table').querySelector('thead tr').prepend(th);
 function update(){count.textContent=chosen.size+' selected';all.disabled=working||loading||!rows.length;clear.disabled=working||loading||!chosen.size;remove.disabled=working||loading||!chosen.size;for(const box of body.querySelectorAll('[data-transaction-select]')){box.disabled=working||loading;box.checked=chosen.has(box.dataset.transactionSelect);}for(const id of ['transaction-search','transaction-refresh','transaction-more']){const e=document.getElementById(id);if(e)e.disabled=working||loading;}}
 all.onclick=()=>{for(const r of rows)chosen.set(r.entry_id,r);update();};clear.onclick=()=>{chosen.clear();update();};
 remove.onclick=async()=>{
  if(working||loading||!chosen.size)return;
  const selection=[...chosen.values()],names=selection.slice(0,12).map(r=>'• '+(r.transaction_id||'History entry')+' — '+r.license_id).join('\n')+(selection.length>12?'\n… and '+(selection.length-12)+' more':'');
  if(!confirm('Permanently delete '+selection.length+' selected transaction/history entries?\n\n'+names+'\n\nOnly these entries will be removed from Transaction History and excluded from P&L revenue totals. Their licenses, features, device activations and usage history remain unchanged. Other transactions for the same license stay. This does not refund payments, cancel subscriptions or delete Stripe records. This cannot be undone.'))return;
  working=true;update();let deleted=0,error='';const removed=[];
  try{for(let n=0;n<selection.length;n+=50){const batch=selection.slice(n,n+50);status('Deleting transactions: '+Math.min(n+50,selection.length)+' of '+selection.length+'…');const r=await api('delete-transactions',{ids:batch.map(r=>r.entry_id),confirm:'DELETE TRANSACTIONS'});deleted+=r.deleted;for(const r of batch){chosen.delete(r.entry_id);removed.push(r.entry_id);}}}
  catch(e){error=e.message;}
  finally{invalidate(removed);await reload();working=false;update();status((deleted?'Deleted '+deleted+' transaction/history entries. Licenses and usage history are unchanged. ':'')+(error?error+' Refresh the list before trying again.':deleted?'':'No transactions were deleted.'));}
 };
 return {
  isDeleting(){return working;},
  setLoading(value,reset=false){loading=value;if(reset)chosen.clear();update();},
  render(next){rows=next;const valid=new Set(rows.map(r=>r.entry_id));for(const id of chosen.keys())if(!valid.has(id))chosen.delete(id);for(const [n,tr]of [...body.children].entries()){if(!rows[n])continue;const td=document.createElement('td'),box=document.createElement('input');box.type='checkbox';box.dataset.transactionSelect=rows[n].entry_id;box.setAttribute('aria-label','Select transaction '+(rows[n].transaction_id||rows[n].entry_id)+' for '+rows[n].license_id);box.onchange=()=>{box.checked?chosen.set(rows[n].entry_id,rows[n]):chosen.delete(rows[n].entry_id);update();};td.append(box);tr.prepend(td);}update();}
 };
}
