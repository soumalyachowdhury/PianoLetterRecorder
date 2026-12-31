import test from 'node:test';import assert from 'node:assert/strict';import {financials} from '../src/financials.js';
class Store{rows=new Map();async get(k){return structuredClone(this.rows.get(k));}async put(k,v){this.rows.set(k,structuredClone(v));}async delete(k){return this.rows.delete(k);}async list({prefix='',limit=1000,startAfter}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)&&(!startAfter||k>startAfter)).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit));}async transaction(fn){return fn(this);}}
const now=Date.parse('2026-12-29T12:00:00Z')/1000,seconds=s=>Date.parse(s)/1000;
test('P&L uses payment dates, retains currencies, separates paid/due expenses and counts a customer once across licenses and transactions',async()=>{
 const s=new Store(),put=(id,amount,date,currency='USD')=>s.put('purchase-log:'+id,{entry_id:id,license_id:'L',features:['base'],kind:'upgrade',amount_paid_minor:amount,currency,paid_at:date,transaction_id:id,payment_provider:'test'});
 await put('a',10000,'2026-12-02T00:00:00Z');await put('b',5000,'2026-11-01T00:00:00Z');await put('c',20000,'2026-01-01T00:00:00Z','INR');await put('d',500,'');await put('e',null,'2026-12-03T00:00:00Z');
 await financials(s,'/admin/expense-save',{id:'a'.repeat(32),date:'2026-12-10',vendor:'Cloudflare',amount_minor:1000,currency:'USD',status:'paid'},now);await financials(s,'/admin/expense-save',{id:'b'.repeat(32),date:'2026-12-20',vendor:'Subscription',amount_minor:2000,currency:'USD',status:'due'},now);
 for(const [id,created,email]of [['1',seconds('2026-12-01'),'same@example.test'],['2',seconds('2026-12-02'),'same@example.test'],['3',null,'unknown@example.test']])await s.put('owner-register:'+id,{created_at:created,row:{email,status:'active'}});
 const month=await financials(s,'/admin/financials',{period:'month',month:'2026-12'},now);assert.deepEqual(month.currencies[0],{currency:'USD',revenue_minor:10000,expenses_minor:3000,paid_expenses_minor:1000,due_expenses_minor:2000,profit_minor:7000,payments:1});assert.equal(month.customers.total_current,2);assert.equal(month.customers.added_in_period,1);assert.equal(month.customers.creation_date_unknown,1);assert.equal(month.undated_payments_excluded,1);
 const q=await financials(s,'/admin/financials',{period:'quarter',month:'2026-12'},now);assert.equal(q.currencies[0].revenue_minor,15000);
 const year=await financials(s,'/admin/financials',{period:'ytd',month:'2026-12'},now);assert.equal(year.currencies.length,2);assert.equal(year.currencies.find(c=>c.currency==='INR').revenue_minor,20000);
 const all=await financials(s,'/admin/financials',{period:'inception'},now);assert.equal(all.period.start,0);
});
test('expense revisions prevent overwrites and invalid dates/amounts are rejected',async()=>{
 const s=new Store(),data={id:'c'.repeat(32),date:'2026-12-10',vendor:'Cloudflare',amount_minor:100,currency:'USD',status:'paid'};await financials(s,'/admin/expense-save',data,now);await assert.rejects(financials(s,'/admin/expense-save',data,now),/changed/);await assert.rejects(financials(s,'/admin/expense-save',{...data,date:'2026-02-31'},now),/Enter/);await assert.rejects(financials(s,'/admin/financials',{period:'week'},now),/Choose/);
});

test('monthly suggestions are idempotent, excluded until confirmed, editable, and rejectable',async()=>{
 const s=new Store(),month='2026-12',save=d=>financials(s,'/admin/expense-save',d,now),get=()=>financials(s,'/admin/financials',{period:'month',month},now);
 const generated=await save({action:'generate',month});assert.equal(generated.added,14);assert.equal((await save({action:'generate',month})).added,0);
 let r=await get();assert.equal(r.pending_count,14);assert.equal(r.currencies.length,0);
 const cloud=r.suggestions.find(x=>x.category==='workers'),token=r.suggestions.find(x=>x.category==='chatbot');
 await assert.rejects(save({...cloud,review:'confirmed',status:'paid'}),/actual/);
 await assert.rejects(save({...token,quantity:20,amount_minor:12}),/Quantity/);
 await save({...token,quantity:2,amount_minor:200,review:'confirmed'});
 await save({...cloud,review:'rejected'});
 r=await get();assert.equal(r.pending_count,12);assert.equal(r.rejected_count,1);assert.equal(r.expense_count,1);assert.equal(r.currencies[0].due_expenses_minor,200);assert.equal(r.currencies[0].paid_expenses_minor,0);
 assert.equal((await save({action:'generate',month})).added,0);
});
test('close requires completed review, can record a zero-expense month, freezes totals and allows explicit reopen',async()=>{
 const s=new Store(),month='2026-12',last=seconds('2026-12-31T23:00:00Z'),save=d=>financials(s,'/admin/expense-save',d,last),get=()=>financials(s,'/admin/financials',{period:'month',month},last);
 await save({action:'generate',month});
 await assert.rejects(save({action:'close',month,confirm:true}),/pending/);
 for(const e of (await get()).suggestions)await save({...e,review:'rejected'});
 await assert.rejects(save({action:'close',month}),/Confirm/);
 await save({action:'close',month,confirm:true});
 let r=await get();assert.ok(r.closure);assert.equal(r.currencies.length,0);assert.equal(r.expense_count,0);
 await assert.rejects(save({action:'generate',month}),/closed/);
 await assert.rejects(save({...r.suggestions[0],review:'confirmed'}),/closed/);
 await s.put('purchase-log:late',{entry_id:'late',amount_paid_minor:100,currency:'USD',paid_at:'2026-12-30T00:00:00Z',transaction_id:'late'});
 r=await get();assert.equal(r.changed_after_close,true);assert.equal(r.currencies.length,0);
 await save({action:'reopen',month});r=await get();assert.equal(r.closure,null);assert.equal(r.currencies[0].revenue_minor,100);
 await assert.rejects(financials(s,'/admin/expense-save',{action:'close',month,confirm:true},now),/last calendar day/);
});
