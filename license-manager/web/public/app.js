const portalBase=location.pathname.startsWith('/my-melodiverse/tools/')?'/my-melodiverse/tools':'';
import {adminDashboard} from './admin-dashboard.js';
import {transactionCleanup} from './transaction-cleanup.js';
import {licenseCleanup} from './license-cleanup.js';
import {testCleanup} from './test-cleanup.js';
const $=s=>document.querySelector(s),form=$('#editor');
const FEATURES={base:'Base · instruments, rhythm, voice & exports',lyrics:'Lyrics · words / Roman text',chords:'Chords · basic chord transcription',melody:'Melody · musical note transcription',lessons:'Lessons · partner exchange & comparison'};
const VST_PRODUCTS={'melodiverse-instruments':'Melodiverse Instruments','melodiverse-vocal-space':'Melodiverse Vocal Space','melodiverse-transcribe':'Melodiverse Capture & Transcribe','melodiverse-audio-to-midi':'Melodiverse Audio to MIDI'};
const HELP={
 method:['Choose one limit method','Registered public IPs counts internet connections. Multiple devices on the same Wi-Fi can share one IP; VPNs, travel and ISP changes may add addresses. Registered slots remain until released.\n\nActive installations (legacy) counts activated saved installation IDs at once. Deactivation frees a slot. Shared public demos bypass the legacy active cap.\n\nOnly the selected method applies. The lifetime allowance below is separate. Lowering a limit does not delete existing registrations.'],
 lifetime:['Lifetime installations / restores','The total distinct saved installation IDs allowed over this license’s lifetime. Reinstalling or restoring without the saved ID counts again. Normal updates preserving the ID do not. Deactivation does not reset the lifetime count.\n\n0 means unlimited. For example: 2 public IPs and lifetime 5 allows up to 5 distinct installation IDs across 2 registered internet connections.'],
 features:['Upgrade included features','Tick any combination of features. To upgrade, select the existing license and enable additional features, then Update existing license. Its key, installations and history stay in place. Unticking removes access on the next refresh.\n\nCustomers click Refresh license in the app; no reinstall or replacement key is needed. Cached offline access may continue until its signed lease expires.'],
 general:['Using Melodiverse Accountant','TABS: PN License Management edits your current licenses; Transaction History keeps original purchase and feature snapshots. Search history by email, name, license, transaction, date or feature. New paid upgrades need their new transaction ID. Payment records are metadata, not gateway verification. Each saved purchase, upgrade, renewal or reinstatement has its own history entry. The Reason column explains the change. Tick entries and choose Delete selected transactions to remove only those history entries; licenses and usage stay unchanged.\n\nUPGRADE: select a license on the left. Its ID and key remain fixed. Change features, limits or expiry, then Update existing license. This saves the same cloud register row and publishes its policy together.\n\nCREATE: choose Create new license to generate a separate key. Choose its features and limits, then Create and publish license.\n\nDELETE: tick licenses in the main list, or Select all shown, then Delete selected licenses. The confirmation lists the selected licenses. Their usage, sessions, activations and network history are removed too. Existing offline access can last until its lease expires. Payment history stays; deleting does not cancel subscriptions or refund payments.\n\nACCESS & USAGE: opens a searchable list. Group by license, city/town, region, country or IP. Select a row for request totals and network slots. Location is approximate and optional. Request counts are not app openings.\n\nCLOUD STORAGE: your private register is stored in the existing Cloudflare license service. Data and owner tokens are not stored in GitHub. If another manager changes a row, reload before saving rather than silently overwriting it.\n\nADMIN USERS: the primary owner can invite managers, reset their passwords and deactivate their access. Invitations expire in 48 hours and let the recipient set their own password. The primary owner cannot be removed or deactivated. Both admin addresses share one application and update together automatically. Managers can change licenses, transactions and prices, and view P&L, but cannot manage users or expenses.\n\nP&L: choose month, calendar quarter, year to date or since inception. Revenue uses recorded payment metadata, not independent gateway verification. The owner enters subscription/infrastructure expenses manually. Paid and due costs are separate; totals stay separate by currency. Customer totals group current license emails; missing historical creation dates remain unknown.\n\nSign out when finished on a shared computer.']
};
let policies=[],register=[],selected=null,operation='update',busy=false,usageRows=[],reports=new Map(),loadId=0;
function status(text){$('#status').textContent=text;}
function text(tag,value){const e=document.createElement(tag);e.textContent=String(value??'');return e;}
function field(name){return form.elements.namedItem(name);}
function utc(v){return v?new Date(v*1000).toISOString().replace('T',' ').replace('.000Z',' UTC'):'Not recorded';}
async function api(path,data={},signal){const response=await fetch(portalBase+'/api/'+path,{method:'POST',credentials:'same-origin',signal,headers:{'Content-Type':'application/json','X-PN-Request':'owner-ui'},body:JSON.stringify(data)});let value;try{value=await response.json();}catch{throw Error('Sign-in expired or service unavailable. Reload this page; no changes were confirmed.');}if(!response.ok)throw Error(value.error||'Request failed');return value;}
const mainCleanup=licenseCleanup({api,reload:load,lock:setBusy,status,invalidate(removed){loadId++;const ids=new Set(removed);register=register.filter(r=>!ids.has(r._key_hash));policies=policies.filter(r=>!ids.has(r.key_hash));reports.clear();usageRows=[];renderUsage();$('#usage-detail').textContent='';$('#networks').replaceChildren();$('#refresh-usage').disabled=false;if(ids.has(selected?._key_hash)){selected=null;newRow();}else list();}});
for(const [name,label]of Object.entries(FEATURES)){const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.name=name;l.append(i,document.createTextNode(' '+label));$('#features').append(l);}
const vstFieldset=document.createElement('fieldset');vstFieldset.id='vst-products';const vstLegend=document.createElement('legend');vstLegend.textContent='VST products · enable individually on this license';vstFieldset.append(vstLegend);for(const [id,label]of Object.entries(VST_PRODUCTS)){const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.name='vst_product';i.value=id;l.append(i,document.createTextNode(' '+label));vstFieldset.append(l);}$('#features').after(vstFieldset);
function setBusy(value){busy=value;mainCleanup.setBusy(value);for(const e of document.querySelectorAll('#editor input,#editor select,#editor textarea,#editor button,input[name=operation],#refresh,#license-search'))e.disabled=value;if(!value)mode();}
function mode(){const ip=field('limit_mode').value==='public_ips';$('#ip-cap').hidden=!ip;$('#installation-cap').hidden=ip;field('max_public_ips').disabled=!ip||busy;field('max_devices').disabled=ip||busy;}
function merged(r){const p=policies.find(p=>r._key_hash?p.key_hash===r._key_hash:p.license_id===r.license_id);if(!p)return r;return {...r,vst_products:p.vst_products??r.vst_products??[],status:p.status,expires_utc:p.expiry?new Date(p.expiry*1000).toISOString():'',max_devices:p.max_devices,limit_mode:p.limit_mode||'installations',max_public_ips:p.max_public_ips||2,max_activations:p.max_activations||0,...Object.fromEntries(Object.keys(FEATURES).map(f=>[f,p.features.includes(f)]))};}
function showRow(row){selected=structuredClone(row);operation='update';$('input[name=operation][value=update]').checked=true;fill(merged(row));$('#edit-title').textContent='Editing '+row.license_id;$('#save').textContent='Update existing license';list();}
function fill(row){for(const name of ['license_id','license_key','customer','status','max_devices','max_public_ips','max_activations','notes','email','amount_paid_minor','currency','paid_at','transaction_id','payment_provider','license_kind'])field(name).value=row[name]??'';field('expires_utc').value=row.expires_utc?new Date(row.expires_utc).toISOString().slice(0,19):'';field('license_kind').value=row.license_kind||'individual';field('paid_at').value=row.paid_at?new Date(row.paid_at).toISOString().slice(0,19):'';field('limit_mode').value=row.limit_mode||'public_ips';for(const f of Object.keys(FEATURES))field(f).checked=row[f]===true||['true','1','yes'].includes(String(row[f]).toLowerCase());for(const input of form.querySelectorAll('[name=vst_product]'))input.checked=(row.vst_products||[]).includes(input.value);mode();}
function newRow(){const bytes=crypto.getRandomValues(new Uint8Array(16)),key='PN-'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();selected=null;operation='create';fill({license_id:'PN-'+key.slice(3,11),license_key:key,status:'active',limit_mode:'public_ips',max_devices:2,max_public_ips:2,max_activations:0,base:true});$('#edit-title').textContent='Create a new license';$('#save').textContent='Create and publish license';list();}
function list(){const host=$('#license-list');host.replaceChildren();const visible=[];const query=$('#license-search').value.toLowerCase().trim();for(const r of register){if(![r.license_id,r.license_key,r.customer,r.email,r.transaction_id].some(v=>String(v||'').toLowerCase().includes(query)))continue;const b=text('button',r.license_id);b.className='license-item'+(r.license_key===selected?.license_key?' selected':'');b.type='button';const p=merged(r);b.append(text('small',(r.customer||'No customer label')+' · '+p.status),text('small',`${p.limit_mode==='public_ips'?'Public IPs':'Legacy installations'}: ${p.limit_mode==='public_ips'?p.max_public_ips:p.max_devices} · Lifetime: ${p.max_activations||'unlimited'}`));b.disabled=busy;b.addEventListener('click',()=>showRow(r));const row=document.createElement('div');row.className='license-select-row';row.append(mainCleanup.checkbox(r),b);host.append(row);visible.push(r);}mainCleanup.render(visible,register);if(!host.children.length)host.append(text('p','No matching saved licenses.'));}
async function load(){if(busy)return;setBusy(true);status('Loading cloud register and current policies…');try{policies=(await api('licenses')).licenses;const rows=[];let after;do{const page=await api('register',after?{after}:{});rows.push(...page.rows);after=page.next;}while(after);register=rows;const previous=selected?.license_key;if(register.length)showRow(register.find(r=>r.license_key===previous)||register[0]);else{$('input[name=operation][value=create]').checked=true;newRow();}status(`${register.length} private register licenses loaded. Select a row to upgrade its existing key.`);}catch(e){status(e.message);}finally{setBusy(false);list();}}
$('#editor').addEventListener('change',mode);$('#license-search').addEventListener('input',list);$('#refresh').addEventListener('click',load);
for(const e of document.querySelectorAll('input[name=operation]'))e.addEventListener('change',()=>{if(e.value==='create')newRow();else if(register.length)showRow(register[0]);else{e.checked=false;$('input[name=operation][value=create]').checked=true;status('No existing register license yet. Create one, or import the private register with the owner setup tool.');}});
form.addEventListener('submit',async event=>{event.preventDefault();if(busy)return;const row=selected?{...selected}:{};for(const n of ['license_id','license_key','customer','status','notes','email','currency','transaction_id','payment_provider','license_kind'])row[n]=field(n).value.trim();row.amount_paid_minor=field('amount_paid_minor').value===''?null:Number(field('amount_paid_minor').value);row.paid_at=field('paid_at').value?field('paid_at').value+'Z':'';row.expires_utc=field('expires_utc').value?field('expires_utc').value+'Z':'';row.limit_mode=field('limit_mode').value;for(const n of ['max_devices','max_public_ips','max_activations'])row[n]=Number(field(n).value);for(const f of Object.keys(FEATURES))row[f]=field(f).checked;row.vst_products=[...form.querySelectorAll('[name=vst_product]:checked')].map(input=>input.value);setBusy(true);list();status('Publishing the policy and cloud register together…');try{const result=await api('save',{row,operation,expected_revision:selected?._cloud_revision??null});if(result.transaction)transactionLoaded=false;const i=register.findIndex(r=>r.license_key===result.row.license_key);if(i<0)register.push(result.row);else register[i]=result.row;policies=policies.filter(p=>p.key_hash!==result.row._key_hash);policies.push({...result.row,key_hash:result.row._key_hash,expiry:result.row.expires_utc?Date.parse(result.row.expires_utc)/1000:null,features:Object.keys(FEATURES).filter(f=>result.row[f])});showRow(result.row);status('Saved and published '+result.row.license_id+'. The customer can click Refresh license to receive the change. The license key is unchanged for an update.'+(result.transaction?' A transaction history entry was saved.':''));}catch(e){status(e.message+' Your form has been kept; use Refresh to load the latest cloud values.');}finally{setBusy(false);list();}});
function help(name){const [title,body]=HELP[name];$('#help-title').textContent=title;$('#help-body').textContent=body;$('#help-dialog').showModal();}
$('#help').addEventListener('click',()=>help('general'));for(const e of document.querySelectorAll('[data-help]'))e.addEventListener('click',()=>help(e.dataset.help));$('#close-help').addEventListener('click',()=>$('#help-dialog').close());
$('#access').addEventListener('click',()=>{$('#access-dialog').showModal();loadUsage();});$('#close-access').addEventListener('click',()=>{$('#access-dialog').close();loadId++;});$('#refresh-usage').addEventListener('click',loadUsage);
async function loadUsage(){const id=++loadId;$('#refresh-usage').disabled=true;$('#usage-status').textContent='Loading reports…';const rows=[],nextReports=new Map();try{for(let i=0;i<policies.length;i++){if(id!==loadId)return;const p=policies[i],local=register.find(r=>r._key_hash===p.key_hash);let after;do{const d=await api('usage',{key_hash:p.key_hash,...(after?{after}:{})});nextReports.set(p.key_hash,d);for(const r of d.installations){const n=r.networks?.at(-1)||r.last_license_network||{};rows.push({license_id:p.license_id,license_key:local?.license_key||'Not in register',customer:local?.customer||'',key_hash:p.key_hash,installation:r.installation,ip:n.ip||'Not shared',city:n.city||'Not shared',region:n.region||'',country:n.country||'',calls:(r.activation_count||0)+(r.refresh_count||0)+(r.deactivation_count||0),last:r.last_license_check,sessions:r.session_starts||0,used:r.last_used});}after=d.next;}while(after);$('#usage-status').textContent=`Loaded ${i+1} of ${policies.length} licenses…`;}if(id!==loadId)return;usageRows=rows;reports=nextReports;renderUsage();}catch(e){if(id===loadId)$('#usage-status').textContent=e.message;}finally{if(id===loadId)$('#refresh-usage').disabled=false;}}
function renderUsage(){const query=$('#usage-search').value.toLowerCase().split(/\s+/).filter(Boolean),key=$('#group').value,body=$('#usage-body');body.replaceChildren();const rows=usageRows.filter(r=>query.every(w=>Object.values(r).join(' ').toLowerCase().includes(w))).sort((a,b)=>String(a[key]||'Unavailable').localeCompare(String(b[key]||'Unavailable')));let group;for(const r of rows){const g=r[key]||'Unavailable';if(g!==group){const tr=document.createElement('tr'),td=text('td',g);td.colSpan=13;tr.className='group-row';tr.append(td);body.append(tr);group=g;}const tr=document.createElement('tr');for(const value of [r.license_id,r.license_key,r.installation,r.ip,r.city,r.region,r.country,r.calls,utc(r.last),r.sessions,utc(r.used)])tr.append(text('td',value));tr.addEventListener('click',()=>usageDetail(r));body.append(tr);}const total=[...reports.values()].reduce((s,d)=>s+(d.requests?.count||0),0);$('#usage-status').textContent=`${rows.length} of ${usageRows.length} installation rows. ${reports.size} loaded licenses; ${total} total licensing requests across all loaded licenses. Click a row for its totals and last request time.`;}
function usageDetail(row){const d=reports.get(row.key_hash),c=d.requests||{};$('#usage-detail').textContent=`${row.license_id} · Requests: ${c.count||0} (activate ${c.activate||0}, refresh ${c.refresh||0}, deactivate ${c.deactivate||0}) · Last request: ${utc(c.last_seen)} · Counting since: ${utc(c.first_seen)}.`;const host=$('#networks');host.replaceChildren();for(const n of d.registered_networks){const line=text('div',`${n.ip||'Not disclosed / expired'} · ${n.city||'Location not shared'} ${n.country||''} · First: ${utc(n.first_seen)} · Last: ${utc(n.last_seen)}`),button=text('button','Release this network');button.addEventListener('click',async()=>{if(!confirm('Release this registered network slot? It may register again on its next check. Lifetime history stays.'))return;button.disabled=true;try{await api('release-network',{key_hash:row.key_hash,network_id:n.id});await loadUsage();host.replaceChildren();$('#usage-detail').textContent='Network slot released. Lifetime activation history is unchanged.';}catch(e){$('#usage-detail').textContent=e.message;button.disabled=false;}});line.append(button);host.append(line);}if(!host.children.length)host.append(text('p','No registered network slots.'));}
$('#usage-search').addEventListener('input',renderUsage);$('#group').addEventListener('change',renderUsage);

