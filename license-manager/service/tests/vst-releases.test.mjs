import test from 'node:test';import assert from 'node:assert/strict';
import {validateVstRelease,publishVstRelease,VST_TARGETS} from '../src/vst-releases.js';
const file=extension=>({url:'https://example.invalid/file'+extension,filename:'file'+extension,sha256:'a'.repeat(64),bytes:10000});
const complete=()=>({product:'melodiverse-transcribe',version:'0.1.0',artifacts:Object.fromEntries(VST_TARGETS.map(t=>[t,file(t==='windows-x64'?'.exe':'.zip')])),documentation:{help:file('.pdf'),video:file('.mp4')},validation:Object.fromEntries(['pluginval','ableton','reaper','mac_native'].map(k=>[k,{passed:true,report_url:'https://example.invalid/report'}]))});
test('VST release requires real host evidence references and matched documentation',()=>{
 const value=complete();assert.equal(validateVstRelease(value).product,'melodiverse-transcribe');
 delete value.validation.ableton;assert.throws(()=>validateVstRelease(value),/ableton/);
 const noDocs=complete();delete noDocs.documentation;assert.throws(()=>validateVstRelease(noDocs),/artifact/);
 const unsafe=complete();unsafe.artifacts['windows-x64'].url='http://example.invalid/file.exe';assert.throws(()=>validateVstRelease(unsafe),/HTTPS/);
});
test('an older or repeated publication cannot replace the latest VST installer',async()=>{
 const rows=new Map();const storage={get:async k=>rows.get(k),put:async(k,v)=>rows.set(k,v),transaction:async fn=>fn(storage)};
 await publishVstRelease(storage,complete(),100);
 await assert.rejects(publishVstRelease(storage,complete(),110),/newer VST/);
 const newer={...complete(),version:'0.1.1'};await publishVstRelease(storage,newer,120);
 assert.equal(rows.get('vst-release:stable:melodiverse-transcribe').version,'0.1.1');
});
