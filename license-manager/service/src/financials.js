const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
async function* scan(storage,prefix){let after;for(;;){const page=await storage.list({prefix,limit:200,...after?{startAfter:after}:{}});for(const pair of page)yield pair;if(page.size<200)break;after=[...page.keys()].at(-1);}}
function range(data,now){const today=new Date(now*1000),month=data.month||today.toISOString().slice(0,7);if(!/^\d{4}-\d\d$/.test(month))throw new TypeError('Choose a valid month');const [y,m]=month.split('-').map(Number);if(y<2000||y>2100||m<1||m>12)throw new TypeError('Choose a valid month');let start,end;const period=data.period||'month';if(period==='inception')return {period,start:0,end:now+1};if(period==='month'){start=Date.UTC(y,m-1,1)/1000;end=Date.UTC(y,m,1)/1000;}else if(period==='quarter'){const q=Math.floor((m-1)/3)*3;start=Date.UTC(y,q,1)/1000;end=Date.UTC(y,q+3,1)/1000;}else if(period==='ytd'){start=Date.UTC(y,0,1)/1000;end=Date.UTC(y+1,0,1)/1000;}else throw new TypeError('Choose month, quarter, year to date or since inception');end=Math.min(end,now+1);if(start>=end)throw new TypeError('Choose a period that has already started');return {period,start,end};}
// Budget suggestions only. Published list prices are not account invoices.
const TEMPLATES=[
 ['workers','Cloudflare Workers / server',1,500,'month','Published Workers Paid account minimum; confirm the Melodiverse share.'],
 ['domain','Melodiverse domain reserve',1,125,'month','Conservative annual budget $15 / 12. Replace with actual annual invoice if booking on a cash basis; do not count both.'],
 ['apple','Apple Developer / TestFlight reserve',1,825,'month','Published $99/year averaged over 12 months; confirm business allocation and do not double count the annual invoice.'],
 ['twilio','Twilio Melodiverse phone number',1,115,'number/month','Published US local-number list rate; confirm invoice and tax.'],
 ['client','Client / development subscriptions',0,0,'month','Enter actual Melodiverse allocation for ChatGPT, development tools or paid plans.'],
 ['github','GitHub / CI usage',0,100,'usage block','Placeholder $1 per excess usage block; included/free use remains zero.'],
 ['storage','Cloudflare storage, email & overage',0,100,'usage block','Placeholder $1 per excess usage block; enter billed amount beyond plan.'],
 ['voice','Twilio voice / IVR and forwarding',0,300,'100 minutes','Conservative budget $3 per 100 voice minutes, excluding fixed number fee; reconcile actual statement.'],
 ['chatbot','Chatbot LLM input/output tokens',0,100,'1M tokens','Sample $1 per million combined tokens; confirm model mix and actual charges.'],
 ['mobile','Mobile / audio / transcription processing',0,500,'100 jobs','Sample $5 per 100 processed jobs; replace with actual model/service charge.'],
 ['tickets','Support tickets / service tools',0,100,'ticket','Sample $1 per externally billed ticket; internal or free work remains zero.'],
 ['advertising','Advertising & promotion',0,100,'USD of spend','Enter actual advertising invoice or zero.'],
 ['settlement','Stripe settlement / payment fees',0,100,'USD of fees','Enter actual processor fees only; zero with no live paid transactions.'],
 ['misc','Other business costs',0,100,'USD of spend','Enter an actual business cost or reject this suggestion.']
];
const asMonth=(month,now)=>{if(typeof month!=='string'||!/^\d{4}-\d\d$/.test(month))throw new TypeError('Choose a valid month');range({period:'month',month},now);return month;};
const closedKey=month=>'financial-close:'+month;
const reviewState=r=>r.review||'confirmed';
const amountOK=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12;
const dayOfMonth=(month,now)=>month===new Date(now*1000).toISOString().slice(0,7)?new Date(now*1000).toISOString().slice(0,10):month+'-01';
async function generateSuggestions(tx,month,now){
 if(await tx.get(closedKey(month)))throw new TypeError('This month is closed. Reopen before changing expenses.');
 let added=0;
 for(const [slug,vendor,quantity,unit_minor,unit,notes]of TEMPLATES){
  const id=(await hash('melodiverse-estimate:'+month+':'+slug)).slice(0,32),key='expense:'+id;
  if(await tx.get(key))continue;
  await tx.put(key,{id,date:dayOfMonth(month,now),vendor,amount_minor:quantity*unit_minor,currency:'USD',status:'due',review:'pending',basis:'estimate',category:slug,quantity,unit_minor,unit,notes,created_at:now,revision:1});added++;
 }
 return {saved:true,added};
}

