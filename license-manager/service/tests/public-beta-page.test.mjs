import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
const feed={release:{payload:{version:'8.38',notes:'MIDI to sound estimate: 19.8 ms',artifacts:{'windows-x64':{url:'https://example.invalid/setup.exe'}}}}};
const env=url=>({LICENSES:{idFromName:()=>0,get:()=>({fetch:async path=>Response.json(path.endsWith('/internal/testflight/public')?{publication:url?{url}:null}:feed)})}});
test('public beta invitation is hidden while review is pending and appears only on the download page after publishing',async()=>{
 const root='https://example.invalid/';
 const pending=await(await worker.fetch(new Request(root),env(''),{})).text();
 assert.match(pending,/waiting for Apple approval/);
 assert(!pending.includes('href="/download/ios"'));
 assert.match(pending,/19\.8 ms/);
 const live=await(await worker.fetch(new Request(root),env('https://testflight.apple.com/join/TEST1234'),{})).text();
 assert(live.includes('href="/download/ios">Join iPhone / iPad public beta</a>'));
 const privacy=await(await worker.fetch(new Request(root+'privacy'),env('https://testflight.apple.com/join/TEST1234'),{})).text();
 assert(!privacy.includes('TEST1234'));
 const invalid=await(await worker.fetch(new Request(root),env('https://untrusted.invalid/join/TEST1234'),{})).text();
 assert(!invalid.includes('href="/download/ios"'));
});
