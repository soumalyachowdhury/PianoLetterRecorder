import test from 'node:test';import assert from 'node:assert/strict';import {parseHTML} from 'linkedom';import {transactionCleanup} from '../public/transaction-cleanup.js';
const a={entry_id:'a'.repeat(64),transaction_id:'PAYMENT-1',license_id:'LICENSE-ONE'},b={entry_id:'b'.repeat(64),transaction_id:'PAYMENT-2',license_id:'LICENSE-ONE'};
function setup(approve=true){
 const {document}=parseHTML('<html><body><input id="transaction-search"><button id="transaction-refresh"></button><button id="transaction-more"></button><div class="table-wrap"><table><thead><tr><th>Payment</th></tr></thead><tbody id="transaction-body"></tbody></table></div></body></html>');globalThis.document=document;let prompt='',invalidated=[],reloaded=false;const calls=[],messages=[];
 globalThis.confirm=value=>{prompt=value;return approve;};const ui=transactionCleanup({api:async(path,data)=>{calls.push({path,data});return {deleted:data.ids.length};},reload:async()=>{reloaded=true;},status:value=>messages.push(value),invalidate:ids=>invalidated=ids});
 const body=document.querySelector('tbody'),render=rows=>{body.innerHTML=rows.map(()=>'<tr><td>Fixture</td></tr>').join('');ui.render(rows);};render([a]);
 const button=name=>[...document.querySelectorAll('button')].find(e=>e.textContent===name);
 return {ui,render,button,document,calls,messages,get prompt(){return prompt;},get invalidated(){return invalidated;},get reloaded(){return reloaded;}};
}
test('transaction selection keeps earlier selections when loading older entries and removes only selected entry IDs',async()=>{
 const x=setup();x.button('Select all shown').onclick();x.render([a,b]);assert.equal(x.document.querySelectorAll('input[type=checkbox]')[0].checked,true);assert.equal(x.document.querySelectorAll('input[type=checkbox]')[1].checked,false);
 await x.button('Delete selected transactions').onclick();assert.deepEqual(x.calls,[{path:'delete-transactions',data:{ids:[a.entry_id],confirm:'DELETE TRANSACTIONS'}}]);assert.deepEqual(x.invalidated,[a.entry_id]);assert.ok(x.reloaded);assert.match(x.prompt,/PAYMENT-1/);assert.doesNotMatch(x.prompt,/PAYMENT-2/);assert.match(x.messages.at(-1),/Licenses and usage history are unchanged/);
});
test('cancel and clear selection never delete; loading disables deletion',async()=>{
 const x=setup(false);x.button('Select all shown').onclick();await x.button('Delete selected transactions').onclick();assert.equal(x.calls.length,0);x.ui.setLoading(true);assert.equal(x.button('Delete selected transactions').disabled,true);x.ui.setLoading(false);x.button('Clear selection').onclick();assert.equal(x.button('Delete selected transactions').disabled,true);assert.equal(x.calls.length,0);
});
test('new searches clear selections rather than carrying hidden entries into deletion',()=>{
 const x=setup();x.button('Select all shown').onclick();x.ui.setLoading(true,true);x.render([b]);x.ui.setLoading(false);assert.equal(x.button('Delete selected transactions').disabled,true);assert.equal(x.document.querySelector('input[type=checkbox]').checked,false);
});
