import test from 'node:test';import assert from 'node:assert/strict';import {parseHTML} from 'linkedom';import {licenseCleanup} from '../public/license-cleanup.js';
const a={_key_hash:'a'.repeat(64),license_id:'VISIBLE-A',_cloud_revision:1},b={_key_hash:'b'.repeat(64),license_id:'HIDDEN-B',_cloud_revision:2};
function setup({approve=true,error=false}={}){
 const {document}=parseHTML('<html><body><div id="license-list"></div></body></html>');globalThis.document=document;const calls=[],messages=[],locks=[];let invalidated=false,reloaded=false,prompt='';
 globalThis.confirm=message=>{prompt=message;return approve;};
 const ui=licenseCleanup({api:async(path,data)=>{calls.push({path,data});if(error)throw Error('A selected license changed.');return {deleted:data.licenses.length,usage_records_deleted:7};},reload:async()=>{reloaded=true;},lock:v=>locks.push(v),status:v=>messages.push(v),invalidate(){invalidated=true;}});
 const host=document.querySelector('#license-list');host.append(ui.checkbox(a));ui.render([a],[a,b]);
 const button=name=>[...document.querySelectorAll('button')].find(e=>e.textContent===name);
 return {ui,button,calls,messages,locks,get invalidated(){return invalidated;},get reloaded(){return reloaded;},get prompt(){return prompt;},document};
}
test('main list selects only shown licenses and confirmation names exactly those licenses',async()=>{
 const x=setup();x.button('Select all shown').onclick();assert.equal(x.document.querySelector('input').checked,true);assert.equal(x.button('Delete selected licenses').disabled,false);
 await x.button('Delete selected licenses').onclick();assert.equal(x.calls.length,1);assert.deepEqual(x.calls[0],{path:'delete-licenses',data:{licenses:[{key_hash:a._key_hash,license_id:a.license_id,revision:1}],confirm:'DELETE LICENSES AND USAGE'}});
 assert.match(x.prompt,/VISIBLE-A/);assert.doesNotMatch(x.prompt,/HIDDEN-B/);assert.match(x.prompt,/usage, sessions/);assert.deepEqual(x.locks,[true,false]);assert.ok(x.invalidated&&x.reloaded);assert.match(x.messages.at(-1),/1 licenses and 7 usage/);
});
test('cancel and clear selection never request deletion',async()=>{
 const x=setup({approve:false});x.button('Select all shown').onclick();await x.button('Delete selected licenses').onclick();assert.equal(x.calls.length,0);assert.equal(x.invalidated,false);x.button('Clear selection').onclick();assert.equal(x.button('Delete selected licenses').disabled,true);assert.equal(x.document.querySelector('input').checked,false);
});
test('a changed row requires reselection and a server conflict refreshes without claiming success',async()=>{
 const x=setup({error:true});x.button('Select all shown').onclick();x.ui.render([a],[{...a,_cloud_revision:2},b]);assert.equal(x.button('Delete selected licenses').disabled,true);
 x.button('Select all shown').onclick();await x.button('Delete selected licenses').onclick();assert.ok(x.reloaded);assert.match(x.messages.at(-1),/changed/);assert.doesNotMatch(x.messages.at(-1),/Deleted/);assert.deepEqual(x.locks,[true,false]);
});