let currentRole='owner';const dashboard=adminDashboard({api,getRole:()=>currentRole});
let transactionRows=[],transactionNext=null,transactionGeneration=0,transactionBusy=false,transactionLoaded=false,transactionController=null,transactionTimer;
const tabNames=['licenses','transactions','pricing','sandbox','financials','users'];
function switchSection(name){
 if(!tabNames.includes(name))return;
 for(const id of tabNames){const active=id===name,tab=$('#'+id+'-tab');tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;$('#'+id+'-panel').hidden=!active;}
 $('#status').hidden=name!=='licenses';
 if(name==='transactions'&&!transactionLoaded)loadTransactions(true);
 if(name==='pricing'){if(!pricingCatalog)loadPricing();if(currentRole==='owner'&&!vstPricing)loadVstPricing();}
 if(name==='sandbox'&&!sandboxState)loadSandbox();
 if(name==='financials')dashboard.loadFinancials();if(name==='users')dashboard.loadUsers();
}
for(const id of tabNames){
 $('#'+id+'-tab').addEventListener('click',()=>switchSection(id));
 $('#'+id+'-tab').addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const target=e.key==='Home'?tabNames[0]:e.key==='End'?tabNames.at(-1):tabNames[(tabNames.indexOf(id)+(e.key==='ArrowLeft'?tabNames.length-1:1))%tabNames.length];switchSection(target);$('#'+target+'-tab').focus();}});
}
let pricingCatalog=null,pricingBusy=false;
const terms=['monthly','yearly','lifetime'];
function renderPricing(){
 const body=$('#pricing-body');body.replaceChildren();
 for(const [key,label] of Object.entries(FEATURES)){
  const tr=document.createElement('tr');tr.append(text('th',label));
  for(const term of terms){const td=document.createElement('td'),i=document.createElement('input');i.type='number';i.min='0';i.max='100000';i.step='0.01';i.name=key+'-'+term;i.setAttribute('aria-label',label+' '+term+' USD');const val=pricingCatalog.prices[key][term];i.value=val===null?'':(val/100).toFixed(2);i.placeholder='Not offered';td.append(i);tr.append(td);}
  body.append(tr);
 }
}
async function loadPricing(){
 if(pricingBusy)return;pricingBusy=true;$('#pricing-save').disabled=true;$('#pricing-status').textContent='Loading prices…';
 try{pricingCatalog=await api('pricing');renderPricing();$('#pricing-status').textContent='Loaded. Enter prices and publish when ready.';$('#pricing-save').disabled=false;}catch(e){$('#pricing-status').textContent=e.message;}finally{pricingBusy=false;}
}
$('#pricing-refresh').addEventListener('click',loadPricing);

