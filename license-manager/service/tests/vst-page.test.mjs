import test from 'node:test';import assert from 'node:assert/strict';import {vstPage} from '../src/vst-page.js';
const environment=release=>({LICENSES:{idFromName:()=>0,get:()=>({fetch:async()=>Response.json({release:release?{payload:release}:null})})}});
test('development catalog exposes guides without claiming unpublished installers',async()=>{const html=await(await vstPage(environment(null))).text();assert.match(html,/Quick Start PDF/);assert.match(html,/captioned walkthrough/);assert.match(html,/No public installer/);assert(!html.includes('href="/download/vst/'));});
test('published feeds provide the corresponding installer links',async()=>{const html=await(await vstPage(environment({version:'0.1.0',artifacts:{'windows-x64':{}}}))).text();assert.match(html,/href="\/download\/vst\/melodiverse-instruments\/windows-x64"/);});

test('newer release uses matching media and automatic host exclusion copy',async()=>{const html=await(await vstPage(environment({version:'0.1.1',artifacts:{'windows-x64':{}}}))).text();assert.match(html,/Fifteen tones/);assert.match(html,/vst\/0.1.1\/VST-Instruments-0.1.1-Narrated-Training.mp4/);assert.match(html,/only this host DAW is excluded/);assert.match(html,/VST-Suite-0.1.1/);assert(!html.includes('Only selected other apps are captured;'));});

test("released tutorials have narrated links without advertising future features",async()=>{const html=await(await vstPage(environment({version:"0.1.0",artifacts:{"windows-x64":{}}}))).text();assert.match(html,/VST-Instruments-0.1.0-Narrated-Training.mp4/);assert.match(html,/VST-Suite-0.1.0-Narrated-Training.mp4/);assert(!html.includes("silent visual guides"));assert(!html.includes("Fifteen tones"));});

test('an unreleased Master Mic does not hide existing downloads or create guide links',async()=>{
 const release={version:'0.1.1',artifacts:{'windows-x64':{}}};
 const env={LICENSES:{idFromName:()=>0,get:()=>({fetch:async url=>Response.json(url.endsWith('/melodiverse-master-mic/latest')?{release:null}:url.endsWith('/public/vst-pricing')?{prices:{}}:{release:{payload:release}})})}};
 const html=await(await vstPage(env)).text();
 assert.match(html,/Download and get started/);assert.match(html,/\/download\/vst\/melodiverse-instruments\/windows-x64/);assert(!html.includes('Melodiverse Master Mic'));assert(!html.includes('VST-undefined'));
});

test('Master Mic appears only after its own release exists',async()=>{
 const release={version:'0.1.1',artifacts:{'windows-x64':{}}};
 const html=await(await vstPage(environment(release))).text();
 assert.match(html,/Melodiverse Master Mic/);assert.match(html,/\/download\/vst\/melodiverse-master-mic\/windows-x64/);assert.match(html,/VST-Master-Mic-0.1.1-Illustrated-Guide.pdf/);
});
