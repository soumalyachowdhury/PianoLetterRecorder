'use strict';
const features=[
 ['base','Basic','Instruments, MIDI performance recording, rhythm, voice recording and exports. Core tools for playing, arranging, and practice.'],
 ['lyrics','Lyrics','Transcribe words into editable text, including Roman text, to work with vocal material.'],
 ['chords','Chord transcription','Analyze basic chords and microphone input to create editable musical material.'],
 ['melody','Melody transcription','Convert pitched musical audio into musical notes for editing, practice and arrangement.'],
 ['lessons','Partner lessons','Exchange practice material with a partner and compare performances.']
];
const terms=[['monthly','Monthly','One month of access'],['yearly','Yearly','One year of access'],['lifetime','Lifetime','One-time purchase; no scheduled renewal']];
let selected=new Set(['base']),term='monthly',step=0,catalog=null;
const $=id=>document.getElementById(id);
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const dollars=x=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x/100);
const price=(key,t)=>catalog?.prices?.[key]?.[t]??null;
const showPrice=n=>n===null?'Not configured':dollars(n);
for(const [key,title,desc] of features){
 const label=el('label',undefined,'choose-feature'),i=el('input'),copy=el('span'),p=el('span',undefined,'feature-price');i.type='checkbox';i.checked=selected.has(key);i.disabled=key==='base';i.addEventListener('change',()=>{i.checked?selected.add(key):selected.delete(key);render();});
 copy.append(el('strong',title+(key==='base'?' · Required':'')),el('span',desc,'choice-description'));p.id='price-'+key;label.append(i,copy,p);$('feature-options').append(label);
}
for(const [key,title,desc] of terms){
 const label=el('label',undefined,'choose-feature'),i=el('input'),copy=el('span'),p=el('span',undefined,'feature-price');i.type='radio';i.name='billing';i.value=key;i.checked=key===term;i.addEventListener('change',()=>{term=key;if(term==='lifetime')$('renew').checked=false;render();});copy.append(el('strong',title),el('span',desc,'choice-description'));p.id='term-'+key;label.append(i,copy,p);$('term-options').append(label);
}
function totalFor(t){const a=[...selected].map(k=>price(k,t));return a.some(n=>n===null)?null:a.reduce((sum,n)=>sum+n,0);}
function render(){
 const summary=$('summary-lines');summary.replaceChildren();for(const [key,label] of features){$('price-'+key).textContent=showPrice(price(key,term));if(selected.has(key)){const row=el('div',undefined,'summary-row');row.append(el('span',label),el('strong',showPrice(price(key,term))));summary.append(row);}}
 for(const [key] of terms)$('term-'+key).textContent=showPrice(totalFor(key));
 const total=totalFor(term);$('total').textContent=showPrice(total);$('renew').disabled=term==='lifetime';const renewal=term==='lifetime'?'One-time purchase':$('renew').checked?'Renews '+(term==='monthly'?'monthly':'yearly')+' at the displayed price, subject to checkout confirmation.':'No automatic renewal selected.';
 $('billing-summary').textContent=renewal;$('review-copy').textContent=features.filter(([k])=>selected.has(k)).map(([,t])=>t).join(' + ')+' · '+term+' · '+showPrice(total)+'. '+renewal;
 ['features-step','term-step','review-step'].forEach((id,i)=>$(id).hidden=i!==step);$('step-tag').textContent='Step '+(step+1)+' of 3';$('step-label').textContent=['Choose features','Billing term','Review'][step];$('back').hidden=step===0;$('next').textContent=step===2?'Checkout coming soon':'Continue';$('next').disabled=step===2;
}
$('next').addEventListener('click',()=>{if(step<2){step++;render();}});$('back').addEventListener('click',()=>{if(step>0){step--;render();}});$('renew').addEventListener('change',render);
render();
fetch('https://piano-license-service.piano-lessons-84b215718d.workers.dev/api/v1/pricing',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(value=>{
 if(value.currency!=='USD'||!value.prices)throw Error();
 for(const [key]of features)for(const [t] of terms){const n=value.prices[key]?.[t];if(n!==null&&(!Number.isSafeInteger(n)||n<0))throw Error();}
 catalog=value;$('price-status').textContent='Published USD prices · blank prices are not offered.';render();
}).catch(()=>{$('price-status').textContent='Prices are not yet available. Check back soon.';});