let vstPricing=null,vstPriceBusy=false;
const VST_LABELS={'melodiverse-instruments':'Melodiverse Instruments','melodiverse-vocal-space':'Melodiverse Vocal Space','melodiverse-transcribe':'Melodiverse Capture & Transcribe','melodiverse-audio-to-midi':'Melodiverse Audio to MIDI'};
function renderVstPricing(){
 const body=$('#vst-pricing-body');body.replaceChildren();
 for(const [id,label] of Object.entries(VST_LABELS)){
  const row=document.createElement('tr');row.append(text('th',label));
  for(const term of terms){const td=document.createElement('td'),input=document.createElement('input');input.type='number';input.min='0.01';input.max='100000';input.step='0.01';input.name=id+'-'+term;input.setAttribute('aria-label',label+' '+term+' USD');const value=vstPricing.prices[id][term];input.value=value===null?'':(value/100).toFixed(2);input.placeholder='Unset';td.append(input);row.append(td);}body.append(row);
 }
}
async function loadVstPricing(){
 if(currentRole!=='owner'||vstPriceBusy)return;
 $('#vst-pricing-form').hidden=false;vstPriceBusy=true;$('#vst-pricing-save').disabled=true;$('#vst-pricing-status').textContent='Loading VST prices…';
 try{vstPricing=await api('vst-pricing');renderVstPricing();$('#vst-pricing-status').textContent='All blank prices are unset. No VST checkout is enabled.';$('#vst-pricing-save').disabled=false;}catch(e){$('#vst-pricing-status').textContent=e.message;}finally{vstPriceBusy=false;}
}
$('#vst-pricing-refresh').addEventListener('click',loadVstPricing);
$('#vst-pricing-form').addEventListener('submit',async e=>{
 e.preventDefault();if(vstPriceBusy||!vstPricing||currentRole!=='owner')return;
 const prices={};for(const id of Object.keys(VST_LABELS)){prices[id]={};for(const term of terms){const v=e.currentTarget.elements.namedItem(id+'-'+term).value;prices[id][term]=v===''?null:Math.round(Number(v)*100);}}
 vstPriceBusy=true;$('#vst-pricing-save').disabled=true;
 try{vstPricing=await api('vst-pricing-save',{currency:'USD',revision:vstPricing.revision,prices});renderVstPricing();$('#vst-pricing-status').textContent='Draft VST prices saved. Purchase and download availability are unchanged.';}catch(e){$('#vst-pricing-status').textContent=e.message;}finally{vstPriceBusy=false;$('#vst-pricing-save').disabled=false;}
});

