import test from 'node:test';import assert from 'node:assert/strict';
import {ownerRegister,normalizeRow,RegisterConflict} from '../src/owner-register.js';
class Store{
 constructor(){this.rows=new Map();}
 async get(k){return structuredClone(this.rows.get(k));}async put(k,v){this.rows.set(k,structuredClone(v));}
 async list({prefix='',limit=1000,startAfter}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)&&(!startAfter||k>startAfter)).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit));}
 async transaction(fn){const saved=structuredClone(this.rows);try{return await fn(this);}catch(e){this.rows=saved;throw e;}}
}
const fixture={license_id:'TEST',license_key:'PN-'+'1'.repeat(32),status:'active',max_devices:'2',limit_mode:'public_ips',max_public_ips:'3',max_activations:'5',base:true,lyrics:false,customer:'Example customer',notes:'private'};
test('cloud import whitelists private register fields and does not publish policy or consume activations',async()=>{
 const s=new Store(),r=await ownerRegister(s,'/admin/register-import',{row:{...fixture,admin_token:'must-not-store',signing_key:'must-not-store'}},100);
 assert.equal(r.row._cloud_revision,1);assert.equal(r.row.max_public_ips,3);
 assert.equal((await s.list({prefix:'license:'})).size,0);assert.equal((await s.list({prefix:'totals:'})).size,0);assert(!JSON.stringify([...s.rows.values()]).includes('must-not-store'));
 const page=await ownerRegister(s,'/admin/register-list',{},100);assert.equal(page.rows.length,1);assert.equal(page.rows[0].license_key,fixture.license_key);
});
test('existing-license feature upgrade is atomic and stale web/local saves cannot overwrite it',async()=>{
 const s=new Store(),n=await normalizeRow(fixture);await s.put('license:'+n.kh,{key_hash:n.kh,license_id:'TEST',status:'active',features:['base'],max_devices:2,limit_mode:'public_ips',max_public_ips:3,max_activations:5,expiry:null,public_demo:false});
 await s.put('seat:'+n.kh+':'+'a'.repeat(32),{secret_hash:'fixture',last_seen:50});
 const imported=await ownerRegister(s,'/admin/register-import',{row:fixture},100);
 const upgraded=await ownerRegister(s,'/admin/manage-license',{row:{...fixture,lyrics:true},operation:'update',expected_revision:imported.row._cloud_revision},110);
 assert(upgraded.published);assert.equal(upgraded.row._cloud_revision,2);assert.deepEqual((await s.get('license:'+n.kh)).features,['base','lyrics']);
 assert.equal((await s.get('totals:'+n.kh)).installations,1);const before=structuredClone(s.rows);
 await assert.rejects(ownerRegister(s,'/admin/manage-license',{row:{...fixture,lyrics:false},operation:'update',expected_revision:1},120),RegisterConflict);assert.deepEqual(s.rows,before);
 await assert.rejects(ownerRegister(s,'/admin/manage-license',{row:{...fixture,license_id:'CHANGED'},operation:'update',expected_revision:2},120),/keeps its ID/);assert.deepEqual(s.rows,before);
});
test('new license requires create mode; existing keys cannot be accidentally recreated',async()=>{
 const s=new Store();const r=await ownerRegister(s,'/admin/manage-license',{row:fixture,operation:'create'},100);assert(r.published);
 await assert.rejects(ownerRegister(s,'/admin/manage-license',{row:fixture,operation:'create',expected_revision:1},110),RegisterConflict);
 await assert.rejects(normalizeRow({...fixture,expires_utc:'2027-01-01T12:00'}),/time-zone/);
 const n=await normalizeRow({...fixture,expires_utc:'2027-01-01T12:00:00Z'});assert.equal(n.row.expires_utc,'2027-01-01T12:00:00.000Z');
});
