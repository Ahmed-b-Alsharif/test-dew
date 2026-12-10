const root=document.getElementById('collectionApp');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'EGP '+Number(n||0).toLocaleString('en-US');
const variants=p=>(Array.isArray(p.variants)?p.variants:[]).filter(v=>v&&v.id);
const multiOptions=p=>(p.options||[]).some(o=>Array.isArray(o.values)&&new Set(o.values.map(v=>String(v).trim()).filter(Boolean)).size>1);
const hasChoices=p=>multiOptions(p);
const stock=p=>variants(p).length?variants(p).reduce((n,v)=>n+Math.max(0,Number(v.stock||0)),0):Math.max(0,Number(p.stock||0));
const effectivePrice=v=>Number(v?.salePrice)>0&&Number(v.salePrice)<Number(v.price)?Number(v.salePrice):Number(v?.price||0);
function priceRange(values){
 const prices=values.map(Number).filter(n=>Number.isFinite(n)&&n>0);
 if(!prices.length)return '';
 const min=Math.min(...prices),max=Math.max(...prices);
 return min===max?money(min):money(min)+' – '+money(max);
}
function productPrice(p){
 const vs=variants(p),prices=vs.length?vs.map(effectivePrice):[effectivePrice(p)];
 return priceRange(prices)||money(p.price);
}
function productOriginalPrice(p){
 const vs=variants(p),prices=vs.length?vs.map(v=>Number(v.price||0)):[Number(p.price||0)];
 return priceRange(prices);
}
function productHasSale(p){
 return variants(p).length
  ? variants(p).some(v=>Number(v.salePrice)>0&&Number(v.salePrice)<Number(v.price))
  : Number(p.salePrice)>0&&Number(p.salePrice)<Number(p.price);
}
function optimizedImage(src,width=1000){try{const u=new URL(src,location.href);if(u.hostname.endsWith('cdn.shopify.com')){u.searchParams.set('width',String(width));u.searchParams.set('format','webp');return u.href}}catch{}return src}
function picture(src,name,width=1000){return src?'<img src="'+esc(optimizedImage(src,width))+'" alt="'+esc(name)+'" loading="lazy" decoding="async">':'<div class="dew-placeholder"><b>DEW</b></div>'}
function responsivePicture(src,name,width=800){if(!src)return picture(src,name,width);try{const u=new URL(src,location.href),m=u.pathname.match(/\/images\/shopify\/([^/]+)\.(?:png|jpe?g|webp)$/i);if(m){const set=[360,640,960].map(w=>'/images/responsive/'+m[1]+'-'+w+'.webp '+w+'w').join(', ');return '<picture><source type="image/webp" srcset="'+set+'" sizes="(max-width: 700px) 46vw, 30vw"><img src="'+esc(optimizedImage(src,width))+'" alt="'+esc(name)+'" loading="lazy" decoding="async"></picture>'}}catch{}return picture(src,name,width)}
function productCard(p){
 const sold=stock(p)<1,choice=hasChoices(p),url=encodeURIComponent(p.shopifyHandle||p.name.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))+'/';
 const actions=sold?'<button class="dew-collection-disabled" disabled>Sold out</button>':choice?'<a class="dew-collection-choose" href="'+url+'">Choose option</a>':'<button class="dew-collection-add" type="button" data-collection-add="'+esc(p.id)+'">Add to cart</button><button class="dew-collection-buy" type="button" data-collection-buy="'+esc(p.id)+'">Buy now</button>';
 return '<article class="dew-collection-card"><a class="dew-collection-product-link" href="'+url+'"><div class="dew-collection-product-photo">'+responsivePicture(p.images?.[0],p.name,800)+(sold?'<span class="dew-sold-out-badge">SOLD OUT</span>':'')+'<span class="dew-collection-photo-tag">DEW SKINCARE</span></div><div class="dew-collection-product-copy"><h3>'+esc(p.name)+'</h3><div class="dew-product-prices">'+(productHasSale(p)?'<del>'+productOriginalPrice(p)+'</del>':'')+'<strong'+(productHasSale(p)?' class="is-sale"':'')+'>'+productPrice(p)+'</strong></div></div></a><div class="dew-collection-actions '+(choice?'has-choice':'')+'">'+actions+'</div></article>';
}
async function boot(){
 try{
  const S=await(await fetch('products.json',{cache:'no-cache'})).json();try{const r=await fetch('https://dew-orders-api.aalshari.workers.dev/api/inventory',{cache:'no-store'}),j=await r.json();if(r.ok&&j.ok){const m=new Map(j.items.map(x=>[String(x.productId)+'::'+String(x.variantId||''),Number(x.stock)||0]));for(const p of S.products||[]){if(p.variants?.length){for(const v of p.variants){const k=String(p.id)+'::'+String(v.id);if(m.has(k))v.stock=m.get(k);}p.stock=p.variants.reduce((n,v)=>n+Math.max(0,Number(v.stock)||0),0);}else{const k=String(p.id)+'::';if(m.has(k))p.stock=m.get(k);}}}}catch(e){console.warn('Live inventory could not be refreshed; checkout will verify stock.',e)}
  const params=new URLSearchParams(location.search);
  const id=params.get('id');
  const collectionSlug=window.DEW_COLLECTION_SLUG||params.get('collection');
  const slugify=value=>String(value||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const c=(S.catalogs||[]).find(x=>(id&&String(x.id)===String(id))||(collectionSlug&&slugify(x.name)===collectionSlug));
  if(!c){root.innerHTML='<main class="dew-main"><p><a href="./">← Back to store</a></p><h1>Collection not found</h1><p>This collection may have been removed.</p></main>';return;}
  const ids=Array.isArray(c.productIds)?c.productIds:(S.products||[]).filter(p=>p.catalog===c.id).map(p=>p.id);
  const products=(S.products||[]).filter(p=>p.visible&&ids.includes(p.id));
  const store=S.settings||{},H=store.homepage||{},header=H.header||{};
  // Use the exact theme saved for the homepage so collection pages stay in sync with it.
  const theme=H.theme||{};
  for(const key of ['green','cream','ink','accent'])if(theme[key])document.documentElement.style.setProperty('--dew-'+key,theme[key]);
  if(theme.cream)document.body.style.backgroundColor=theme.cream;
  const logo=header.logoImage?'<img class="dew-logo-image" src="'+esc(optimizedImage(header.logoImage,360))+'" alt="'+esc(header.logo||'Dew')+'">':"<img class=\"dew-logo-image\" src=\"dew-logo.svg\" alt=\"Dew Skincare Egypt\" width=\"569\" height=\"207\">";
  const social=(store.instagramUrl&&/^https?:\/\//i.test(store.instagramUrl)?'<a class="dew-social-icon" href="'+esc(store.instagramUrl)+'" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/></svg></a>':'')+(store.facebookUrl&&/^https?:\/\//i.test(store.facebookUrl)?'<a class="dew-social-icon" href="'+esc(store.facebookUrl)+'" target="_blank" rel="noopener noreferrer" aria-label="Facebook"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4C17 1.2 15.8 1 14.4 1 11.4 1 9.5 2.8 9.5 6.1V9H6v4h3.5v8z"/></svg></a>':'');
  document.title=c.name+' | '+(store.storeName||'Dew Skincare');
  const collectionUrl='https://dewskincaree.com/collection/'+encodeURIComponent(String(c.name||'collection').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))+'/';const collectionDescription='Explore the '+c.name+' collection from Dew Skincare, natural skincare made in Egypt.';const setCollectionMeta=(sel,attr,val)=>{let el=document.head.querySelector(sel);if(!el){el=document.createElement('meta');el.setAttribute(attr==='property'?'property':'name',attr);document.head.appendChild(el)}el.content=val};setCollectionMeta('meta[name="description"]','name',collectionDescription);setCollectionMeta('meta[property="og:title"]','property',document.title);setCollectionMeta('meta[property="og:description"]','property',collectionDescription);setCollectionMeta('meta[property="og:url"]','property',collectionUrl);setCollectionMeta('meta[property="og:type"]','property','website');setCollectionMeta('meta[name="twitter:card"]','name','summary_large_image');setCollectionMeta('meta[name="twitter:title"]','name',document.title);setCollectionMeta('meta[name="twitter:description"]','name',collectionDescription);let collectionCanonical=document.head.querySelector('link[rel="canonical"]');if(!collectionCanonical){collectionCanonical=document.createElement('link');collectionCanonical.rel='canonical';document.head.appendChild(collectionCanonical);}collectionCanonical.href=collectionUrl;
  const transparent='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';const desktop=c.desktopImageRemoved?'':(c.desktopImage||c.image||c.mobileImage||'');const mobile=c.mobileImageRemoved?'':(c.mobileImage||c.image||c.desktopImage||'');const heroImage=desktop||mobile;
  root.innerHTML='<header class="dew-header dew-collection-header header-logo-'+esc(header.logoPosition||'center')+' header-nav-'+esc(header.navPosition||'left')+'"><button class="dew-mobile-menu-toggle" id="dewMobileMenuToggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="dewMobileMenu"><span></span><span></span><span></span></button><nav class="dew-collection-nav" aria-label="Main navigation"></nav><a class="dew-logo" href="./">'+logo+'</a><div class="dew-header-actions">'+social+'<button class="dew-cart dew-collection-cart" id="openCart" type="button" aria-label="Open shopping cart" title="Shopping cart"><svg class="dew-cart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 1.9-1.4L22 8H6"/><circle cx="10" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/></svg><b id="cartCount">'+(window.Cart?.count?.()||0)+'</b></button></div></header><main class="dew-main dew-collection-page"><section class="dew-collection-hero dew-collection-hero-simple"><div class="dew-collection-hero-heading"><a class="dew-collection-back" href="./">← Back to all collections</a><h1>'+esc(c.name)+'</h1></div><div class="dew-collection-hero-art">'+(heroImage?'<picture class="dew-collection-responsive-picture"><source media="(max-width: 700px)" srcset="'+(mobile?esc(optimizedImage(mobile,1000)):transparent)+'"><source media="(min-width: 701px)" srcset="'+(desktop?esc(optimizedImage(desktop,1800)):transparent)+'"><img src="'+esc(optimizedImage(desktop||mobile,1800))+'" alt="'+esc(c.name)+'" loading="eager" decoding="async"></picture>':'<div class="dew-collection-art-fallback"><b>'+esc(c.name)+'</b></div>')+'</div></section><div class="dew-collection-section-heading"><div><span class="dew-kicker">SHOP THE COLLECTION</span><h2>Find your favourites</h2></div><span class="dew-collection-count">'+products.length+' ITEMS</span></div><div class="dew-collection-grid" id="collectionProductGrid">'+products.map(productCard).join('')+'</div>'+(products.length?'':'<div class="dew-empty dew-collection-empty"><h3>Something lovely is on its way</h3><p>No products have been added to this collection yet.</p></div>')+'</main><footer class="dew-footer"><div class="dew-footer-about"><h3>About Dew</h3><p>Natural skincare, made with love in Egypt.</p></div><div class="dew-footer-social"></div><nav></nav><small></small></footer><div class="dew-collection-toast" id="collectionToast" role="status" aria-live="polite">Added to cart</div>';
  const $=s=>document.querySelector(s);
  function renderCollectionCart(){DewCartUI.refresh();}
  function addProduct(id,checkout){
   const p=products.find(x=>String(x.id)===String(id));if(!p||stock(p)<1)return;
   const availableVariant=variants(p).find(v=>Number(v.stock||0)>0),cartKey=availableVariant?p.id+'::'+availableVariant.id:p.id,max=availableVariant?Number(availableVariant.stock||0):Number(p.stock||0);
   if(!window.DewCartUI?.add?.(cartKey,1,max))return;
   const itemPrice=availableVariant?(Number(availableVariant.salePrice)>0&&Number(availableVariant.salePrice)<Number(availableVariant.price)?Number(availableVariant.salePrice):Number(availableVariant.price)):Number(p.salePrice)>0&&Number(p.salePrice)<Number(p.price)?Number(p.salePrice):Number(p.price);
   metaTrack('AddToCart',{content_ids:[String(p.id)],content_type:'product',content_name:String(p.name||''),contents:[{id:String(p.id),quantity:1,item_price:itemPrice}],value:itemPrice,currency:'EGP'});
   renderCollectionCart();
   if(checkout){location.href='checkout.html';return;}
   const toast=$('#collectionToast');toast.textContent=p.name+' added to cart';toast.classList.add('show');clearTimeout(window.dewCollectionToastTimer);window.dewCollectionToastTimer=setTimeout(()=>toast.classList.remove('show'),2300);
  }
DewCartUI.connect({products:S.products,catalogs:S.catalogs,discounts:S.discounts,offer:store.offer,openSelector:'#openCart',countSelector:'#cartCount',optimizeImage:src=>optimizedImage(src,240),onAdd:x=>metaTrack('AddToCart',{content_ids:[String(x.p.id)],content_type:'product',contents:[{id:String(x.p.id),quantity:1,item_price:Number(x.unit)||0}],value:Number(x.unit)||0,currency:'EGP'})});
  // Delegate collection purchase taps from the stable collection root.
  // This remains reliable if product cards are rebuilt after the page has loaded.
  root.addEventListener('click',event=>{
   const addButton=event.target.closest?.('[data-collection-add]');
   if(addButton&&root.contains(addButton)){event.preventDefault();addProduct(addButton.dataset.collectionAdd,false);return;}
   const buyButton=event.target.closest?.('[data-collection-buy]');
   if(buyButton&&root.contains(buyButton)){event.preventDefault();addProduct(buyButton.dataset.collectionBuy,true);}
  });
  renderCollectionCart();
   // storefront-ui.js is loaded once by collection.html after this template renders.
 }catch(e){console.error(e);root.innerHTML='<main class="dew-main"><h1>Could not load this collection</h1><p>Please refresh the page.</p></main>'}
}
boot();