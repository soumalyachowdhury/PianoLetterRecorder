/* Melodiverse visitor support; no admin privileges. */
(() => {
  if(window.top!==window || document.querySelector('melodiverse-help'))return;
  const endpoint='https://piano-license-service.piano-lessons-84b215718d.workers.dev/api/v1/help-chat';
  const root=document.createElement('melodiverse-help'), shadow=root.attachShadow({mode:'open'});
  document.body.append(root);
  const storage=(()=>{try{return sessionStorage}catch{return null}})();
  const makeId=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
  let session=storage?.getItem('mv-help-id')||makeId();try{storage?.setItem('mv-help-id',session)}catch{}
  shadow.innerHTML=`<style>
    :host{all:initial;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#f7f4ff;position:fixed;right:20px;bottom:20px;z-index:2147483000}*{box-sizing:border-box}
    button,input,textarea,select{font:inherit}button,a{touch-action:manipulation}button{cursor:pointer}button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid #f0b985;outline-offset:2px}
    #launch{display:flex;align-items:center;gap:10px;border:1px solid #ce9c75;border-radius:999px;background:linear-gradient(125deg,#30233f,#191522);color:#fff;padding:12px 17px;box-shadow:0 12px 36px #0007;font-weight:650;font-size:14px}#launch svg{width:22px;height:22px;color:#ecc199}#launch{cursor:grab;touch-action:none;user-select:none}#launch:active,.header:active{cursor:grabbing}
    #panel{display:flex;flex-direction:column;width:min(405px,calc(100vw - 32px));height:min(570px,calc(100dvh - 100px));min-width:0;min-height:0;max-width:100vw;max-height:100dvh;border:1px solid #51445c;border-radius:19px;overflow:hidden;background:#14121e;box-shadow:0 24px 80px #0009;position:relative}
    [hidden]{display:none!important}.header{display:flex;align-items:center;gap:10px;padding:14px 12px 13px;background:linear-gradient(115deg,#342640,#20192b);border-bottom:1px solid #54435c;flex:none;cursor:grab;touch-action:none;user-select:none}.logo{display:grid;place-items:center;width:34px;height:34px;border:1px solid #dab287;border-radius:50%;color:#ecc199;font-size:18px}.header strong{display:block;font-size:15px}.header small{color:#d8c6e5;font-size:11px}.header .spacer{flex:1}.icon{border:0;border-radius:8px;background:#ffffff0d;color:#fff;min-width:30px;height:32px;font-size:17px}.resize{position:absolute;z-index:4;touch-action:none;background:transparent;outline:none}.resize:focus-visible{background:#e9bb9266;outline:2px solid #e9bb92;outline-offset:-2px}.resize[data-edge=n],.resize[data-edge=s]{left:12px;right:12px;height:8px;cursor:ns-resize}.resize[data-edge=n]{top:0}.resize[data-edge=s]{bottom:0}.resize[data-edge=e],.resize[data-edge=w]{top:12px;bottom:12px;width:8px;cursor:ew-resize}.resize[data-edge=e]{right:0}.resize[data-edge=w]{left:0}.resize[data-edge=nw],.resize[data-edge=ne],.resize[data-edge=sw],.resize[data-edge=se]{width:15px;height:15px}.resize[data-edge=nw]{top:0;left:0;cursor:nwse-resize}.resize[data-edge=ne]{top:0;right:0;cursor:nesw-resize}.resize[data-edge=sw]{bottom:0;left:0;cursor:nesw-resize}.resize[data-edge=se]{bottom:0;right:0;cursor:nwse-resize;background:linear-gradient(135deg,transparent 48%,#b8a6c5 49% 53%,transparent 54% 65%,#b8a6c5 66% 70%,transparent 71%)}.actions{display:flex;padding:9px 12px;gap:6px;border-bottom:1px solid #3b3445;flex:none}.actions button,.actions a{font-size:12px;font-weight:600;flex:1;white-space:nowrap;text-align:center;border:1px solid #55475e;padding:8px 4px;border-radius:9px;background:#211b2b;color:#f5e8fa;text-decoration:none}.actions button[aria-pressed=true]{background:#e9bb92;color:#211827;border-color:#e9bb92}
    #messages{padding:14px;overflow:auto;flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain}.bubble{font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;max-width:92%;align-self:flex-start;background:#272135;border:1px solid #393048;padding:10px 12px;border-radius:12px 12px 12px 3px}.bubble.you{align-self:flex-end;background:#3e2f46;border-color:#6b5273;border-radius:12px 12px 3px 12px}.bubble a{color:#f2c49e}.quick{display:flex;flex-wrap:wrap;gap:7px}.quick button{border:1px solid #67546e;background:transparent;color:#e9d1f4;border-radius:999px;font-size:11px;padding:6px 9px}
    form{flex:none;padding:11px 12px 12px;border-top:1px solid #3b3445;display:grid;gap:7px;max-height:70%;overflow:auto}.row{display:flex;gap:6px;align-items:end}.row textarea{flex:1;min-width:0}.send{background:linear-gradient(130deg,#f2d1ae,#d6a3d2);color:#241827;font-size:12px;font-weight:750;border:0;border-radius:9px;padding:11px 14px;min-height:40px}.send:disabled{opacity:.5;cursor:wait}input,textarea,select{width:100%;font-size:13px;background:#0f0d16;color:#fff;border:1px solid #51465e;border-radius:8px;padding:9px;min-height:36px}textarea{resize:vertical;min-height:40px;max-height:40dvh}label{display:grid;gap:4px;font-size:11px;color:#d4c8e2}.notice{display:flex;align-items:flex-start;gap:6px;font-size:10px;color:#bbb0c9;line-height:1.4}.notice input{width:14px;height:14px;min-height:0;margin:1px 0;flex:none;accent-color:#ebbd94}.helptext{font-size:11px;color:#c9bdd5;margin:0}.error{font-size:11px;color:#fbc0ad;min-height:0;line-height:1.4}
    @media(max-width:520px){:host{right:10px;bottom:10px}#panel{width:calc(100vw - 20px);height:min(600px,calc(100dvh - 20px))}.actions{flex-wrap:wrap}.actions button{min-width:55px}.header{padding:12px 10px}}
  </style>
  <button id="launch" aria-expanded="false" aria-label="Open Melodiverse help" title="Click to open, drag to move"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.7-.8L4 21l1.5-4.6A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 11h.01M12 11h.01M16 11h.01" stroke-linecap="round" stroke-width="3"/></svg> Help &amp; chat</button>
  <section id="panel" aria-label="Melodiverse help chat" role="region" hidden>${['n','s','e','w','nw','ne','sw','se'].map(edge=>'<span class="resize" data-edge="'+edge+'" aria-hidden="true"></span>').join('')}<div class="header" title="Drag to move the help window"><span class="logo" aria-hidden="true">♫</span><div><strong>Melodiverse Help</strong><small>Product help &amp; support</small></div><span class="spacer"></span><button type="button" class="icon" id="expand" aria-label="Expand or restore chat" title="Expand or restore">⛶</button><button type="button" class="icon" id="close" aria-label="Minimize chat" title="Minimize">−</button></div>
  <div class="actions"><button data-mode="chat" aria-pressed="true">Chat</button><button data-mode="message" aria-pressed="false">Message</button><button data-mode="report" aria-pressed="false">Report issue</button><button type="button" id="call-pending" title="Call Melodiverse support">Call</button></div>
  <div id="messages" role="log" aria-live="polite"><div class="bubble">Hi! What can I help you with? Ask about Piano Letter Recorder, downloads, features or licenses.</div><div class="quick"><button data-question="How do I download Piano Letter Recorder?">Downloads</button><button data-question="How do I upgrade my license?">Licenses</button><button data-question="What VST products are coming?">VSTs</button></div></div>
  <form id="form"><div id="details" hidden><label>Reply email (required)<input name="email" type="email" maxlength="254" placeholder="you@example.com"></label><label>Name (optional)<input name="name" maxlength="100" autocomplete="name"></label><label>Phone (optional)<input name="phone" type="tel" maxlength="40" autocomplete="tel"></label><label>Relationship<select name="relationship"><option value="visitor">Visitor</option><option value="existing-customer">Existing customer</option><option value="prospective-customer">Prospective customer</option></select></label></div><div class="row"><textarea name="text" rows="2" maxlength="2000" required aria-label="Your message" placeholder="Ask a question…"></textarea><button type="submit" class="send">Send</button></div><label class="notice"><input name="consent" type="checkbox" required> I agree that my messages may be processed by AI and emailed to Melodiverse support after 5 minutes of inactivity. Don't include passwords, codes or license keys.</label><div class="error" role="status"></div></form></section>`;
  const $=s=>shadow.querySelector(s),panel=$('#panel'),launch=$('#launch'),form=$('#form'),messages=$('#messages'),text=form.elements.text,error=$('.error'),send=$('.send');
  let mode='chat',pending=false,retry=null;
  function open(){
    if(!panel.hidden)return;
    const before=root.getBoundingClientRect();panel.hidden=false;launch.hidden=true;
    launch.setAttribute('aria-expanded','true');
    if(positioned)place(before.left,before.top);
    text.focus({preventScroll:true});
  }
  function close(){
    const before=root.getBoundingClientRect();panel.hidden=true;launch.hidden=false;
    launch.setAttribute('aria-expanded','false');
    if(positioned)place(before.left,before.top);
    launch.focus({preventScroll:true});
  }
  $('#call-pending').onclick=()=>{window.MelodiverseContact?.open() || (location.href='tel:+19086672954');};
  let positioned=false,suppressClick=false,restored=null;
  const view=()=>({w:innerWidth,h:innerHeight});
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  function place(x,y){
    const {w,h}=view(),r=root.getBoundingClientRect();positioned=true;
    root.style.right='auto';root.style.bottom='auto';
    root.style.left=clamp(x,0,Math.max(0,w-r.width))+'px';
    root.style.top=clamp(y,0,Math.max(0,h-r.height))+'px';
  }
  function dimensions(w,h){const v=view();panel.style.width=clamp(w,Math.min(260,v.w),v.w)+'px';panel.style.height=clamp(h,Math.min(270,v.h),v.h)+'px';}
  function capture(target,event,callback,done){
    const id=event.pointerId;
    target.setPointerCapture(id);
    const move=e=>{if(e.pointerId===id)callback(e)};
    const end=e=>{if(e.pointerId!==id)return;target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',end);target.removeEventListener('pointercancel',end);target.removeEventListener('lostpointercapture',end);done?.();};
    target.addEventListener('pointermove',move);target.addEventListener('pointerup',end);target.addEventListener('pointercancel',end);target.addEventListener('lostpointercapture',end);
  }
  function drag(target,e){
    if(!e.isPrimary||e.button!==0||(target!==launch&&e.target.closest('button')))return;
    const start=root.getBoundingClientRect(),x=e.clientX,y=e.clientY;let moved=false;
    capture(target,e,ev=>{let dx=ev.clientX-x,dy=ev.clientY-y;if(!moved&&Math.hypot(dx,dy)<5)return;moved=true;ev.preventDefault();place(start.left+dx,start.top+dy);},()=>{if(moved&&target===launch){suppressClick=true;setTimeout(()=>suppressClick=false,0);}});
  }
  launch.addEventListener('pointerdown',e=>drag(launch,e));
  $('.header').addEventListener('pointerdown',e=>drag($('.header'),e));
  launch.onclick=e=>{if(suppressClick){e.preventDefault();return;}open();};
  $('#close').onclick=close;
  $('#expand').onclick=()=>{
    const r=root.getBoundingClientRect(),v=view();
    if(restored){const prior=restored;restored=null;dimensions(prior.width,prior.height);place(prior.left,prior.top);}
    else{restored={left:r.left,top:r.top,width:r.width,height:r.height};dimensions(v.w-20,v.h-20);place(10,10);}
  };
  window.addEventListener('resize',()=>{const r=root.getBoundingClientRect();if(!panel.hidden)dimensions(r.width,r.height);if(positioned)place(r.left,r.top);});
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}});
  function bubble(value,visitor=false){const div=document.createElement('div');div.className='bubble'+(visitor?' you':'');div.textContent=value;messages.append(div);messages.scrollTop=messages.scrollHeight;return div;}
  function setMode(next){mode=next;shadow.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===next)));$('#details').hidden=next==='chat';form.elements.email.required=next!=='chat';text.placeholder=next==='chat'?'Ask a question…':next==='report'?'Describe what happened, device and app version…':'Write your message…';text.focus();}
  window.MelodiverseHelp={openMessage(){open();setMode('message');}};
  shadow.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
  shadow.querySelectorAll('[data-question]').forEach(b=>b.onclick=()=>{setMode('chat');text.value=b.dataset.question;text.focus()});
  form.onsubmit=async e=>{e.preventDefault();if(pending)return;error.textContent='';if(!form.reportValidity())return;
    const value=text.value.trim();if(!value)return;
    const data={session,event:crypto.randomUUID(),action:mode,text:value,email:form.elements.email.value,name:form.elements.name.value,phone:form.elements.phone.value,relationship:form.elements.relationship.value,consent:form.elements.consent.checked,page:location.origin+location.pathname};
    if(retry&&retry.signature===JSON.stringify({...data,event:''}))data.event=retry.event;
    else {retry={signature:JSON.stringify({...data,event:''}),event:data.event};bubble(value,true);}
    pending=true;send.disabled=true;send.textContent='Sending…';const typing=bubble('Working on it…');try{const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Could not send.');typing.textContent=j.answer;text.value='';retry=null;}catch(e){typing.remove();error.textContent=(e.message==='Failed to fetch'?'Support is temporarily unavailable.':e.message)+' You can retry.';}finally{pending=false;send.disabled=false;send.textContent='Send';messages.scrollTop=messages.scrollHeight;}
  };
  // Resize from any edge or corner, always keeping the entire panel on-screen.
  shadow.querySelectorAll('.resize').forEach(handle=>handle.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;e.preventDefault();e.stopPropagation();
    const r=root.getBoundingClientRect(),x=e.clientX,y=e.clientY,edge=handle.dataset.edge;restored=null;
    capture(handle,e,ev=>{
      const v=view(),minW=Math.min(260,v.w),minH=Math.min(270,v.h),dx=ev.clientX-x,dy=ev.clientY-y;
      let l=r.left,t=r.top,right=r.right,bottom=r.bottom;
      if(edge.includes('w'))l=clamp(r.left+dx,0,right-minW);
      if(edge.includes('e'))right=clamp(r.right+dx,l+minW,v.w);
      if(edge.includes('n'))t=clamp(r.top+dy,0,bottom-minH);
      if(edge.includes('s'))bottom=clamp(r.bottom+dy,t+minH,v.h);
      dimensions(right-l,bottom-t);place(l,t);
    });
  }));
})();