const autoApple=document.createElement('input');autoApple.type='checkbox';autoApple.checked=true;autoApple.id='pricing-apple-auto';const autoAppleLabel=text('label',' Also publish saved prices to Apple');autoAppleLabel.prepend(autoApple);$('#pricing-save').before(autoAppleLabel);
const publishApple=text('button','Publish saved prices to Apple');publishApple.type='button';publishApple.title='Publish the saved USD prices for implemented iPhone features. Apple controls processing and review.';$('#pricing-refresh').after(publishApple);
const appleStatus=text('pre','Apple prices have not been checked.');appleStatus.setAttribute('aria-live','polite');$('#pricing-status').after(appleStatus);
function showApplePrices(data){appleStatus.textContent=(data.note||'Apple price publication status')+'\n'+(data.rows||[]).map(r=>[r.feature,r.term||'',r.state,r.message||''].join(' · ')).join('\n');}
publishApple.onclick=async()=>{if(pricingBusy)return;if(!pricingCatalog)await loadPricing();if(!pricingCatalog)return;pricingBusy=true;publishApple.disabled=true;$('#pricing-save').disabled=true;appleStatus.textContent='Publishing saved prices to Apple… Keep this page open.';try{showApplePrices(await api('apple-pricing-sync',{revision:pricingCatalog.revision}));}catch(e){appleStatus.textContent=e.message;try{showApplePrices(await api('apple-pricing'));}catch{}}finally{pricingBusy=false;publishApple.disabled=false;$('#pricing-save').disabled=false;}};
const refreshApple=text('button','Refresh Apple status');refreshApple.type='button';publishApple.after(refreshApple);refreshApple.onclick=async()=>{try{showApplePrices(await api('apple-pricing'));}catch(e){appleStatus.textContent=e.message;}};
const appleLink=text('a','Open App Store Connect');appleLink.href='https://appstoreconnect.apple.com/apps/6852974721/distribution';appleLink.target='_blank';appleLink.rel='noopener';publishApple.after(appleLink);

