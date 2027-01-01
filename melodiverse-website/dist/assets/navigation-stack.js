/* Melodiverse: preserve page state while opening public product screens. */
(() => {
  'use strict';
  const SERVICE = 'https://piano-license-service.piano-lessons-84b215718d.workers.dev';
  const SITE = location.origin;
  const ADMIN = 'https://pn-license-manager.piano-lessons-84b215718d.workers.dev';
  const portalPrefix='/my-melodiverse/tools/';
  const portalTool = url => url.origin===SITE && (url.pathname===portalPrefix || url.pathname===portalPrefix+'support/');
  const primaryPages = new Set(['/', '/products/', '/my-melodiverse/']);
  const pages = new Set(['/', '/products/', '/products/demo/', '/products/purchase/', '/products/vsts.html', '/products/vsts']);
  const servicePages = new Set(['/', '/privacy', '/download/ios', '/mobile/', '/vst']);
  const files = /^\/(?:download\/(?:windows|mac|android|help|video|chord-guide)|downloads\/releases\/[^?#]+)$/;
  const cleanPath = p => p.replace(/\/index\.html$/, '/') || '/';
  const primary = url => url.origin === SITE && primaryPages.has(cleanPath(url.pathname));
  function route(url) {
    if(portalTool(url)&&location.pathname.startsWith('/my-melodiverse/'))return 'page';
    if (url.origin === ADMIN && location.pathname.startsWith('/my-melodiverse') && (
      (['/support','/support/'].includes(url.pathname) && ['', '#support', '#apps'].includes(url.hash)) ||
      (url.pathname === '/' && ['', '#transactions', '#pricing', '#sandbox'].includes(url.hash))
    )) return 'page';
    if (url.origin === SITE && pages.has(cleanPath(url.pathname))) return 'page';
    if (url.origin === SERVICE && servicePages.has(url.pathname)) return 'page';
    if (url.origin === SERVICE && files.test(url.pathname)) return 'download';
    return '';
  }
  const labels = {
    '/': 'Melodiverse', '/products/':'Products', '/products/demo/':'Product demos',
    '/products/purchase/':'Configure license', '/products/vsts.html':'Melodiverse VST suite', '/products/vsts':'Melodiverse VST suite', '/privacy':'License privacy', '/vst':'VST download & guide hub',
    '/support':'Support & testing', '/support/':'Support & testing', '/download/ios':'iPhone & iPad testing', '/mobile/':'Mobile browser preview'
  };
  const adminLabels = { '#support':'Support', '#apps':'Apps', '#transactions':'Transactions', '#pricing':'Pricing', '#sandbox':'Payment testing', '#financials':'Accountant · P&L', '#users':'Admin users' };
  const label = url => (url.origin === ADMIN||portalTool(url)) ? (adminLabels[url.hash] || ((url.pathname.startsWith('/support')||url.pathname.endsWith('/support/')) ? 'Support' : 'Melodiverse Accountant')) : url.origin === SERVICE && url.pathname === '/' ? 'Official downloads' : labels[cleanPath(url.pathname)] || 'Melodiverse';
  let host;
  try { if (window.top !== window && window.top.location.origin === SITE) host = window.top.MelodiverseNavigation; } catch {}
  function directDownload(url) {
    // An attachment must not replace an open page or generate an empty tab.
    const frame = document.createElement('iframe');
    frame.hidden = true; frame.title = 'File download'; frame.src = url.href;
    document.body.append(frame);
  }
  const css = `
    .mv-layer{box-sizing:border-box;position:fixed;inset:0;margin:auto;border:1px solid #59475d;border-radius:19px;padding:0;background:#15131d;color:#f7f4fb;width:min(1120px,calc(100vw - 64px));height:min(860px,calc(100dvh - 64px));max-width:none;max-height:none;overflow:hidden;box-shadow:0 24px 100px #000b;font:15px/1.4 system-ui,sans-serif}
    .mv-layer[open]{display:flex;flex-direction:column}
    .mv-layer::backdrop{background:rgba(8,7,13,.68);backdrop-filter:blur(2px)}
    .mv-layer-head{display:flex;align-items:center;gap:12px;flex:0 0 auto;min-height:56px;padding:8px 16px;background:#201b29;border-bottom:1px solid #3c3045}
    .mv-layer-title{margin:0;font-size:16px;font-weight:700;flex:1}
    .mv-layer-button{display:inline-flex;align-items:center;gap:8px;justify-content:center;background:#2b2535;color:#fff;border:1px solid #665570;border-radius:9px;padding:9px 14px;font:600 14px system-ui;cursor:pointer}
    .mv-layer-button:hover,.mv-layer-button:focus-visible{background:#45344d;outline:2px solid #f0bd8e;outline-offset:2px}
    .mv-layer iframe{flex:1 1 0;min-height:0;width:100%;border:0;background:#13111a}
    .mv-layer-note{font:12px system-ui;color:#c4bbcf}
    @media(max-width:600px){.mv-layer{width:100vw;height:100dvh;border-radius:0;border:0}.mv-layer-head{padding:8px 10px}.mv-layer-note{display:none}}
  `;
  if (!host && window.top === window) {
    const style = document.createElement('style'); style.textContent=css; document.head.append(style);
    const stack=[]; let oldOverflow;
    function close() {
      const item=stack.pop(); if(!item)return;
      item.dialog.close(); item.dialog.remove();
      if (!stack.length) document.documentElement.style.overflow=oldOverflow;
      try { item.opener?.focus({preventScroll:true}); } catch {}
    }
    function open(raw, opener) {
      let url; try { url=new URL(raw,location.href); } catch {return false;}
      const type=route(url);
      if(type==='download'){directDownload(url);return true;}
      if(type!=='page')return false;
      const same=(a,b)=>a.origin===b.origin&&cleanPath(a.pathname)===cleanPath(b.pathname)&&a.search===b.search&&a.hash===b.hash;
      if(same(url,new URL(location.href))){while(stack.length)close();return true;}
      const previous=stack.findIndex(item=>same(item.url,url));
      if(previous!==-1){while(stack.length>previous+1)close();return true;}
      if(stack.length>=12)return false;
      if(!stack.length){oldOverflow=document.documentElement.style.overflow;document.documentElement.style.overflow='hidden';}
      const dialog=document.createElement('dialog'); dialog.className='mv-layer'; dialog.setAttribute('aria-label',label(url));
      const bar=document.createElement('div'); bar.className='mv-layer-head';
      const heading=document.createElement('h2');heading.className='mv-layer-title';heading.textContent=label(url);
      const note=document.createElement('span');note.className='mv-layer-note';note.textContent='Close to return to the previous screen';
      const button=document.createElement('button');button.className='mv-layer-button';button.type='button';button.textContent='×  Close';button.setAttribute('aria-label','Close '+label(url));
      const frame=document.createElement('iframe');frame.title=label(url);frame.src=url.href;frame.allow='fullscreen';
      bar.append(heading,note,button);
      if(portalTool(url)){const full=document.createElement('a');full.className='mv-layer-button';full.href=url.href;full.textContent='Open full screen';full.addEventListener('click',e=>{e.stopPropagation();location.assign(url.href);e.preventDefault();});bar.insertBefore(full,button);}
      if(url.origin===ADMIN){const login=document.createElement('a');login.className='mv-layer-button';login.href=url.href;login.target='_blank';login.rel='noopener noreferrer';login.textContent='Sign in if needed';bar.insertBefore(login,button);}
      // TestFlight is an external Apple service that can deliberately refuse framing.
      if(url.origin===SERVICE && url.pathname==='/download/ios'){
        const external=document.createElement('a');external.className='mv-layer-button';external.href=url.href;external.target='_blank';external.rel='noopener noreferrer';external.textContent='Open TestFlight externally';bar.insertBefore(external,button);
      }
      dialog.append(bar,frame);document.body.append(dialog);
      stack.push({dialog,frame,url,opener:opener||document.activeElement});
      button.addEventListener('click',close);
      dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
      dialog.showModal();button.focus();
      return true;
    }
    function navigateMain(raw) {
      let url; try { url=new URL(raw,location.href); } catch {return false;}
      if(!primary(url))return false;
      while(stack.length)close();
      if(url.href!==location.href)location.assign(url.href);
      return true;
    }
    host={open,close,navigateMain,isTop: win=>stack.at(-1)?.frame.contentWindow===win};
    Object.defineProperty(window,'MelodiverseNavigation',{value:host});
    window.addEventListener('message',e=>{
      const current=stack.at(-1);
      if(!current||e.origin!==SERVICE||e.source!==current.frame.contentWindow||!e.data||e.data.type!=='melodiverse-navigation')return;
      if(e.data.action==='close')close();
      if(e.data.action==='open'&&typeof e.data.url==='string'){
        let url;try{url=new URL(e.data.url);}catch{return;}
        // The download service sends Home/Products navigation through this bridge.
        if(primary(url) && cleanPath(url.pathname)!=='/my-melodiverse/')navigateMain(url.href);
        else if((url.origin===SERVICE||url.origin===SITE)&&route(url)==='page')open(url.href);
      }
    });
  }
  if(!host)return;
  document.addEventListener('click',e=>{
    const link=e.target.closest?.('a[href]');
    if(!link||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    let url;try{url=new URL(link.href,location.href);}catch{return;}
    // The three links in the header are normal site navigation, including inside dialogs.
    // Leave document-body links on the existing modal stack, even when they link to Products.
    if(primary(url) && link.closest('header nav[aria-label="Main navigation"], header a.brand')) {
      if(window.top!==window && host.navigateMain(url.href)){e.preventDefault();e.stopPropagation();}
      return;
    }
    // In-page anchors stay within their screen; the protected owner workspace
    // and untrusted external services are not embedded.
    if(url.origin===SITE&&cleanPath(url.pathname)===cleanPath(location.pathname)&&url.hash)return;
    if(!route(url))return;
    if(host.open(url.href,link)){e.preventDefault();e.stopPropagation();}
  });
  if(window.top!==window){
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&host.isTop(window)){e.preventDefault();e.stopPropagation();host.close();}});
  }
})();


/* Public support: show launcher only when configured backend responds. */
(()=>{if(window.top!==window||location.pathname.startsWith('/my-melodiverse'))return; const api='https://piano-license-service.piano-lessons-84b215718d.workers.dev/api/v1/help-chat/health';fetch(api,{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{if(!j?.ready)return;const script=document.createElement('script');script.src='/assets/help-widget.js';script.defer=true;document.head.append(script)}).catch(()=>{});})();