export async function financials(storage,path,data,now){
 if(path==='/admin/expense-save'){
  const action=data.action||'save';
  if(['generate','close','reopen'].includes(action)){
   const month=asMonth(data.month,now);
   return storage.transaction(async tx=>{
    if(action==='generate')return generateSuggestions(tx,month,now);
    const key=closedKey(month),previous=await tx.get(key);
    if(action==='reopen'){if(!previous)throw new TypeError('Month is not closed');await tx.delete(key);return {saved:true,reopened:true};}
    if(previous)return {saved:true,closed:previous};
    // Closing records a frozen report, not a card charge, payment or license change.
    // Allow current month close only on its last day (UTC), after user acknowledgement.
    const [y,m]=month.split('-').map(Number),monthEnd=Date.UTC(y,m,1)/1000;
    if(now<monthEnd-86400)throw new TypeError('The month cannot be closed before its last calendar day.');
    if(data.confirm!==true)throw new TypeError('Confirm the monthly close first');
    const report=await financials(tx,'/admin/financials',{period:'month',month},now);
    if(report.pending_count)throw new TypeError('Confirm or reject all pending expenses before closing.');
    const record={month,closed_at:now,currencies:report.currencies,expense_count:report.expense_count};
    await tx.put(key,record);return {saved:true,closed:record};
   });
  }
  if(!/^[a-f0-9]{32}$/.test(data.id||'')||!/^\d{4}-\d\d-\d\d$/.test(data.date||'')||!Number.isFinite(Date.parse(data.date+'T00:00:00Z'))||new Date(data.date+'T00:00:00Z').toISOString().slice(0,10)!==data.date||typeof data.vendor!=='string'||!data.vendor.trim()||data.vendor.length>120||!amountOK(data.amount_minor)||!/^[A-Z]{3}$/.test(data.currency||'')||!['paid','due'].includes(data.status)||!['pending','confirmed','rejected'].includes(data.review||'confirmed'))throw new TypeError('Enter a valid expense date, vendor, amount, currency and status');
  return storage.transaction(async tx=>{
   const key='expense:'+data.id,old=await tx.get(key);
   if((old?.revision||0)!==(data.revision||0))throw new TypeError('This expense changed. Reload it before saving');
   if(await tx.get(closedKey(data.date.slice(0,7)))||(old&&await tx.get(closedKey(old.date.slice(0,7)))))throw new TypeError('This month is closed. Reopen before changing expenses.');
   const review=data.review||'confirmed',basis=data.basis||old?.basis||'actual';
   if(!['actual','estimate'].includes(basis))throw new TypeError('Invalid expense source');
   if(review==='pending'&&data.status==='paid')throw new TypeError('Confirm an actual payment before marking paid');
   if(basis==='estimate'&&data.status==='paid')throw new TypeError('Change the source to actual before marking paid');
   const hasUsage=data.quantity!==undefined||data.unit_minor!==undefined;
   if(hasUsage&&(!Number.isFinite(data.quantity)||data.quantity<0||data.quantity>1e9||!amountOK(data.unit_minor)||Math.round(data.quantity*data.unit_minor)!==data.amount_minor))throw new TypeError('Quantity times rate must equal the expense amount');
   const expense={id:data.id,date:data.date,vendor:data.vendor.trim(),amount_minor:data.amount_minor,currency:data.currency,status:data.status,review,basis,notes:String(data.notes||'').slice(0,500),created_at:old?.created_at||now,revision:(old?.revision||0)+1,...(old?.category?{category:old.category}:{}),...(hasUsage?{quantity:data.quantity,unit_minor:data.unit_minor,unit:String(data.unit||old?.unit||'unit').slice(0,60)}:{})};
   await tx.put(key,expense);return {saved:true,expense};
  });
 }
 if(path!=='/admin/financials')throw new TypeError('Unknown financial action');
 const period=range(data,now),within=t=>Number.isFinite(t)&&t>=period.start&&t<period.end,groups=new Map(),seen=new Set(),firstCreated=new Map();let undated=0,duplicates=0;
 const group=c=>{if(!groups.has(c))groups.set(c,{currency:c,revenue_minor:0,expenses_minor:0,paid_expenses_minor:0,due_expenses_minor:0,payments:0});return groups.get(c);};
 for await(const [,r]of scan(storage,'purchase-log:')){
  if(r.kind==='imported_purchase_conflict'){duplicates++;continue;}
  if(['purchase','license_issued'].includes(r.kind)&&r.source!=='imported_metadata'&&r.key_hash&&Number.isFinite(r.recorded_at)){const previous=firstCreated.get(r.key_hash);firstCreated.set(r.key_hash,Math.min(previous??Infinity,r.recorded_at));}
  if(!Number.isSafeInteger(r.amount_paid_minor)||r.amount_paid_minor<=0)continue;
  const identity=r.transaction_id?String(r.payment_provider||'unspecified').toLowerCase()+'|'+r.transaction_id:r.entry_id;if(seen.has(identity)){duplicates++;continue;}seen.add(identity);
  const time=r.paid_at?Date.parse(r.paid_at)/1000:NaN;if(!Number.isFinite(time)){undated++;continue;}if(!within(time)||!/^[A-Z]{3}$/.test(r.currency||''))continue;const g=group(r.currency);g.revenue_minor+=r.amount_paid_minor;g.payments++;
 }
 const expenses=[],suggestions=[];let expenseCount=0,pendingCount=0,rejectedCount=0;
 for await(const [,r]of scan(storage,'expense:'))if(within(Date.parse(r.date+'T00:00:00Z')/1000)){
  const state=reviewState(r);
  if(state!=='confirmed'){if(state==='pending')pendingCount++;else rejectedCount++;if(suggestions.length<500)suggestions.push(r);continue;}
  const g=group(r.currency);g.expenses_minor+=r.amount_minor;g[r.status==='paid'?'paid_expenses_minor':'due_expenses_minor']+=r.amount_minor;expenseCount++;if(expenses.length<250)expenses.push(r);
 }
 const customers=new Map();let licenses=0,activeLicenses=0;
 for await(const [key,r]of scan(storage,'owner-register:')){licenses++;if(r.row.status==='active'&&(!r.row.expires_utc||Date.parse(r.row.expires_utc)>now*1000))activeLicenses++;const identity=r.row.email?.trim().toLowerCase()||'license:'+key.slice(15),created=r.created_at??firstCreated.get(key.slice(15))??null,old=customers.get(identity);customers.set(identity,old===undefined?created:old===null||created===null?null:Math.min(old,created));}
 const added=[...customers.values()].filter(t=>t!==null&&within(t)).length,unknown=[...customers.values()].filter(t=>t===null).length;
 for(const g of groups.values()){g.profit_minor=g.revenue_minor-g.expenses_minor;if(![g.revenue_minor,g.expenses_minor,g.profit_minor].every(Number.isSafeInteger))throw new TypeError('Totals are too large to report safely');}
 const month=period.period==='month'?data.month||new Date(now*1000).toISOString().slice(0,7):null;
 const closure=month?await storage.get(closedKey(month)):null;
 const liveCurrencies=[...groups.values()].sort((a,b)=>a.currency.localeCompare(b.currency));
 const changedAfterClose=Boolean(closure&&JSON.stringify(closure.currencies)!==JSON.stringify(liveCurrencies));
 return {closure:closure||null,changed_after_close:changedAfterClose,pending_count:pendingCount,rejected_count:rejectedCount,suggestions:suggestions.sort((a,b)=>a.vendor.localeCompare(b.vendor)),period:{...period,start_utc:period.start?new Date(period.start*1000).toISOString():null,end_utc:new Date((period.end-1)*1000).toISOString()},generated_at:now,currencies:closure?.currencies||liveCurrencies,expenses:expenses.sort((a,b)=>b.date.localeCompare(a.date)),expense_count:expenseCount,customers:{total_current:customers.size,added_in_period:added,creation_date_unknown:unknown,current_licenses:licenses,active_licenses:activeLicenses},undated_payments_excluded:undated,duplicate_payments_excluded:duplicates,basis:'Recorded purchase metadata, not independently verified collections. Expenses include only confirmed items by expense date, separately paid and due. Pending or rejected estimates are excluded. Approved estimates remain labelled estimates; no payment is initiated. Closed monthly totals are frozen; reopen to reconcile later changes. Currencies are kept separate. Sandbox transactions are excluded. Customer counts use unique current license emails; a license without an email counts separately. Historical creation dates that were not saved stay unknown.'};
}