const editPrices=text('button','Edit prices');editPrices.type='button';editPrices.title='Change prices, then Save & publish prices';$('#pricing-refresh').before(editPrices);editPrices.onclick=async()=>{if(!pricingCatalog)await loadPricing();const first=$('#pricing-body input');if(first){first.focus();first.select();$('#pricing-status').textContent='Edit any amount below, then Save & publish prices. Existing purchases retain their recorded amounts.';}};
$('#pricing-form').addEventListener('submit',async e=>{
 e.preventDefault();if(pricingBusy||!pricingCatalog)return;
 const prices={};for(const key of Object.keys(FEATURES)){prices[key]={};for(const term of terms){const v=e.currentTarget.elements.namedItem(key+'-'+term).value;prices[key][term]=v===''?null:Math.round(Number(v)*100);}}
 pricingBusy=true;$('#pricing-save').disabled=true;$('#pricing-status').textContent='Publishing…';
 try{pricingCatalog=await api('pricing-save',{currency:'USD',revision:pricingCatalog.revision,prices});renderPricing();$('#pricing-status').textContent='Prices published to the customer page. Existing purchases are unchanged. Live payments remain disabled.';if(autoApple.checked){appleStatus.textContent='Publishing saved prices to Apple…';try{showApplePrices(await api('apple-pricing-sync',{revision:pricingCatalog.revision}));}catch(e){appleStatus.textContent='Website prices were saved. Apple publication needs attention: '+e.message;}}}catch(err){$('#pricing-status').textContent=err.message;}finally{pricingBusy=false;$('#pricing-save').disabled=false;}
});
const transactionCleanupControls=transactionCleanup({api,reload:()=>loadTransactions(true,true),status:value=>$('#transaction-status').textContent=value,invalidate(ids){const removed=new Set(ids);transactionRows=transactionRows.filter(r=>!removed.has(r.entry_id));renderTransactions();}});
const historyKinds={purchase:'Purchase',upgrade:'Purchase / upgrade',license_issued:'License issued',feature_change:'Feature change (no new payment)',reinstated:'License reinstated',renewal:'License renewed',expiry_change:'Expiry changed',revoked:'License revoked',status_change:'Status changed',payment:'Additional payment',imported_purchase:'Imported purchase metadata',imported_purchase_conflict:'Imported conflicting transaction ID'};
function legacyTransactionReason(row){return ({purchase:'License purchased.',upgrade:'Purchase / upgrade recorded; detailed earlier changes were not saved.',license_issued:'License created.',feature_change:'Included features changed; no new payment.',imported_purchase:'Imported latest saved purchase metadata.',imported_purchase_conflict:'Imported purchase with a conflicting transaction identifier.'})[row.kind]||historyKinds[row.kind]||'History entry';}
function transactionMoney(row){
 if(row.amount_paid_minor==null)return 'Not supplied';
 try{const formatter=new Intl.NumberFormat(undefined,{style:'currency',currency:row.currency});const digits=formatter.resolvedOptions().maximumFractionDigits;return formatter.format(row.amount_paid_minor/10**digits)+' '+row.currency;}catch{return String(row.amount_paid_minor)+' minor units '+(row.currency||'');}
}
function renderTransactions(){
 const body=$('#transaction-body');body.replaceChildren();
 for(const row of transactionRows){const tr=document.createElement('tr');for(const value of [row.paid_at?new Date(row.paid_at).toISOString().replace('T',' ').replace('.000Z',' UTC'):'Not supplied',row.customer||'Not supplied',row.email||'Not supplied',transactionMoney(row),row.transaction_id||'Not supplied',row.payment_provider||'Not supplied',row.license_id,[...row.features.map(f=>FEATURES[f]?.split(' · ')[0]||f),...(row.vst_products||[]).map(id=>VST_PRODUCTS[id]||id)].join(', '),row.summary||legacyTransactionReason(row),(historyKinds[row.kind]||row.kind)+(row.license_kind==='demo'?' · Demo':''),row.source==='imported_metadata'?'Imported (latest known snapshot)':row.source==='api'?'Backend API':'Manual entry',utc(row.recorded_at)])tr.append(text('td',value));body.append(tr);}
 if(!transactionRows.length){const tr=document.createElement('tr'),td=text('td','No matching transactions in the scanned history.');td.colSpan=13;tr.append(td);body.append(tr);}
 transactionCleanupControls.render(transactionRows);$('#transaction-more').hidden=!transactionNext;
}
async function loadTransactions(reset=true,force=false){
 if(transactionCleanupControls.isDeleting()&&!force)return;
 if(!reset&&transactionBusy)return;
 if(reset){transactionController?.abort();transactionRows=[];transactionNext=null;}transactionCleanupControls.setLoading(true,reset);if(reset)renderTransactions();
 const generation=++transactionGeneration;transactionController=new AbortController();transactionBusy=true;
 $('#transaction-refresh').disabled=true;$('#transaction-more').disabled=true;$('#transaction-status').textContent='Loading private transaction history…';
 try{const page=await api('transactions',{query:$('#transaction-search').value.trim(),...(!reset&&transactionNext?{after:transactionNext}:{})},transactionController.signal);
  if(generation!==transactionGeneration)return;
  const seen=new Set(transactionRows.map(r=>r.entry_id));transactionRows.push(...page.rows.filter(r=>!seen.has(r.entry_id)));transactionNext=page.next;transactionLoaded=true;renderTransactions();
  $('#transaction-status').textContent=transactionRows.length+' transaction records shown.'+(transactionNext?' Load older transactions to continue searching earlier history.':' End of currently saved history.')+(page.import_pending?' More existing purchase metadata remains to import; refresh history to continue.':'');
 }catch(e){if(generation===transactionGeneration&&e.name!=='AbortError')$('#transaction-status').textContent=e.message;}
 finally{if(generation===transactionGeneration){transactionBusy=false;transactionCleanupControls.setLoading(false);}}
}
$('#transaction-refresh').addEventListener('click',()=>loadTransactions(true));$('#transaction-more').addEventListener('click',()=>loadTransactions(false));
$('#transaction-search').addEventListener('input',()=>{clearTimeout(transactionTimer);transactionTimer=setTimeout(()=>loadTransactions(true),300);});

