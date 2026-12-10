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
/* Dew storefront shared responsive navigation and site-wide product search */
(()=>{
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=(v,s={})=>String(s.currencyPrefix??'EGP ')+Number(v||0).toLocaleString('en-US')+String(s.currencySuffix||'');
 let dataPromise;
 const data=()=>dataPromise||(dataPromise=fetch('/products.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Products unavailable');return r.json()}).then(x=>({products:(x.products||[]).filter(p=>p.visible!==false),catalogs:x.catalogs||[],pages:x.pages||[],settings:x.settings||{}})));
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
 function addMenu(header,nav){
  // Remove any drawer, scrim, or trigger left behind by older page-specific menus.
  document.querySelectorAll('#dewMobileMenu').forEach(node=>node.remove());
  const triggers=[...document.querySelectorAll('#dewMobileMenuToggle')];
  let btn=triggers.shift()||null;
  triggers.forEach(node=>node.remove());
  if(!btn){btn=document.createElement('button');btn.type='button';btn.id='dewMobileMenuToggle';btn.className='dew-mobile-menu-toggle';btn.innerHTML='<span></span><span></span><span></span>';}
  btn.setAttribute('aria-label','Open menu');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls','dewMobileMenu');
  btn.classList.add('dew-mobile-menu-toggle');
  if(!header.contains(btn))header.insertBefore(btn,header.firstChild);
  const drawer=document.createElement('dialog');drawer.id='dewMobileMenu';drawer.className='dew-mobile-menu';drawer.setAttribute('aria-label','Store navigation');drawer.setAttribute('aria-hidden','true');
  drawer.innerHTML='<div class="dew-mobile-menu-head"><span>MENU</span><button type="button" id="dewMobileMenuClose" aria-label="Close menu">×</button></div><nav></nav><div class="dew-mobile-menu-social"><b>STAY IN THE DEW FAMILY</b><div class="dew-social-links"></div></div>';
  const menuNav=drawer.querySelector('nav');
  const syncMenuLinks=()=>{menuNav.replaceChildren();[...(nav?.querySelectorAll('a')||[])].forEach(link=>{const a=document.createElement('a');a.href=link.getAttribute('href')||link.href;a.append(document.createTextNode(link.textContent.trim()));const arrow=document.createElement('span');arrow.textContent='↗';arrow.setAttribute('aria-hidden','true');a.append(arrow);menuNav.append(a);});};
  const hrefFor=value=>{const url=String(value||'#');if(url.startsWith('#'))return location.pathname==='/'?url:'/'+url;if(/^(https?:|\/|mailto:|tel:)/i.test(url))return url;return '/'+url.replace(/^\.?\//,'');};
  const fallback=[{label:'Shop',url:'/#shop'},{label:'Our Story',url:'/#about'},{label:'Contact',url:'/#contact'}];
  if(nav&&!nav.children.length)nav.innerHTML=fallback.map(x=>'<a href="'+x.url+'">'+x.label+'</a>').join('');
  syncMenuLinks();
  if(nav)new MutationObserver(syncMenuLinks).observe(nav,{childList:true,subtree:true});
  data().then(d=>{
   const h=d.settings?.homepage||{},base=Array.isArray(h.header?.links)&&h.header.links.length?h.header.links:fallback,configured=[],seen=new Set();
   const addLink=item=>{if(!item||!item.label||!item.url)return;const href=hrefFor(item.url),key=href.replace(/\/+$/,'')||'/';if(seen.has(key))return;seen.add(key);configured.push({label:item.label,url:href});};
   base.forEach(addLink);
   // Always include every collection, even when it is not selected as a homepage section
   // or manually added to the Admin header links.
   (d.catalogs||[]).forEach(c=>{const slug=String(c.name||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');if(slug)addLink({label:c.name,url:'collection/'+slug+'/'});});
   (d.pages||[]).filter(p=>p.published&&p.showInHeader).forEach(p=>addLink({label:p.title,url:'page.html?slug='+encodeURIComponent(p.slug)}));
   const configuredHtml=configured.map(x=>'<a href="'+esc(x.url)+'">'+esc(x.label||'')+'</a>').join('');
   menuNav.innerHTML=configuredHtml;
   if(nav){nav.innerHTML=configuredHtml;syncMenuLinks();}
  }).catch(()=>{});
  document.body.append(drawer);
  const close=()=>{if(drawer.open)drawer.close();drawer.classList.remove('is-open');drawer.setAttribute('aria-hidden','true');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label','Open menu');document.body.classList.remove('dew-menu-open')};
  const open=()=>{if(!drawer.open)drawer.showModal();drawer.classList.add('is-open');drawer.setAttribute('aria-hidden','false');btn.setAttribute('aria-expanded','true');btn.setAttribute('aria-label','Close menu');document.body.classList.add('dew-menu-open');drawer.querySelector('#dewMobileMenuClose')?.focus()};
  btn.onclick=()=>drawer.open?close():open();btn.dataset.dewMenuBound='1';drawer.querySelector('#dewMobileMenuClose').onclick=close;
  drawer.addEventListener('click',e=>{if(e.target===drawer)close()});menuNav.addEventListener('click',e=>{if(e.target.closest('a'))close()});
  drawer.addEventListener('close',()=>{drawer.classList.remove('is-open');drawer.setAttribute('aria-hidden','true');btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label','Open menu');document.body.classList.remove('dew-menu-open')});
 }
 function sharedSocialMarkup(settings){
  const digits=value=>String(value||'').replace(/\\D/g,'').replace(/^00/,'');
  const wa=digits(settings.whatsapp||settings.phone);
  const ig=/^https?:\\/\\//i.test(String(settings.instagramUrl||''))?settings.instagramUrl:(settings.instagram?'https://www.instagram.com/'+String(settings.instagram).replace(/^@/,'')+'/':'');
  const fb=/^https?:\\/\\//i.test(String(settings.facebookUrl||''))?settings.facebookUrl:'';
  const items=[
   [wa?'https://wa.me/'+wa:'','WhatsApp','<path d="M20.52 3.48A11.82 11.82 0 0 0 12.08 0C5.5 0 .15 5.35.15 11.93c0 2.1.55 4.16 1.6 5.98L.05 24l6.24-1.64a11.9 11.9 0 0 0 5.78 1.48h.01c6.58 0 11.93-5.35 11.93-11.93 0-3.19-1.24-6.19-3.49-8.43ZM12.08 21.8h-.01a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.7.97.99-3.6-.23-.37a9.87 9.87 0 0 1-1.52-5.28c0-5.45 4.43-9.88 9.88-9.88a9.8 9.8 0 0 1 6.99 2.9 9.8 9.8 0 0 1 2.89 6.99c0 5.45-4.43 9.88-9.89 9.88Z"/><path d="M17.1 14.2c-.28-.14-1.65-.82-1.91-.91-.26-.1-.44-.14-.63.14-.19.28-.72.91-.88 1.1-.16.19-.33.21-.61.07-.28-.14-1.19-.44-2.26-1.4-.84-.75-1.4-1.66-1.57-1.94-.16-.28-.02-.43.12-.57.13-.13.28-.33.42-.49.14-.16.19-.28.28-.47.09-.19.05-.35-.02-.49-.07-.14-.63-1.52-.86-2.08-.23-.54-.46-.47-.63-.48h-.54c-.19 0-.49.07-.75.35-.26.28-.98.96-.98 2.33s1 2.7 1.14 2.89c.14.19 1.97 3 4.78 4.21.67.29 1.19.46 1.59.59.67.21 1.28.18 1.76.11.54-.08 1.65-.68 1.88-1.33.23-.65.23-1.21.16-1.33-.07-.12-.26-.19-.54-.33Z"/>'],
   [ig,'Instagram','<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/>'],
   [fb,'Facebook','<path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4C17 1.2 15.8 1 14.4 1 11.4 1 9.5 2.8 9.5 6.1V9H6v4h3.5v8z"/>']
  ];
  return items.filter(([url])=>/^https?:\\/\\//i.test(String(url||''))).map(([url,name,path])=>'<a class="dew-social-icon" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+name+'" title="'+name+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg></a>').join('');
 }
 function normalizeSharedHeader(header,d){
  if(!header||header.dataset.dewSharedHeader==='1')return;
  const settings=d.settings||{},home=settings.homepage||{},config=home.header||{};
  const oldActions=header.querySelector('.dew-header-actions');
  const preserved=[];
  if(oldActions){
   [...oldActions.children].forEach(node=>{
    if(node.matches('.dew-cart,.lang-switch,[data-preserve-header-action]'))preserved.push(node);
   });
  }
  const oldCart=header.querySelector('.dew-cart');
  if(oldCart&&!preserved.includes(oldCart))preserved.push(oldCart);
  const logo=document.createElement('a');
  logo.className='dew-logo';logo.href='./';logo.setAttribute('aria-label','Dew Skincare home');
  logo.innerHTML=config.logoImage?'<img class="dew-logo-image" src="'+esc(config.logoImage)+'" alt="'+esc(config.logo||'Dew Skincare Egypt')+'">':'<img class="dew-logo-image" src="/dew-logo.svg" alt="Dew Skincare Egypt" width="569" height="207">';
  const nav=document.createElement('nav');nav.setAttribute('aria-label','Main navigation');
  const actions=document.createElement('div');actions.className='dew-header-actions';
  actions.innerHTML=sharedSocialMarkup(settings);
  preserved.forEach(node=>actions.append(node));
  const searchPanel=header.querySelector('#dewHeaderSearch');
  const searchToggle=header.querySelector('#toggleDewSearch');
  header.className='dew-header header-logo-'+esc(config.logoPosition||'center')+' header-nav-'+esc(config.navPosition||'left');
  header.replaceChildren(nav,logo,actions);
  if(searchToggle)actions.append(searchToggle);
  if(searchPanel)header.append(searchPanel);
  header.dataset.dewSharedHeader='1';
 }
 function init(){
  const header=document.querySelector('.dew-header');
  if(!header||header.dataset.dewHeaderPending==='1')return;
  if(header.dataset.dewSharedHeader==='1'){
   const nav=header.querySelector(':scope > nav'),actions=header.querySelector('.dew-header-actions');
   addMenu(header,nav);addSearch(header,actions);return;
  }
  header.dataset.dewHeaderPending='1';
  data().then(d=>{
   if(!header.isConnected)return;
   normalizeSharedHeader(header,d);
   delete header.dataset.dewHeaderPending;
   const nav=header.querySelector(':scope > nav'),actions=header.querySelector('.dew-header-actions');
   addMenu(header,nav);addSearch(header,actions);
  }).catch(error=>{
   delete header.dataset.dewHeaderPending;
   console.warn('DEW shared header could not load store settings; keeping the page header.',error);
   const nav=header.querySelector(':scope > nav')||header.querySelector('.dew-collection-nav');
   let actions=header.querySelector('.dew-header-actions');
   if(!actions){actions=document.createElement('div');actions.className='dew-header-actions';header.append(actions)}
   addMenu(header,nav);addSearch(header,actions);
  });
 }
 if(!document.querySelector('link[rel="stylesheet"][href*="styles.css"]')){const css=document.createElement('link');css.rel='stylesheet';css.href='styles.css?v=20261210-shared-menu-3';css.dataset.dewStorefrontStyles='true';document.head.append(css);}
 // Keep the shared menu attached even when a page renderer replaces its header.
 // A previous one-shot observer could disconnect after the first render, leaving a
 // later replacement header without a working hamburger.
 const bootMenu=()=>{
  const header=document.querySelector('.dew-header');
  if(!header)return false;
  const trigger=header.querySelector('#dewMobileMenuToggle');
  const drawer=document.getElementById('dewMobileMenu');
  if(trigger?.dataset.dewMenuBound==='1'&&drawer)return true;
  try{
   init();
   return !!(header.querySelector('#dewMobileMenuToggle')&&document.getElementById('dewMobileMenu'));
  }catch(error){
   console.error('DEW navigation could not initialize; it will retry.',error);
   return false;
  }
 };
 const menuObserver=new MutationObserver(()=>{bootMenu()});
 if(document.documentElement)menuObserver.observe(document.documentElement,{childList:true,subtree:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bootMenu,{once:true});
 window.addEventListener('load',bootMenu,{once:true});
 bootMenu();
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
 const loadSettings=()=>settingsPromise||(settingsPromise=fetch('/products.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Store settings unavailable');return r.json()}).then(x=>x.settings||{}));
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
   const desiredClass='dew-ann '+(mode==='static'?'is-static':mode==='scroll'?'is-scroll':'is-marquee')+' speed-'+esc(speed);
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
 const socialMarkup=(settings,iconOnly=false)=>{
  const digits=value=>String(value||'').replace(/\D/g,'').replace(/^00/,'');
  const wa=digits(settings.whatsapp||settings.phone);
  const ig=/^https?:\/\//i.test(String(settings.instagramUrl||''))?settings.instagramUrl:(settings.instagram?'https://www.instagram.com/'+String(settings.instagram).replace(/^@/,'')+'/':'');
  const fb=settings.facebookUrl||'';
  const icons=[
   [wa?'https://wa.me/'+wa:'','WhatsApp','<path d="M20.52 3.48A11.82 11.82 0 0 0 12.08 0C5.5 0 .15 5.35.15 11.93c0 2.1.55 4.16 1.6 5.98L.05 24l6.24-1.64a11.9 11.9 0 0 0 5.78 1.48h.01c6.58 0 11.93-5.35 11.93-11.93 0-3.19-1.24-6.19-3.49-8.43ZM12.08 21.8h-.01a9.9 9.9 0 0 1-5.04-1.38l-.36-.21-3.7.97.99-3.6-.23-.37a9.87 9.87 0 0 1-1.52-5.28c0-5.45 4.43-9.88 9.88-9.88a9.8 9.8 0 0 1 6.99 2.9 9.8 9.8 0 0 1 2.89 6.99c0 5.45-4.43 9.88-9.89 9.88Z"/><path d="M17.1 14.2c-.28-.14-1.65-.82-1.91-.91-.26-.1-.44-.14-.63.14-.19.28-.72.91-.88 1.1-.16.19-.33.21-.61.07-.28-.14-1.19-.44-2.26-1.4-.84-.75-1.4-1.66-1.57-1.94-.16-.28-.02-.43.12-.57.13-.13.28-.33.42-.49.14-.16.19-.28.28-.47.09-.19.05-.35-.02-.49-.07-.14-.63-1.52-.86-2.08-.23-.54-.46-.47-.63-.48h-.54c-.19 0-.49.07-.75.35-.26.28-.98.96-.98 2.33s1 2.7 1.14 2.89c.14.19 1.97 3 4.78 4.21.67.29 1.19.46 1.59.59.67.21 1.28.18 1.76.11.54-.08 1.65-.68 1.88-1.33.23-.65.23-1.21.16-1.33-.07-.12-.26-.19-.54-.33Z"/>'],
   [ig,'Instagram','<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/>'],
   [fb,'Facebook','<path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4C17 1.2 15.8 1 14.4 1 11.4 1 9.5 2.8 9.5 6.1V9H6v4h3.5v8z"/>']
  ];
  return icons.filter(([url])=>/^https?:\/\//i.test(String(url||''))).map(([url,name,svg])=>'<a class="dew-social-icon" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+name+'" title="'+name+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+svg+'</svg>'+(iconOnly?'':'<span>'+name+'</span>')+'</a>').join('');
 }
 let dataPromise;
 const loadData=()=>dataPromise||(dataPromise=fetch('/products.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Store settings unavailable');return r.json()}));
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
   const menuSocial=socialMarkup(settings,true),social=socialMarkup(settings,false);
   if(menuNeedsSync){
    let area=menu.querySelector('.dew-mobile-menu-social');
    if(!area){area=document.createElement('div');area.className='dew-mobile-menu-social';menu.append(area);}
    const html='<b>STAY IN THE DEW FAMILY</b><div class="dew-social-links">'+menuSocial+'</div>';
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