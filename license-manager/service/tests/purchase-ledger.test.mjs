import test from 'node:test';import assert from 'node:assert/strict';
import {integration} from '../src/integration.js';
import {ownerRegister} from '../src/owner-register.js';
import {listPurchases,deletePurchases,PurchaseConflict} from '../src/purchase-ledger.js';
import worker from '../src/worker.js';
class Store{
 constructor(){this.rows=new Map();}
 async get(k){return structuredClone(this.rows.get(k));}async put(k,v){this.rows.set(k,structuredClone(v));}
 async delete(k){for(const name of Array.isArray(k)?k:[k])this.rows.delete(name);}
 async list({prefix='',limit=1000,startAfter}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)&&(!startAfter||k>startAfter)).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit));}
 async transaction(fn){const saved=structuredClone(this.rows);try{return await fn(this);}catch(e){this.rows=saved;throw e;}}
}
const create='/api/v1/licenses/create',update='/api/v1/licenses/update';
const purchase={reference:'buyer-123',idempotency_key:'purchase-event-123',customer:'First purchaser',email:'buyer@example.invalid',features:['base'],payment_provider:'Example gateway',transaction_id:'txn-123',amount_paid_minor:1999,currency:'USD',paid_at:'2026-12-28T20:00:00Z'};
test('purchase and paid upgrade keep separate original amounts, purchaser and feature snapshots',async()=>{
 const s=new Store(),one=await integration(s,create,purchase,100);
 assert(one.transaction_recorded);assert.match(one.history_entry_id,/^[a-f0-9]{64}$/);
 const upgrade={reference:purchase.reference,idempotency_key:'upgrade-event-456',expected_revision:1,features:['base','lyrics','melody'],transaction_id:'txn-456',amount_paid_minor:999,paid_at:'2026-12-29T20:00:00Z',customer:'Updated contact'};
 await integration(s,update,upgrade,110);await integration(s,update,upgrade,111);
 const history=await listPurchases(s,{},120);assert.equal(history.rows.length,2);
 assert.equal(history.rows[0].amount_paid_minor,999);assert.deepEqual(history.rows[0].features,['base','lyrics','melody']);
 assert.equal(history.rows[1].amount_paid_minor,1999);assert.equal(history.rows[1].customer,'First purchaser');assert.deepEqual(history.rows[1].features,['base']);
 assert(!('key_hash' in history.rows[0]));assert(!('license_key' in history.rows[0]));
});
test('reusing a payment for a second license or rewriting an amount fails atomically',async()=>{
 const s=new Store();await integration(s,create,purchase,100);const saved=structuredClone(s.rows);
 await assert.rejects(integration(s,create,{...purchase,reference:'another-buyer',idempotency_key:'another-purchase-123'},110),PurchaseConflict);assert.deepEqual(s.rows,saved);
 await assert.rejects(integration(s,update,{reference:purchase.reference,idempotency_key:'rewrite-amount-123',expected_revision:1,amount_paid_minor:5},111),PurchaseConflict);assert.deepEqual(s.rows,saved);
});
test('contact/limits edits do not count again; free feature upgrades never reuse the previous amount',async()=>{
 const s=new Store();await integration(s,create,purchase,100);
 const contact=await integration(s,update,{reference:purchase.reference,idempotency_key:'contact-edit-123',expected_revision:1,email:'new@example.invalid',max_public_ips:4},105);assert(!contact.transaction_recorded);
 await integration(s,update,{reference:purchase.reference,idempotency_key:'free-upgrade-123',expected_revision:2,features:['base','lyrics']},110);
 const page=await listPurchases(s,{},120);assert.equal(page.rows.length,2);assert.equal(page.rows[0].kind,'feature_change');assert.equal(page.rows[0].amount_paid_minor,null);assert.equal(page.rows[0].transaction_id,'');
 assert.equal(page.rows[1].email,'buyer@example.invalid');
});
test('legacy metadata imports once; missing purchase dates and amounts remain unknown',async()=>{
 const s=new Store(),key='PN-'+'B'.repeat(32);
 await ownerRegister(s,'/admin/register-import',{row:{license_id:'LEGACY',license_key:key,status:'active',base:true,email:'legacy@example.invalid',transaction_id:'old-txn',payment_provider:'old-gateway'}},100);
 const page=await listPurchases(s,{},110);assert.equal(page.rows.length,1);assert.equal(page.rows[0].source,'imported_metadata');assert.equal(page.rows[0].paid_at,'');assert.equal(page.rows[0].amount_paid_minor,null);
 assert.equal((await listPurchases(s,{},120)).rows.length,1);
});
test('unnumbered manual payments do not get duplicated on later feature edits or imports',async()=>{
 const s=new Store(),row={license_id:'MANUAL',license_key:'PN-'+'C'.repeat(32),status:'active',base:true,amount_paid_minor:0,currency:'USD'};
 await ownerRegister(s,'/admin/manage-license',{operation:'create',row},100);
 await ownerRegister(s,'/admin/manage-license',{operation:'update',expected_revision:1,row:{...row,lyrics:true}},110);
 const page=await listPurchases(s,{},120);assert.equal(page.rows.length,2);assert.equal(page.rows.filter(r=>r.amount_paid_minor===0).length,1);
});
test('history is bounded, searchable and paginated with no repeated rows',async()=>{
 const s=new Store();await s.put('purchase-import-state',{done:true});
 for(let i=0;i<125;i++){const id=i.toString(16).padStart(64,'0');await s.put('purchase-log:'+String(i).padStart(16,'0')+':'+id,{entry_id:id,key_hash:'private',license_id:'L'+i,email:i%2?'match@example.invalid':'other@example.invalid',features:['base'],kind:'purchase'});}
 const first=await listPurchases(s,{},100);assert.equal(first.rows.length,100);assert(first.next);
 const last=await listPurchases(s,{after:first.next},100);assert.equal(last.rows.length,25);assert.equal(last.next,null);assert(!first.rows.some(r=>last.rows.some(x=>x.entry_id===r.entry_id)));
 const found=await listPurchases(s,{query:'match@example.invalid base'},100);assert.equal(found.rows.length,62);
 await assert.rejects(listPurchases(s,{after:'bad cursor'},100),/cursor/);
});
test('transaction reporting requires owner credentials, not the website integration credential',async()=>{
 const env={ADMIN_TOKEN:'owner-fixture',INTEGRATION_TOKEN:'website-fixture'};
 for(const token of ['',env.INTEGRATION_TOKEN]){const response=await worker.fetch(new Request('https://example.test/admin/transactions',{method:'POST',body:'{}',headers:token?{Authorization:'Bearer '+token}:{}}),env,{});assert.equal(response.status,401);}
});

