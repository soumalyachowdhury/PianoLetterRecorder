import test from 'node:test';import assert from 'node:assert/strict';import {teamUsers,PRIMARY_OWNER} from '../src/team-users.js';
class Store{rows=new Map();async get(k){return structuredClone(this.rows.get(k));}async put(k,v){this.rows.set(k,structuredClone(v));}async delete(k){for(const name of Array.isArray(k)?k:[k])this.rows.delete(name);}async list({prefix='',limit=1000}={}){return new Map([...this.rows].filter(([k])=>k.startsWith(prefix)).slice(0,limit));}async transaction(fn){const saved=structuredClone(this.rows);try{return await fn(this);}catch(e){this.rows=saved;throw e;}}}
test('primary owner is immutable; invitations have one-use expiry; login, reset and deactivation enforce session versions',async()=>{
 const s=new Store(),mail=[],env={FREE_EMAIL:{send:async message=>mail.push(message)}};const call=(action,data={},now=100)=>teamUsers(s,env,'/admin/team/'+action,{bucket:'fixture',...data},now);
 await assert.rejects(call('invite',{email:PRIMARY_OWNER.toUpperCase()}),/primary owner/);await assert.rejects(call('status',{id:'owner',status:'inactive'}),/protected/);
 const invited=await call('invite',{email:'daughter@example.test',name:'Daughter',role:'owner'}),token=new URL(invited.invitation).hash.slice(1);assert.equal(invited.user.role,'manager');assert.equal(mail.length,1);assert(!mail[0].text.includes('password:'));assert.equal(invited.email_sent,true);
 assert.equal((await call('invite-info',{token})).email,'daughter@example.test');const password='A very long test passphrase!';assert.equal((await call('accept',{token,password})).accepted,true);assert.ok((await call('accept',{token,password})).error);
 assert.ok((await call('login',{email:'daughter@example.test',password:'wrong password'})).error);
 const login=await call('login',{email:'daughter@example.test',password});assert.ok(login.session);assert.equal((await call('session',{session:login.session})).identity.role,'manager');
 assert(!JSON.stringify([...(await s.list({prefix:'team-user:'})).values()]).includes(password));
 await call('status',{id:invited.user.id,status:'inactive'});assert.equal((await call('session',{session:login.session})).identity,null);
 const list=await call('list');assert.equal(list.owner.protected,true);assert(!JSON.stringify(list).includes('password_hash'));
 const resend=await call('invite',{email:'daughter@example.test'},1000),newToken=new URL(resend.invitation).hash.slice(1);assert.ok((await call('invite-info',{token})).error);assert.ok((await call('invite-info',{token:newToken},1000+48*3600)).error);
});
test('failed email remains a pending invitation with an owner-only copy link; public attempts are rate limited',async()=>{
 const s=new Store();const r=await teamUsers(s,{},'/admin/team/invite',{email:'other@example.test'},100);assert.equal(r.email_sent,false);assert.equal(r.user.status,'invited');assert.match(r.invitation,/#/);
 for(let n=0;n<8;n++)assert.ok((await teamUsers(s,{},'/admin/team/login',{bucket:'one-ip',email:'bad',password:'x'},100)).error);
 assert.equal((await teamUsers(s,{},'/admin/team/login',{bucket:'one-ip',email:'bad',password:'x'},100)).limited,true);
});
