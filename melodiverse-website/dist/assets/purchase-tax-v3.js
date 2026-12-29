'use strict';
const features=[
 ['base','Basic','Play instruments, record MIDI, rhythm and vocals, and export your work.'],
 ['lyrics','Lyrics','Turn sung words into editable text, including Roman text.'],
 ['chords','Chord transcription','Convert microphone input into editable chords.'],
 ['melody','Melody transcription','Turn pitched audio into musical notes.'],
 ['lessons','Partner lessons','Share practice material and compare performances.']
];
const terms=[['monthly','Monthly','One month of access'],['yearly','Yearly','One year of access'],['lifetime','Lifetime','One payment, no renewal']];
let selected=new Set(['base']),term=null,step=0,catalog=null,loaded=false,failed=false;
let taxTimer=null,taxAbort=null,lastTaxKey='',taxResult=null;
const $=id=>document.getElementById(id);
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const dollars=x=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x/100);
const price=(key,t)=>t?catalog?.prices?.[key]?.[t]??null:null;
const showPrice=n=>n===null?'—':dollars(n);
const termName=t=>terms.find(x=>x[0]===t)?.[1]||'Not selected';
function choice(key,title,desc,isTerm){
 const label=el('label',undefined,'choose-feature'),i=el('input'),copy=el('span'),p=el('span',undefined,'feature-price');
 i.type=isTerm?'radio':'checkbox';i.id=(isTerm?'term-choice-':'feature-choice-')+key;i.checked=isTerm?key===term:selected.has(key);i.disabled=!isTerm&&key==='base';if(isTerm)i.name='billing';
 const titleEl=el('strong',title,'feature-name');if(key==='base')titleEl.append(el('span','Required','included-label'));
 i.setAttribute('aria-label',title);copy.append(titleEl,el('span',desc,'choice-description'));p.id=(isTerm?'term-':'price-')+key;label.append(i,copy,p);
 i.addEventListener('change',()=>{if(isTerm){term=key;if(key==='lifetime')$('renew').checked=false;}else{i.checked?selected.add(key):selected.delete(key);}render();});return label;
}
features.forEach(f=>$('feature-options').append(choice(...f,false)));
terms.forEach(t=>$('term-options').append(choice(...t,true)));
function totalFor(t){if(!t)return null;const a=[...selected].map(k=>price(k,t));return a.some(n=>n===null)?null:a.reduce((sum,n)=>sum+n,0);}
function render(){
 const summary=$('summary-lines');summary.replaceChildren();
 for(const [key,label] of features){
  const n=price(key,term),p=$('price-'+key);p.textContent=n===null?'':dollars(n);p.hidden=n===null;
  $('feature-choice-'+key).closest('label').classList.toggle('selected',selected.has(key));
  if(selected.has(key)){const row=el('div',undefined,'summary-row');row.append(el('span',label),el('strong',showPrice(n)));summary.append(row);}
 }
 for(const [key] of terms){const n=totalFor(key),p=$('term-'+key);p.textContent=n===null?'Price pending':dollars(n);$('term-choice-'+key).closest('label').classList.toggle('selected',key===term);}
 const total=totalFor(term),renew=term!=='lifetime'&&$('renew').checked;
 $('total').textContent=total===null?(term?'Price pending':'Select billing term'):dollars(total);$('total').dataset.pending=String(total===null);
 $('total-label').textContent=term?'Subtotal (USD, before tax)':'Estimated total';
 $('renew-label').hidden=!term||term==='lifetime';$('renew').disabled=!term||term==='lifetime';
 const billing=!term?'Choose Monthly, Yearly or Lifetime.':termName(term)+' · '+(term==='lifetime'?'One-time purchase':renew?'Automatic renewal':'No automatic renewal');
 $('billing-summary').textContent=billing;$('review-billing').textContent=billing;
 $('review-features').replaceChildren(...features.filter(([k])=>selected.has(k)).map(([,t])=>el('li',t)));
 $('price-status').textContent=failed?'Prices could not be loaded. No payment is available.':!loaded?'Checking published prices…':!term?'Prices appear after you select a billing term.':total===null?'Some selected prices have not been published yet.':'Published prices • Checkout not open yet.';
 ['features-step','term-step','review-step'].forEach((id,i)=>$(id).hidden=i!==step);
 document.querySelectorAll('.step-track li').forEach((item,i)=>{if(i===step)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');item.dataset.done=String(i<step);});
 updateTax();
 $('back').hidden=step===0;$('next').textContent=['Continue to billing','Review plan','Checkout coming soon'][step];$('next').disabled=step===2||(step===1&&!term);
}
function updateTax(){
 const zip=$('tax-zip').value.trim(),subtotal=totalFor(term),key=JSON.stringify([catalog?.revision,term,[...selected].sort(),zip]);
 if(key===lastTaxKey&&taxResult){$('tax-amount').textContent=dollars(taxResult.tax);$('final-amount').textContent=dollars(taxResult.total);return;}
 clearTimeout(taxTimer);taxAbort?.abort();taxResult=null;lastTaxKey='';
 $('tax-amount').textContent='—';$('final-amount').textContent='—';
 if(step!==2||subtotal===null||!/^\d{5}$/.test(zip)){$('tax-status').textContent='Enter a five-digit US ZIP code for a sandbox estimate. No real tax is collected.';return;}
 $('tax-status').textContent='Calculating sandbox tax…';
 taxTimer=setTimeout(async()=>{const controller=new AbortController();taxAbort=controller;
 try{const response=await fetch('https://piano-license-service.piano-lessons-84b215718d.workers.dev/api/v1/tax-preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({country:'US',zip,term,features:[...selected],revision:catalog.revision}),signal:controller.signal});const q=await response.json();if(!response.ok)throw Error(q.error||'Tax estimate unavailable.');if(q.sandbox!==true||q.revision!==catalog.revision||q.subtotal!==subtotal||!Number.isSafeInteger(q.tax)||q.tax<0||q.total!==subtotal+q.tax)throw Error('Tax estimate unavailable.');
 if(controller.signal.aborted)return;taxResult=q;lastTaxKey=key;$('tax-amount').textContent=dollars(q.tax);$('final-amount').textContent=dollars(q.total);$('tax-status').textContent='Stripe sandbox estimate for US ZIP '+zip+(q.tax===0?' · no tax returned under test registrations.':' · no real tax is collected.');
 }catch(e){if(!controller.signal.aborted)$('tax-status').textContent='Sandbox tax estimate unavailable. Please check the ZIP code or try again later.';}},350);
}
$('tax-zip').addEventListener('input',updateTax);
function go(s){step=s;render();document.querySelector('.purchase-main').scrollIntoView({behavior:'smooth',block:'nearest'});}
$('next').addEventListener('click',()=>{if(step<2&&!(step===1&&!term))go(step+1);});
$('back').addEventListener('click',()=>{if(step>0)go(step-1);});$('renew').addEventListener('change',render);
render();
fetch('https://piano-license-service.piano-lessons-84b215718d.workers.dev/api/v1/pricing',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(value=>{
 if(value.currency!=='USD'||!value.prices)throw Error();
 for(const [key]of features)for(const [t] of terms){const n=value.prices[key]?.[t];if(n!==null&&(!Number.isSafeInteger(n)||n<0))throw Error();}
 catalog=value;loaded=true;render();
}).catch(()=>{failed=true;render();});
