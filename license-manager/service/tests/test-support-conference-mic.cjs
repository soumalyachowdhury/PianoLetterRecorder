const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

class Element {
  constructor() { this.handlers = {}; this.options = []; this.value = ''; this.disabled = false; this.textContent = ''; }
  addEventListener(name, callback) { this.handlers[name] = callback; }
  replaceChildren(...items) { this.options = items; }
  add(item) { this.options.push(item); }
  removeAttribute() { this.src = ''; }
  load() {}
}
const ids = ['meetingMicDevice','meetingMicStart','meetingMicStop','meetingMicPlayback','meetingMicStatus'];
const el = Object.fromEntries(ids.map(id => [id, new Element()]));
let stopped = 0, constraints, timeout, permissionDenied = false, onPageHide, activeRecorder;
const stream = {getTracks: () => [{stop: () => stopped++}]};
class Recorder {
  constructor() { this.state='inactive'; this.mimeType='audio/webm'; activeRecorder=this; }
  start() { this.state='recording'; }
  stop() { this.state='inactive'; this.ondataavailable({data: {size: 4}}); this.onstop(); }
}
const context = {
  document: {getElementById: id => el[id]},
  navigator: {mediaDevices: {getUserMedia: async opts => { constraints=opts; if(permissionDenied) throw new Error('Permission denied'); return stream; },
                            enumerateDevices: async () => [{kind:'audioinput',deviceId:'mic1',label:'Test mic'}]}},
  window: {MediaRecorder:Recorder,addEventListener:(name,fn)=>{if(name==='pagehide')onPageHide=fn;}}, MediaRecorder:Recorder,
  Option: function(label,value) { this.text=label; this.value=value; },
  URL: {createObjectURL:()=> 'blob:local-test',revokeObjectURL:()=>{}}, Blob: class {},
  setTimeout: callback => {timeout=callback;return 1;}, clearTimeout:()=>{}
};
const source = fs.readFileSync(process.argv[2] || path.join(__dirname,'../src/support-page.js'),'utf8');
const html = JSON.parse(source.slice('const html='.length, source.indexOf(';\nexport function supportPage')));
const startOfTest = html.indexOf('// Local-only microphone check.');
assert(startOfTest >= 0);
const endOfTest = html.indexOf('</script>', startOfTest);
assert(endOfTest > startOfTest);
vm.runInNewContext(html.slice(startOfTest,endOfTest),context);
(async () => {
  await el.meetingMicStart.handlers.click();
  assert.strictEqual(constraints.audio,true);
  assert.strictEqual(el.meetingMicStop.disabled,false);
  el.meetingMicStop.handlers.click();
  assert.strictEqual(stopped,1);
  assert.strictEqual(el.meetingMicPlayback.src,'blob:local-test');
  assert.strictEqual(el.meetingMicPlayback.hidden,false);
  assert.match(el.meetingMicStatus.textContent,/locally/);
  el.meetingMicDevice.value='mic1';
  await el.meetingMicStart.handlers.click();
  assert.strictEqual(constraints.audio.deviceId.exact,'mic1');
  timeout();
  assert.strictEqual(stopped,2);
  permissionDenied=true;
  await el.meetingMicStart.handlers.click();
  assert.match(el.meetingMicStatus.textContent,/Permission denied/);
  assert.strictEqual(el.meetingMicStart.disabled,false);
  permissionDenied=false;
  await el.meetingMicStart.handlers.click();
  activeRecorder.onerror();
  activeRecorder.stop();
  assert.match(el.meetingMicStatus.textContent,/recording failed/i);
  assert.strictEqual(el.meetingMicPlayback.hidden,true);
  await el.meetingMicStart.handlers.click();
  onPageHide();
  assert.strictEqual(stopped,4);
  console.log('local conferencing microphone UI tests passed');
})().catch(error => {console.error(error);process.exitCode=1;});
