(() => {
  'use strict';
  const PHONE = '+19086672954';
  const EMAIL = 'info@melodiverse.cc';
  function help(){
    let target=window;
    try{if(window.top.location.origin===location.origin)target=window.top;}catch{}
    if(target.MelodiverseHelp){target.MelodiverseHelp.openMessage();return;}
    location.href='mailto:'+EMAIL;
  }
  function open(){
    let dialog=document.querySelector('.mv-contact-dialog');
    if(!dialog){
      dialog=document.createElement('dialog');dialog.className='mv-contact-dialog';
      dialog.setAttribute('aria-label','Call Melodiverse');
      dialog.innerHTML='<div class="mv-contact-top"><h2>Call Melodiverse</h2><button type="button" class="mv-contact-close" aria-label="Close">×</button></div><p>Product help and support</p><div class="mv-contact-number">+1 (908) 667-2954</div><div class="mv-contact-actions"><a class="mv-contact-action" href="tel:'+PHONE+'">Call using your phone</a><button type="button" class="mv-contact-action" data-message>Send a message instead</button><a class="mv-contact-action" href="mailto:'+EMAIL+'">Email us</a></div>';
      document.body.append(dialog);
      dialog.querySelector('.mv-contact-close').onclick=()=>dialog.close();
      dialog.querySelector('[data-message]').onclick=()=>{dialog.close();help();};
    }
    if(!dialog.open)dialog.showModal();
    return true;
  }
  window.MelodiverseContact={open};
  document.querySelectorAll('[data-mv-message]').forEach(btn=>btn.addEventListener('click',help));
  document.querySelectorAll('.mv-contact-line[href^="tel:"]').forEach(link=>link.addEventListener('click',e=>{e.preventDefault();open();}));
})();