try{const r=await fetch(portalBase+'/api/me',{credentials:'same-origin'});if(!r.ok)throw Error('Owner sign-in required. Reload to sign in.');const me=await r.json();currentRole=me.role||'owner';dashboard.setRole(currentRole);$('#support-open').hidden=currentRole!=='owner';if(currentRole!=='owner')for(const name of ['users','sandbox']){const n=tabNames.indexOf(name);if(n>=0)tabNames.splice(n,1);}$('#identity').textContent=me.email+' · '+(currentRole==='owner'?'Primary owner':'Manager');await load();}catch(e){status(e.message);$('#save').disabled=true;}




let sandboxState=null,sandboxBusy=false;const sandboxForm=$('#sandbox-form');
const cleanupControls=testCleanup({api,reload:loadSandbox});
const sandboxCurrency=n=>n==null?'Not offered':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
for(const [key,label]of Object.entries(FEATURES)){const l=text('label',label),i=document.createElement('input');i.type='checkbox';i.name='sandbox-feature';i.value=key;i.checked=key==='base';l.prepend(i);$('#sandbox-features').append(l);}
function sandboxSelection(){return [...sandboxForm.querySelectorAll('input[name="sandbox-feature"]:checked')].map(i=>i.value);}
function sandboxOptions(reset=false){
 const existing=sandboxState?.licenses.find(x=>x.reference===$('#sandbox-upgrade').value);
 if(existing){$('#sandbox-term').value='lifetime';$('#sandbox-term').disabled=true;$('#sandbox-renew').checked=false;}else $('#sandbox-term').disabled=false;
 const term=$('#sandbox-term').value;$('#sandbox-renew').disabled=term==='lifetime';if(term==='lifetime')$('#sandbox-renew').checked=false;
 for(const i of sandboxForm.querySelectorAll('input[name="sandbox-feature"]')){i.disabled=existing?existing.features.includes(i.value):i.value==='base';if(i.disabled)i.checked=!existing;else if(reset)i.checked=false;}
 const chosen=sandboxSelection(),prices=chosen.map(f=>sandboxState?.catalog.prices[f][term]);const total=prices.every(n=>Number.isSafeInteger(n))?prices.reduce((a,b)=>a+b,0):null;
 $('#sandbox-total').textContent='Test subtotal before tax: '+sandboxCurrency(total)+($('#sandbox-renew').checked?' · renews '+term:'');$('#sandbox-start').disabled=sandboxBusy||!sandboxState?.ready||!sandboxState?.webhookConfigured||!chosen.length||total===null||total<50;
}
function renderSandbox(){
 const prior=$('#sandbox-upgrade').value,select=$('#sandbox-upgrade');select.replaceChildren(new Option('New test license',''));for(const l of sandboxState.licenses.filter(l=>l.term==='lifetime'))select.append(new Option(l.license_id+' · lifetime',l.reference));if([...select.options].some(o=>o.value===prior))select.value=prior;
 const prices=$('#sandbox-prices');prices.replaceChildren();for(const [k,label]of Object.entries(FEATURES)){const tr=document.createElement('tr');tr.append(text('th',label));for(const t of terms)tr.append(text('td',sandboxCurrency(sandboxState.catalog.prices[k][t])));prices.append(tr);}
 const ledger=$('#sandbox-ledger');ledger.replaceChildren();for(const p of sandboxState.payments){const r=sandboxState.receipts.find(x=>x.transaction===p.transaction);const tr=document.createElement('tr');for(const v of [p.transaction,p.license,sandboxCurrency(p.amount),p.features.join(', '),r?.buyer||'Pending',r?.owner||'Pending'])tr.append(text('td',v));ledger.append(tr);}
 const licenses=$('#sandbox-licenses');licenses.replaceChildren();for(const l of sandboxState.licenses){const p=text('p',l.license_id+' · '+l.features.join(', ')+' · '+(l.expires_utc||'Lifetime')+' · '+l.license_key+' (sandbox only)');licenses.append(p);}
 cleanupControls.render(sandboxState);
 $('#sandbox-status').textContent='Stripe key: '+(sandboxState.ready?'configured':'not configured')+' · webhook: '+(sandboxState.webhookConfigured?'configured':'not configured')+' · mail: '+(sandboxState.mailConfigured?'configured':'not configured')+' · '+sandboxState.payments.length+' test payment(s).';sandboxOptions();
}
async function loadSandbox(){
 if(sandboxBusy)return;sandboxBusy=true;$('#sandbox-status').textContent='Loading isolated sandbox…';
 try{sandboxState=await api('sandbox-state');renderSandbox();}catch(e){$('#sandbox-status').textContent=e.message;}finally{sandboxBusy=false;if(sandboxState)sandboxOptions();}
}
$('#sandbox-refresh').addEventListener('click',loadSandbox);$('#sandbox-upgrade').addEventListener('change',()=>sandboxOptions(true));sandboxForm.addEventListener('change',()=>sandboxOptions());
sandboxForm.addEventListener('submit',async e=>{e.preventDefault();if(sandboxBusy||!sandboxState)return;sandboxBusy=true;sandboxOptions();$('#sandbox-status').textContent='Creating secure TEST Checkout…';
 try{const r=await api('sandbox-start',{features:sandboxSelection(),term:$('#sandbox-term').value,renew:$('#sandbox-renew').checked,upgrade:$('#sandbox-upgrade').value||null});const u=new URL(r.url);if(u.origin!=='https://checkout.stripe.com')throw Error('Invalid checkout address');if(window.top!==window)window.top.location.assign(u.href);else location.assign(u.href);}catch(e){$('#sandbox-status').textContent=e.message;sandboxBusy=false;sandboxOptions();}
});
const returnedSession=new URLSearchParams(location.search).get('sandbox_session');
if(returnedSession){$('#sandbox-reconcile').hidden=false;$('#sandbox-reconcile-status').textContent='Returned from Stripe. A signed event or server verification must confirm payment.';$('#sandbox-reconcile').addEventListener('click',async()=>{try{await api('sandbox-reconcile',{session:returnedSession});$('#sandbox-reconcile-status').textContent='Stripe confirmed payment. Isolated license and ledger updated.';await loadSandbox();}catch(e){$('#sandbox-reconcile-status').textContent=e.message;}});
}
if(location.hash==='#sandbox'||returnedSession)switchSection('sandbox');
else if(['#pricing','#transactions','#financials','#users'].includes(location.hash)&&tabNames.includes(location.hash.slice(1)))switchSection(location.hash.slice(1));


