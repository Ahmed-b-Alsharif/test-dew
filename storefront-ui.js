/* Meta Pixel: initialize once on every storefront page. The homepage already loads it in index.html. */
if (!window.fbq) {
 !function(f,b,e,v,n,t,s)
 {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
 n.callMethod.apply(n,arguments):n.queue.push(arguments)};
 if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
 n.queue=[];t=b.createElement(e);t.async=!0;
 t.src=v;s=b.getElementsByTagName(e)[0];
 s.parentNode.insertBefore(t,s)}(window, document,'script',
 'https://connect.facebook.net/en_US/fbevents.js');
 fbq('init', '3707742909503050');
 fbq('track', 'PageView');
}
/* Shared Meta event helper; flushes events queued by page scripts that load first. */
window.dewMetaTrack=function(event,params){if(typeof window.fbq==='function')window.fbq('track',event,params||{});else(window.dewMetaPendingEvents||(window.dewMetaPendingEvents=[])).push({event,params:params||{}});};
if(typeof window.fbq==='function'&&Array.isArray(window.dewMetaPendingEvents)){window.dewMetaPendingEvents.splice(0).forEach(item=>window.fbq('track',item.event,item.params||{}));}
/* Dew storefront shared mobile menu and site-wide product search */
(()=>{
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=(v,s={})=>String(s.currencyPrefix??'EGP ')+Number(v||0).toLocaleString('en-US')+String(s.currencySuffix||'');
 let dataPromise;
 const data=()=>dataPromise||(dataPromise=fetch('/products.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Products unavailable');return r.json()}).then(x=>({products:(x.products||[]).filter(p=>p.visible!==false),catalogs:x.catalogs||[],settings:x.settings||{}})));
 const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg>';
 function addSearch(header,actions){
  if(header.querySelector('#toggleDewSearch'))return;
  const btn=document.createElement('button');btn.type='button';btn.id='toggleDewSearch';btn.className='dew-search-toggle';btn.setAttribute('aria-label','Search products');btn.setAttribute('aria-expanded','false');btn.title='Search';btn.innerHTML=icon;const cart=actions.querySelector('#openCart');if(cart)cart.insertAdjacentElement('afterend',btn);else actions.insertBefore(btn,actions.firstChild);
  const panel=document.createElement('div');panel.id='dewHeaderSearch';panel.className='dew-header-search';panel.hidden=true;panel.innerHTML='<div class="dew-search-box"><span aria-hidden="true">⌕</span><input id="dewSearch" type="search" placeholder="Search products" autocomplete="off" aria-label="Search products"><button id="clearDewSearch" type="button" aria-label="Clear search" hidden>×</button><button id="closeDewSearch" type="button" aria-label="Close search">×</button></div><div class="dew-search-suggestions" id="dewSearchSuggestions" hidden></div>';header.append(panel);
  const input=panel.querySelector('#dewSearch'),suggest=panel.querySelector('#dewSearchSuggestions'),clear=panel.querySelector('#clearDewSearch'),close=()=>{panel.hidden=true;btn.setAttribute('aria-expanded','false')};
  btn.onclick=()=>{panel.hidden=!panel.hidden;btn.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)input.focus()};
  panel.querySelector('#closeDewSearch').onclick=close;clear.onclick=()=>{input.value='';input.dispatchEvent(new Event('input'));input.focus()};
  input.oninput=async()=>{const term=input.value.trim().toLowerCase();clear.hidden=!term;if(!term){suggest.hidden=true;suggest.innerHTML='';return}suggest.hidden=false;suggest.innerHTML='<p class="dew-search-loading">Searching…</p>';try{const d=await data(),matches=d.products.filter(p=>{const c=(d.catalogs||[]).find(x=>String(x.id)===String(p.catalog));const v=(p.variants||[]).map(x=>Object.values(x.options||{}).join(' ')).join(' ');return (String(p.name||'')+' '+String(p.tags||'')+' '+String(c?.name||'')+' '+v).toLowerCase().includes(term)}).slice(0,7);suggest.innerHTML=matches.map(p=>{const h=p.shopifyHandle||String(p.name||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),price=Number(p.salePrice)>0&&Number(p.salePrice)<Number(p.price)?p.salePrice:p.price;return '<a href="./'+encodeURIComponent(h)+'">'+(p.images?.[0]?'<img src="'+esc(p.images[0])+'" alt="" loading="lazy">':'<span class="dew-suggest-placeholder">D</span>')+'<span><b>'+esc(p.name)+'</b><small>'+esc(money(price,d.settings))+'</small></span><i>↗</i></a>'}).join('')||'<p class="dew-search-no-results">No products found.</p>'}catch{suggest.innerHTML='<p class="dew-search-no-results">Search is temporarily unavailable.</p>'}};
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 }
 function populateMenuSocial(drawer){
  const social=drawer.querySelector('.dew-social-links');
  const footer=drawer.querySelector('.dew-mobile-menu-social');
  if(!social||!footer)return;
  social.innerHTML='';
  footer.querySelector('.dew-menu-contact-line')?.remove();
  const socialMarkup=(url,name,svg)=>/^https?:\/\//i.test(String(url||''))?'<a class="dew-social-icon" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+name+'" title="'+name+'">'+svg+'</a>':'';
  const whatsappSvg='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.52 3.48A11.82 11.82 0 0 0 12.08 0C5.5 0 .15 5.35.15 11.93c0 2.1.55 4.16 1.6 5.98L.05 24l6.24-1.64a11.9 11.9 0 0 0 5.78 1.48h.01c6.58 0 11.93-5.35 11.93-11.93 0-3.19-1.24-6.19-3.49-8.43ZM12.08 21.8h-.01a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.7.97.99-3.6-.23-.37a9.87 9.87 0 0 1-1.52-5.28c0-5.45 4.43-9.88 9.88-9.88a9.8 9.8 0 0 1 6.99 2.9 9.8 9.8 0 0 1 2.89 6.99c0 5.45-4.43 9.88-9.89 9.88Zm5.42-7.4c-.3-.15-1.76-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.95 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.48-1.75-1.65-2.05-.18-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.38-.02-.53-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.8.38-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.3.18-1.42-.08-.13-.28-.2-.58-.35Z"/></svg>';
  const instagramSvg='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/></svg>';
  const facebookSvg='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4C17 1.2 15.8 1 14.4 1 11.4 1 9.5 2.8 9.5 6.1V9H6v4h3.5v8z"/></svg>';
  const digits=value=>String(value||'').replace(/\D/g,'').replace(/^00/,'');
  const formatPhone=value=>{const d=digits(value);if(!d)return '';if(d.startsWith('20')&&d.length===12)return '+20 '+d.slice(2,5)+' '+d.slice(5,8)+' '+d.slice(8);return String(value).trim()};
  const instagramHandle=value=>{const raw=String(value||'').trim();if(!raw)return '';try{const u=new URL(/^https?:\/\//i.test(raw)?raw:'https://instagram.com/'+raw.replace(/^@/,''));const part=u.pathname.split('/').filter(Boolean)[0];return part?'@'+part.replace(/^@/,''):''}catch{return raw.startsWith('@')?raw:'@'+raw}};
  data().then(d=>{
    const s=d.settings||{};
    const wa=digits(s.whatsapp||s.phone);
    const phone=s.phone||s.whatsapp||'';
    const igUrl=/^https?:\/\//i.test(String(s.instagramUrl||''))?s.instagramUrl:(s.instagram?('https://www.instagram.com/'+String(s.instagram).replace(/^@/,'')+'/'):'');
    const fbUrl=s.facebookUrl||'';
    social.innerHTML=socialMarkup(wa?'https://wa.me/'+wa:'','WhatsApp',whatsappSvg)+socialMarkup(igUrl,'Instagram',instagramSvg)+socialMarkup(fbUrl,'Facebook',facebookSvg);
    const contact=document.createElement('div');contact.className='dew-menu-contact-line';
    if(phone){const tel=document.createElement('a');tel.className='dew-menu-phone';tel.href='tel:'+digits(phone);tel.textContent=formatPhone(phone);contact.append(tel)}
    const handle=instagramHandle(s.instagram||s.instagramUrl);
    if(handle&&igUrl){const dot=document.createElement('span');dot.className='dew-menu-contact-dot';dot.textContent='·';contact.append(dot);const tag=document.createElement('a');tag.className='dew-menu-instagram-handle';tag.href=igUrl;tag.target='_blank';tag.rel='noopener noreferrer';tag.textContent=handle;contact.append(tag)}
    footer.append(contact);
    footer.hidden=!social.children.length&&!phone&&!handle;
  }).catch(()=>{footer.hidden=true});
 }
 function addMenu(header,nav){
  let btn=header.querySelector('#dewMobileMenuToggle');
  if(!btn){btn=document.createElement('button');btn.type='button';btn.id='dewMobileMenuToggle';btn.className='dew-mobile-menu-toggle';btn.setAttribute('aria-label','Open menu');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls','dewMobileMenu');btn.innerHTML='<span></span><span></span><span></span>';header.insertBefore(btn,header.firstChild);}
  const existingDrawer=document.getElementById('dewMobileMenu');if(existingDrawer){populateMenuSocial(existingDrawer);return;}
  const drawer=document.createElement('dialog');drawer.id='dewMobileMenu';drawer.className='dew-mobile-menu';drawer.setAttribute('aria-label','Store navigation');drawer.setAttribute('aria-hidden','true');drawer.innerHTML='<div class="dew-mobile-menu-head"><span>MENU</span><button type="button" id="dewMobileMenuClose" aria-label="Close menu">×</button></div><nav></nav><div class="dew-mobile-menu-social"><b>FOLLOW DEW</b><div class="dew-social-links" id="dewMenuSocialLinks"></div></div>';
  const menuNav=drawer.querySelector('nav');
  [...(nav?.querySelectorAll('a')||[])].forEach(link=>{const a=document.createElement('a');a.href=link.href;a.append(document.createTextNode(link.textContent.trim()));const arrow=document.createElement('span');arrow.textContent='↗';arrow.setAttribute('aria-hidden','true');a.append(arrow);menuNav.append(a)});
  populateMenuSocial(drawer);
  document.body.append(drawer);
  const close=()=>{if(drawer.open)drawer.close();drawer.classList.remove('is-open');drawer.setAttribute('aria-hidden','true');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label','Open menu');document.body.classList.remove('dew-menu-open')};
  const open=()=>{if(!drawer.open)drawer.showModal();drawer.classList.add('is-open');drawer.setAttribute('aria-hidden','false');btn.setAttribute('aria-expanded','true');btn.setAttribute('aria-label','Close menu');document.body.classList.add('dew-menu-open');drawer.querySelector('#dewMobileMenuClose')?.focus()};
  btn.onclick=()=>drawer.open?close():open();drawer.querySelector('#dewMobileMenuClose').onclick=close;drawer.addEventListener('click',e=>{if(e.target===drawer)close()});menuNav.querySelectorAll('a').forEach(a=>a.addEventListener('click',close));drawer.addEventListener('close',()=>{drawer.classList.remove('is-open');drawer.setAttribute('aria-hidden','true');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label','Open menu');document.body.classList.remove('dew-menu-open')});
 }
 function init(){
  const header=document.querySelector('.dew-header');
  if(header){const nav=header.querySelector(':scope > nav')||header.querySelector('.dew-collection-nav');let actions=header.querySelector('.dew-header-actions');if(!actions){actions=document.createElement('div');actions.className='dew-header-actions';header.append(actions)}addMenu(header,nav);addSearch(header,actions);return}

 }
 if(!document.querySelector('link[rel="stylesheet"][href*="styles.css"]')){const css=document.createElement('link');css.rel='stylesheet';css.href='styles.css?v=20261210-menu-footer-2';css.dataset.dewStorefrontStyles='true';document.head.append(css);}
 let menuInitDone=false;const bootMenu=()=>{if(menuInitDone)return true;if(!document.querySelector('.dew-header'))return false;menuInitDone=true;init();return true};if(!bootMenu()){const menuObserver=new MutationObserver(()=>{if(bootMenu())menuObserver.disconnect()});menuObserver.observe(document.documentElement,{childList:true,subtree:true});document.addEventListener('DOMContentLoaded',bootMenu,{once:true});}
})();
 function setupStickyAnnouncementBar(){
  const sync=()=>{
   const bar=document.querySelector('.dew-ann');
   const height=bar&&getComputedStyle(bar).display!=='none'?Math.ceil(bar.getBoundingClientRect().height):0;
   document.documentElement.style.setProperty('--dew-ann-height',height+'px');
  };
  sync();
  if('ResizeObserver' in window){
   const resize=new ResizeObserver(sync);
   const watch=()=>{const bar=document.querySelector('.dew-ann');if(bar){resize.disconnect();resize.observe(bar);}sync();};
   watch();
   new MutationObserver(watch).observe(document.body,{childList:true,subtree:true});
  }else{
   new MutationObserver(sync).observe(document.body,{childList:true,subtree:true});
   window.addEventListener('resize',sync,{passive:true});
  }
  window.addEventListener('load',sync,{once:true});
 }
 function ensureAnnouncementBar(){
  if(document.querySelector('.dew-ann')||document.getElementById('app')||document.getElementById('productApp'))return;
  data().then(({settings})=>{
   if(document.querySelector('.dew-ann')||document.getElementById('app')||document.getElementById('productApp'))return;
   const h=settings.homepage||{},a=h.announcement||{};
   if(a.show===false)return;
   const messages=(Array.isArray(a.messages)?a.messages:[a.text||'']).filter(Boolean);
   if(!messages.length)return;
   const mode=a.mode||'static',speed=a.speed||'normal';
   const group='<div class="dew-ann-group">'+messages.map(m=>'<span>'+esc(m)+'</span>').join('<i aria-hidden="true">•</i>')+'</div>';
   const bar=document.createElement('div');bar.className='dew-ann '+(mode==='scroll'?'is-scroll':mode==='marquee'?'is-marquee':'is-static')+' speed-'+esc(speed);
   const link=document.createElement('a');link.href=a.link||'./#shop';
   link.innerHTML=mode==='static'?messages.map(m=>'<span>'+esc(m)+'</span>').join(' · '):'<div class="dew-ann-track">'+group+group+'</div>';
   bar.append(link);document.body.insertBefore(bar,document.body.firstChild);
  }).catch(()=>{});
 }
 setupStickyAnnouncementBar();

/* Render the exact homepage announcement bar on every customer page except the order receipt. */
(()=>{
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let settingsPromise;
 const loadSettings=()=>settingsPromise||(settingsPromise=fetch('products.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Store settings unavailable');return r.json()}).then(x=>x.settings||{}));
 const apply=async()=>{
  const receipt=document.querySelector('.dew-success-page');
  const bars=[...document.querySelectorAll('.dew-ann')];
  let bar=bars.shift()||null;
  if(document.getElementById('app'))return;
  if(receipt){bars.forEach(x=>x.remove());bar?.remove();return;}
  bars.forEach(x=>x.remove());
  try{
   const settings=await loadSettings(),a=settings.homepage?.announcement||{};
   if(a.show===false){document.querySelectorAll('.dew-ann').forEach(x=>x.remove());return;}
   const messages=(Array.isArray(a.messages)?a.messages:[a.text||'']).filter(Boolean);
   if(!messages.length){document.querySelectorAll('.dew-ann').forEach(x=>x.remove());return;}
   const mode=a.mode||'static',speed=a.speed||'normal';
   const group='<div class="dew-ann-group">'+Array.from({length:32},()=>messages.map(m=>'<span>'+esc(m)+'</span>').join('<i aria-hidden="true">•</i>')).join('<i aria-hidden="true">✦</i>')+'</div>';
   const content=mode==='static'?messages.map(m=>'<span>'+esc(m)+'</span>').join(' · '):'<div class="dew-ann-track">'+group+group+'</div>';
   if(!bar){bar=document.createElement('div');const anchor=document.querySelector('.dew-header,.top');const parent=anchor?.parentNode||document.body;if(anchor)parent.insertBefore(bar,anchor);else parent.insertBefore(bar,parent.firstChild);}
   const desiredClass='dew-ann '+(mode==='static'?'is-static':'is-marquee')+' speed-'+esc(speed);
   const desiredHtml='<a href="'+esc(a.link||'#shop')+'">'+content+'</a>';
   if(bar.className!==desiredClass)bar.className=desiredClass;
   if(bar.innerHTML!==desiredHtml)bar.innerHTML=desiredHtml;
  }catch(e){/* Keep the page usable if store settings cannot be loaded. */}
 };
 let queued=false;
 const schedule=()=>{if(queued)return;queued=true;Promise.resolve().then(()=>{queued=false;apply()})};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
 new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});
})();

/* Keep storefront footers in sync after async page templates render. Checkout and receipt are excluded. */
(()=>{
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const socialMarkup=settings=>{
  const items=[
   ['instagramUrl','Instagram','<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/>'],
   ['facebookUrl','Facebook','<path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4C17 1.2 15.8 1 14.4 1 11.4 1 9.5 2.8 9.5 6.1V9H6v4h3.5v8z"/>']
  ];
  return items.filter(([key])=>/^https?:\/\//i.test(String(settings[key]||''))).map(([key,name,svg])=>'<a class="dew-social-icon" href="'+esc(settings[key])+'" target="_blank" rel="noopener noreferrer" aria-label="'+name+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+svg+'</svg><span>'+name+'</span></a>').join('');
 };
 let dataPromise;
 const loadData=()=>dataPromise||(dataPromise=fetch('products.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Store settings unavailable');return r.json()}));
 let running=false,queued=false;
 const sync=async()=>{
  if(running||document.body.classList.contains('dew-checkout-page')||document.querySelector('.dew-success-page'))return;
  const hasPendingFooter=[...document.querySelectorAll('.dew-footer')].some(el=>el.dataset.dewFooterReady!=='1');
  const initialMenu=document.querySelector('#dewMobileMenu');
  if(!hasPendingFooter&&(!initialMenu||initialMenu.dataset.dewSocialReady==='1'))return;
  running=true;
  try{
   const data=await loadData(),settings=data.settings||{},home=settings.homepage||{},footer=home.footer||{};
   const footers=[...document.querySelectorAll('.dew-footer')].filter(el=>el.dataset.dewFooterReady!=='1');
   const menu=document.querySelector('#dewMobileMenu');
   const menuNeedsSync=menu&&menu.dataset.dewSocialReady!=='1';
   const social=socialMarkup(settings);
   if(menuNeedsSync){
    let area=menu.querySelector('.dew-mobile-menu-social');
    if(!area){area=document.createElement('div');area.className='dew-mobile-menu-social';menu.append(area);}
    const html='<b>FOLLOW DEW</b><div class="dew-social-links">'+(social||'<span class="dew-social-empty">Follow Dew on social media</span>')+'</div>';
    if(area.innerHTML!==html)area.innerHTML=html;
    menu.dataset.dewSocialReady='1';
   }
   footers.forEach(el=>{
    if(footer.show===false){el.hidden=true;el.dataset.dewFooterReady='1';return;}
    el.hidden=false;
    if(!el.id)el.id='contact';
    let about=el.querySelector('.dew-footer-about');
    if(!about){about=document.createElement('div');about.className='dew-footer-about';el.prepend(about);}
    const aboutHtml='<h3>About Dew</h3><p>'+esc(footer.about||'')+'</p>';
    if(about.innerHTML!==aboutHtml)about.innerHTML=aboutHtml;
    let socials=el.querySelector('.dew-footer-social');
    if(!socials){socials=document.createElement('div');socials.className='dew-footer-social';about.after(socials);}
    if(socials.innerHTML!==social)socials.innerHTML=social;
    let nav=el.querySelector('nav');
    if(!nav){nav=document.createElement('nav');socials.after(nav);}
    const links=[...(Array.isArray(footer.links)?footer.links:[]),...(data.pages||[]).filter(p=>p.published&&p.showInFooter).map(p=>({label:p.title,url:'page.html?slug='+encodeURIComponent(p.slug)}))];
    const navHtml=links.map(x=>'<a href="'+esc(x.url)+'">'+esc(x.label)+'</a>').join('');
    if(nav.innerHTML!==navHtml)nav.innerHTML=navHtml;
    let small=el.querySelector('small');
    if(!small){small=document.createElement('small');el.append(small);}
    const copyright='© '+new Date().getFullYear()+' '+(settings.storeName||'Dew Skincare')+'. '+(footer.copyright||'All rights reserved.');
    if(small.textContent!==copyright)small.textContent=copyright;
    el.dataset.dewFooterReady='1';
   });
  }catch(e){/* Retry if settings are temporarily unavailable. */}
  finally{running=false;}
 };
 const schedule=()=>{if(queued)return;queued=true;Promise.resolve().then(()=>{queued=false;sync()})};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
 new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});
})();