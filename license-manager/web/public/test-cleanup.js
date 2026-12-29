// Owner-only controls; the gateway and service independently enforce sandbox scope.
export function testCleanup({api,reload}){
 const chosen={licenses:new Set(),transactions:new Set()};let state=null,busy=false;
 function controls(kind,title,anchor){
  const row=document.createElement('div');row.className='test-cleanup-controls';
  const all=document.createElement('button'),clear=document.createElement('button'),remove=document.createElement('button'),count=document.createElement('span');
  all.type=clear.type=remove.type='button';all.textContent='Select all';clear.textContent='Clear selection';remove.textContent='Delete selected '+title;remove.className='danger';remove.disabled=true;count.setAttribute('aria-live','polite');
  row.append(all,clear,remove,count);anchor.before(row);
  all.onclick=()=>{for(const r of state?.[kind==='licenses'?'licenses':'payments']||[])chosen[kind].add(kind==='licenses'?r.reference:r.transaction);decorate();};
  clear.onclick=()=>{chosen[kind].clear();decorate();};
  remove.onclick=async()=>{
   const ids=[...chosen[kind]];if(busy||!ids.length)return;
   const extra=kind==='licenses'?' Their usage, sessions, device and network history will also be permanently removed. Test transactions stay until selected separately.':' Test licenses and their usage remain active.';
   if(!confirm('Delete '+ids.length+' selected test '+kind+'?'+extra+' This cannot be undone. Production records are unaffected. This does not cancel Stripe subscriptions or issue refunds.'))return;
   busy=true;update();const status=document.querySelector('#sandbox-status');let deleted=0,usage=0;
   try{for(let n=0;n<ids.length;n+=50){status.textContent='Deleting test '+kind+': '+Math.min(n+50,ids.length)+' of '+ids.length+'…';const r=await api('sandbox-delete',{kind,ids:ids.slice(n,n+50),confirm:'DELETE TEST DATA'});deleted+=r.deleted;usage+=r.usage_records_deleted||0;}chosen[kind].clear();await reload();status.textContent='Deleted '+deleted+' test '+kind+(kind==='licenses'?' and '+usage+' usage/history records.':'.')+' Production records are unchanged.';}
   catch(e){status.textContent=e.message+' Refresh to see which test records remain.';}
   finally{busy=false;update();}
  };
  return {all,clear,remove,count};
 }
 const licenseHost=document.querySelector('#sandbox-licenses'),ledger=document.querySelector('#sandbox-ledger');
 const licenseControls=controls('licenses','licenses',licenseHost),transactionControls=controls('transactions','transactions',ledger.closest('.table-wrap'));
 const header=ledger.closest('table').querySelector('thead tr');const selectHeader=document.createElement('th');selectHeader.textContent='Select';header.prepend(selectHeader);
 function update(){for(const [kind,c]of Object.entries({licenses:licenseControls,transactions:transactionControls})){c.count.textContent=chosen[kind].size+' selected';c.all.disabled=busy||!state;c.clear.disabled=busy||!chosen[kind].size;c.remove.disabled=busy||!chosen[kind].size;}for(const e of document.querySelectorAll('[data-test-select]'))e.disabled=busy;}
 function check(kind,id){const box=document.createElement('input');box.type='checkbox';box.dataset.testSelect=kind;box.checked=chosen[kind].has(id);box.setAttribute('aria-label','Select test '+kind.slice(0,-1)+' '+id);box.onchange=()=>{box.checked?chosen[kind].add(id):chosen[kind].delete(id);update();};return box;}
 function decorate(){
  if(!state)return;
  for(const [kind,rows]of [['licenses',state.licenses],['transactions',state.payments]]){const valid=new Set(rows.map(r=>kind==='licenses'?r.reference:r.transaction));for(const id of chosen[kind])if(!valid.has(id))chosen[kind].delete(id);}
  [...ledger.children].forEach((tr,n)=>{tr.querySelector('.test-select-cell')?.remove();const p=state.payments[n];if(!p)return;const td=document.createElement('td');td.className='test-select-cell';td.append(check('transactions',p.transaction));tr.prepend(td);});
  [...licenseHost.children].forEach((row,n)=>{row.querySelector('[data-test-select]')?.remove();const l=state.licenses[n];if(!l)return;row.classList.add('test-license-row');row.prepend(check('licenses',l.reference));});
  update();
 }
 return {render(next){state=next;decorate();}};
}