let freeChallenge=null,freeBusy=false;
async function freeTestAction(action){
 if(freeBusy)return;freeBusy=true;$('#free-test-status').textContent='Working in isolated free-license test registry…';
 try{const c=await api('pricing'),data={term:$('#free-test-term').value,features:$('#free-test-features').value.split(','),revision:c.revision};
 if(action==='start'){const r=await api('free-test/start',{...data,email:'soumalyachowdhury@gmail.com'});freeChallenge=r.challenge;$('#free-test-verify').disabled=false;$('#free-test-status').textContent='TEST verification code emailed to owner. Enter the code within 10 minutes.';}
 else{const r=await api('free-test/'+action,action==='verify'?{challenge:freeChallenge,code:$('#free-test-code').value.trim()}:{...data,license_key:$('#free-test-key').value.trim()});if(action==='verify')$('#free-test-key').value=r.license_key;$('#free-test-result').textContent=[r.license_id,'Features: '+r.features.join(', '),'Amount: $0.00','Transaction: '+(r.transaction_id||'No new transaction'),'License expiry: '+(r.expires_utc||'Lifetime'),'Isolated test only'].join('\n');$('#free-test-status').textContent='Success — no Stripe payment or production license change.';}
 }catch(e){$('#free-test-status').textContent=e.message;}finally{freeBusy=false;}
}
$('#free-test-start').addEventListener('click',()=>freeTestAction('start'));
$('#free-test-verify').addEventListener('click',()=>freeTestAction('verify'));
$('#free-test-upgrade').addEventListener('click',()=>freeTestAction('upgrade'));

const supportDialog=$('#support-dialog'),supportFrame=$('#support-frame');
$('#support-open').addEventListener('click',()=>{if(currentRole!=='owner')return;supportFrame.src=portalBase+'/support/#support';supportDialog.showModal();$('#support-close').focus();});
$('#support-close').addEventListener('click',()=>supportDialog.close());
supportDialog.addEventListener('close',()=>{supportFrame.removeAttribute('src');$('#support-open').focus({preventScroll:true});});