test('conflicting historical identifiers are retained and flagged, not silently lost',async()=>{
 const s=new Store();
 for(const [i,digit] of [[1,'D'],[2,'E']])await ownerRegister(s,'/admin/register-import',{row:{license_id:'OLD'+i,license_key:'PN-'+digit.repeat(32),status:'active',base:true,transaction_id:'duplicate-legacy',payment_provider:'gateway',amount_paid_minor:100,currency:'USD'}},100);
 const page=await listPurchases(s,{},110);assert.equal(page.rows.length,2);assert.equal(page.rows.filter(r=>r.kind==='imported_purchase_conflict').length,1);
});
test('seven license events stay separate and include creation, feature, renewal and reinstatement reasons',async()=>{
 const s=new Store(),key='PN-'+'F'.repeat(32);let current=await ownerRegister(s,'/admin/manage-license',{operation:'create',row:{license_id:'SEVEN',license_key:key,status:'active',base:true,expires_utc:'2027-01-01T00:00:00Z'}},100);
 const change=async fields=>{current=await ownerRegister(s,'/admin/manage-license',{operation:'update',expected_revision:current.row._cloud_revision,row:{...current.row,...fields}},100+current.row._cloud_revision);};
 await change({lyrics:true});await change({chords:true});await change({expires_utc:'2027-02-01T00:00:00Z'});await change({status:'revoked'});await change({status:'active'});await change({melody:true});
 const page=await listPurchases(s,{query:'SEVEN'},200);assert.equal(page.rows.length,7);assert.equal(new Set(page.rows.map(r=>r.entry_id)).size,7);
 assert.match(page.rows.find(r=>r.kind==='license_issued').summary,/created/);assert.match(page.rows.find(r=>r.kind==='renewal').summary,/Renewed until/);assert.match(page.rows.find(r=>r.kind==='reinstated').summary,/reinstated/);assert.match(page.rows[0].summary,/Melody notes/);
 assert.equal((await listPurchases(s,{query:'reinstated'},200)).rows.length,1);assert.equal(page.rows.filter(r=>r.amount_paid_minor!==null).length,0);
});
test('deleting one history entry preserves license, usage and all other entries; retries and imports do not resurrect it',async()=>{
 const s=new Store();const first=await integration(s,create,purchase,100);await integration(s,update,{reference:purchase.reference,idempotency_key:'second-paid-123',expected_revision:1,features:['base','lyrics'],transaction_id:'txn-second',amount_paid_minor:500},110);
 const before=await listPurchases(s,{},120),id=before.rows[0].entry_id,policy=[...s.rows].find(([k])=>k.startsWith('license:')),register=[...s.rows].find(([k])=>k.startsWith('owner-register:'));await s.put('usage:'+policy[0].slice(8)+':fixture',{keep:true});
 const result=await deletePurchases(s,{ids:[id],confirm:'DELETE TRANSACTIONS'},130);assert.equal(result.deleted,1);assert.deepEqual(await s.get(policy[0]),policy[1]);assert.deepEqual(await s.get(register[0]),register[1]);assert.ok(await s.get('usage:'+policy[0].slice(8)+':fixture'));
 const remaining=await listPurchases(s,{},140);assert.equal(remaining.rows.length,1);assert.equal(remaining.rows[0].entry_id,first.history_entry_id);assert.equal((await s.get('purchase:'+id)).deleted,true);
 assert.equal((await deletePurchases(s,{ids:[id],confirm:'DELETE TRANSACTIONS'},141)).deleted,0);
 await s.delete('purchase-import-state');assert.equal((await listPurchases(s,{},150)).rows.length,1);
});
test('invalid or missing transaction selections fail before deleting any row',async()=>{
 const s=new Store();const created=await integration(s,create,purchase,100),id=created.history_entry_id;
 await assert.rejects(deletePurchases(s,{ids:[id]},110),/confirm/);await assert.rejects(deletePurchases(s,{ids:[id,id],confirm:'DELETE TRANSACTIONS'},110),/confirm/);await assert.rejects(deletePurchases(s,{ids:[id,'0'.repeat(64)],confirm:'DELETE TRANSACTIONS'},110),/no longer exists/);assert.equal((await listPurchases(s,{},120)).rows.length,1);
 for(const token of ['', 'website-fixture']){const r=await worker.fetch(new Request('https://example.test/admin/delete-transactions',{method:'POST',headers:{Authorization:'Bearer '+token},body:'{}'}),{ADMIN_TOKEN:'owner-fixture',INTEGRATION_TOKEN:'website-fixture'},{});assert.equal(r.status,401);}
});
