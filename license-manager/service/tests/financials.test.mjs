import test from 'node:test';import assert from 'node:assert/strict';import {financials} from '../src/financials.js';
class Store{rows=new Map();async get(k){return structuredClone(this.rows.get(k));}async put(k,v){this.rows.set(k,structuredClone(v));}async list({prefix='',limit=1000,startAfter}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)&&(!startAfter||k>startAfter)).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit));}async transaction(fn){return fn(this);}}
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
