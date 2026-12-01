const $=s=>document.querySelector(s);
const markProductReady=()=>document.body.classList.add('dew-product-ready');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>{const c=window.dewProductSettings||{};return String(c.currencyPrefix??'EGP ')+Number(n||0).toLocaleString('en-US')+String(c.currencySuffix||'')};
const price=p=>p.salePrice>0&&p.salePrice<p.price?p.salePrice:p.price;
const metaTrack=(event,params)=>{if(typeof window.dewMetaTrack==='function')window.dewMetaTrack(event,params);else(window.dewMetaPendingEvents||(window.dewMetaPendingEvents=[])).push({event,params:params||{}});};
const optimizedImage=(src,width=1200)=>{try{const u=new URL(src,location.href);if(u.hostname.endsWith('cdn.shopify.com')){u.searchParams.set('width',String(width));u.searchParams.set('format','webp');return u.href}}catch{}return src};
const responsiveSrcset=src=>{try{const u=new URL(src,location.href),m=u.pathname.match(/\/images\/shopify\/([^/]+)\.(?:png|jpe?g|webp)$/i);return m?[360,640,960].map(w=>'/images/responsive/'+m[1]+'-'+w+'.webp '+w+'w').join(', '):''}catch{return ''}};
const responsiveThumb=(src,alt)=>{const set=responsiveSrcset(src);return set?'<picture><source type="image/webp" srcset="'+set+'" sizes="120px"><img src="'+esc(optimizedImage(src,360))+'" alt="'+esc(alt)+'" loading="lazy" decoding="async"></picture>':'<img src="'+esc(optimizedImage(src,360))+'" alt="'+esc(alt)+'" loading="lazy" decoding="async">'};
const responsiveRecommendation=(src,alt)=>{const set=responsiveSrcset(src);return set?'<picture><source type="image/webp" srcset="'+set+'" sizes="(max-width: 700px) 46vw, 25vw"><img src="'+esc(optimizedImage(src,640))+'" alt="'+esc(alt)+'" loading="lazy" decoding="async"></picture>':'<img src="'+esc(optimizedImage(src,640))+'" alt="'+esc(alt)+'" loading="lazy" decoding="async">'};
const hasMultipleVariantValues=p=>(p.options||[]).some(o=>Array.isArray(o.values)&&new Set(o.values.map(v=>String(v).trim()).filter(Boolean)).size>1);
(async()=>{
 const root=$('#productApp');
 try{
  const S=await(await fetch('/products.json',{cache:'no-cache'})).json();
  const params=new URLSearchParams(location.search),id=params.get('id');
  const pathParts=location.pathname.replace(/\/+$/,'').split('/').filter(Boolean);
  const pathHandle=pathParts.length&&pathParts[pathParts.length-1]!=='product.html'?decodeURIComponent(pathParts[pathParts.length-1]):'';
  const handle=params.get('handle')||pathHandle;
  const products=(S.products||[]).filter(x=>x.visible);
  const p=products.find(x=>handle&&(x.shopifyHandle||String(x.name||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))===handle)||products.find(x=>x.id===id);
  if(!p){root.innerHTML='<main class="product-page"><a class="product-back" href="./#shop">← Back to shop</a><section class="product-not-found"><h1>Product not found</h1><p>This product may no longer be available.</p><a class="dew-btn" href="./#shop">Continue shopping</a></section></main>';markProductReady();return;}
  metaTrack('ViewContent',{content_ids:[String(p.id)],content_type:'product',content_name:String(p.name||''),value:Number(price(p))||0,currency:'EGP'});
  try{const key='dew_recently_viewed';const old=JSON.parse(localStorage.getItem(key)||'[]').filter(x=>String(x)!==String(p.id));localStorage.setItem(key,JSON.stringify([p.id,...old].slice(0,6)));}catch{}
  const images=(p.images||[]).filter(Boolean), related=products.filter(x=>x.id!==p.id&&x.catalog===p.catalog).slice(0,4);
  const fallback=products.filter(x=>x.id!==p.id&&!related.some(r=>r.id===x.id)).slice(0,4-related.length);
  const suggestions=[...related,...fallback].slice(0,4);
  const catalog=(S.catalogs||[]).find(c=>c.id===p.catalog);
  const store=S.settings||{}, home=store.homepage||{}, header=home.header||{}, pageStyle=store.productPage||{};
  window.dewProductSettings=pageStyle;
  const cssVars={headingColor:'--product-heading-color',textColor:'--product-text-color',priceColor:'--product-price-color',buttonColor:'--product-button-color',buttonTextColor:'--product-button-text',buttonBorderColor:'--product-button-border',quantityBackground:'--product-qty-bg',quantityBorderColor:'--product-qty-border'};
  Object.entries(cssVars).forEach(([k,v])=>{if(pageStyle[k])document.documentElement.style.setProperty(v,k==='quantityBackground'&&pageStyle[k].toLowerCase()==='#ffffff'?'#eaf2ec':pageStyle[k]);});
  ['buttonHeight','buttonRadius','buttonFontSize','priceFontSize','quantityWidth','quantityHeight','quantityFontSize'].forEach(k=>{if(pageStyle[k]!==undefined)document.documentElement.style.setProperty('--product-'+k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase()),Math.max(0,Number(pageStyle[k]))+'px');});
  const logo=header.logoImage?'<img class="dew-logo-image" src="'+esc(optimizedImage(header.logoImage,360))+'" alt="'+esc(header.logo||'Dew')+'">':"<img class=\"dew-logo-image\" src=\"dew-logo.svg\" alt=\"Dew Skincare Egypt\" width=\"569\" height=\"207\">";
  const variantOptionDefs=(p.options||[]).filter(o=>o.name&&Array.isArray(o.values)&&o.values.length),validVariants=(p.variants||[]).filter(v=>variantOptionDefs.every(o=>o.values.includes(String(v.options?.[o.name]??'')))),requestedVariantId=params.get('variant'),requestedVariant=validVariants.find(v=>String(v.id)===String(requestedVariantId)),initialVariant=requestedVariant||validVariants.find(v=>Number(v.stock||0)>0)||validVariants[0]||(!hasMultipleVariantValues(p)?(p.variants||[]).find(v=>Number(v.stock||0)>0)||(p.variants||[])[0]:null),initialOriginal=initialVariant?Number(initialVariant.price||0):Number(p.price||0),initialSale=initialVariant?Number(initialVariant.salePrice||0):Number(p.salePrice||0),initialDiscount=initialSale>0&&initialSale<initialOriginal;const oldPrice=initialDiscount?'<del id="productOldPrice">'+money(initialOriginal)+'</del>':'<del id="productOldPrice" hidden></del>';
  const seoTitle=p.seoTitle||p.name+' | '+(store.storeName||'Dew Skincare');
  const seoDescription=(p.seoDescription||String(p.description||('Shop '+p.name+' from Dew Skincare, natural skincare made in Egypt.')).replace(/\s+/g,' ').trim()).slice(0,320);
  const bilingualProductDescription=[p.description,p.descriptionAr].filter(Boolean).map(x=>String(x).replace(/\s+/g,' ').trim()).join(' ');
  const imageAltFor=(product,src,index)=>{const list=Array.isArray(product.imageAltTexts)?product.imageAltTexts:[];const found=(product.images||[]).indexOf(src);const i=found>=0?found:index;return String(list[i]||list[0]||((product.name||'Dew Skincare')+' product image')).trim();};
  document.title=seoTitle;
  const productHandle=encodeURIComponent(p.shopifyHandle||String(p.name||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''));
  const canonicalUrl='https://dewskincaree.com/'+productHandle+'/';
  const setMeta=(selector,attribute,value)=>{let el=document.head.querySelector(selector);if(!el){el=document.createElement('meta');const match=selector.match(/meta\[(name|property)="([^"]+)"\]/);if(match)el.setAttribute(match[1],match[2]);document.head.appendChild(el);}el.setAttribute('content',value);};
  setMeta('meta[name="description"]','name',seoDescription);
  setMeta('meta[property="og:title"]','property',seoTitle);
  setMeta('meta[property="og:description"]','property',seoDescription);
  setMeta('meta[name="keywords"]','name',String(p.tags||'').split(',').map(x=>x.trim()).filter(Boolean).join(', '));
  setMeta('meta[property="og:image"]','property',(p.images||[])[0]||'');
  setMeta('meta[property="og:type"]','property','product');
  setMeta('meta[property="og:url"]','property',canonicalUrl);
  setMeta('meta[name="twitter:card"]','name','summary_large_image');setMeta('meta[name="twitter:title"]','name',seoTitle);setMeta('meta[name="twitter:description"]','name',seoDescription);setMeta('meta[name="twitter:image"]','name',(p.images||[])[0]||'');
  let canonical=document.head.querySelector('link[rel="canonical"]');if(!canonical){canonical=document.createElement('link');canonical.rel='canonical';document.head.appendChild(canonical);}canonical.href=canonicalUrl;
  const productImages=[...new Set([...(p.images||[]),...(p.variants||[]).map(v=>v.image).filter(Boolean)])];
  const productSchema={"@context":"https://schema.org/","@type":"Product",name:p.name,description:bilingualProductDescription||seoDescription,sku:p.id,image:productImages.length?productImages:undefined,brand:{"@type":"Brand",name:"Dew Skincare"},offers:{"@type":"Offer",url:canonicalUrl,priceCurrency:"EGP",price:String(initialVariant?(Number(initialVariant.salePrice)>0&&Number(initialVariant.salePrice)<Number(initialVariant.price)?initialVariant.salePrice:initialVariant.price):(p.salePrice>0&&p.salePrice<p.price?p.salePrice:p.price)),availability:Number(initialVariant?initialVariant.stock:(p.variants?.length?(p.variants||[]).reduce((n,v)=>n+Math.max(0,Number(v.stock)||0),0):p.stock||0))>0?"https://schema.org/InStock":"https://schema.org/OutOfStock",itemCondition:"https://schema.org/NewCondition"}};
  let schema=document.getElementById('dewProductSchema');if(!schema){schema=document.createElement('script');schema.id='dewProductSchema';schema.type='application/ld+json';document.head.appendChild(schema);}const updateProductSchema=()=>{const offer=productSchema.offers;offer.price=String(variantUnit());offer.availability=Number(selectedVariant?selectedVariant.stock:(p.variants?.length?(p.variants||[]).reduce((n,v)=>n+Math.max(0,Number(v.stock)||0),0):p.stock||0))>0?"https://schema.org/InStock":"https://schema.org/OutOfStock";schema.textContent=JSON.stringify(productSchema);};schema.textContent=JSON.stringify(productSchema);
  const galleryImages=[...new Set(images)];const gallery=galleryImages.length?galleryImages.map((u,i)=>'<button type="button" class="product-thumb '+(u===(initialVariant?.image||images[0])?'active':'')+'" data-image="'+i+'" data-image-url="'+esc(u)+'" aria-label="View image '+(i+1)+'">'+responsiveThumb(u,imageAltFor(p,u,i))+'</button>').join(''):'';
  const initialMainImage=initialVariant?.image||images[0]||'';
  const mainImage=initialMainImage?'<picture class="product-main-picture"><source id="productMainSource" type="image/webp" srcset="'+esc(responsiveSrcset(initialMainImage))+'" sizes="(max-width: 700px) 100vw, 50vw"><img id="productMainPhoto" src="'+esc(optimizedImage(initialMainImage,1400))+'" alt="'+esc(imageAltFor(p,initialMainImage,0))+'" fetchpriority="high"></picture>':'<div class="product-image-empty"><b>DEW</b><span>Product photo coming soon</span></div>';
  const social=(store.instagramUrl&&/^https?:\/\//i.test(store.instagramUrl)?'<a class="dew-social-icon" href="'+esc(store.instagramUrl)+'" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/></svg></a>':'')+(store.facebookUrl&&/^https?:\/\//i.test(store.facebookUrl)?'<a class="dew-social-icon" href="'+esc(store.facebookUrl)+'" target="_blank" rel="noopener noreferrer" aria-label="Facebook"><svg viewBox="0 0 24 24"><path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4C17 1.2 15.8 1 14.4 1 11.4 1 9.5 2.8 9.5 6.1V9H6v4h3.5v8z"/></svg></a>':'');
  const nav=(header.links||[{label:'Shop',url:'./#shop'},{label:'Our Story',url:'./#about'},{label:'Contact',url:'./#contact'}]).map(x=>'<a href="'+esc(x.url)+'">'+esc(x.label)+'</a>').join('');

  let selectedVariant=initialVariant;const totalVariantStock=(p.variants||[]).reduce((n,v)=>n+Math.max(0,Number(v.stock||0)),0);let stock=selectedVariant?Number(selectedVariant.stock||0):(p.variants?.length?totalVariantStock:Number(p.stock||0)),available=stock>0;const variantUnit=()=>selectedVariant?(Number(selectedVariant.salePrice)>0&&Number(selectedVariant.salePrice)<Number(selectedVariant.price)?Number(selectedVariant.salePrice):Number(selectedVariant.price)):price(p);const cartKey=()=>p.id+(selectedVariant?'::'+selectedVariant.id:'');
  const tagsHtml=pageStyle.showTags!==false&&p.tags?'<div class="product-tags">'+String(p.tags).split(',').map(t=>'<span>'+esc(t.trim())+'</span>').join('')+'</div>':'';
  root.innerHTML=
   '<header class="dew-header header-logo-'+esc(header.logoPosition||'center')+' header-nav-'+esc(header.navPosition||'left')+'"><nav>'+nav+(S.pages||[]).filter(pg=>pg.published&&pg.showInHeader).map(pg=>'<a href="page.html?slug='+encodeURIComponent(pg.slug)+'">'+esc(pg.title)+'</a>').join('')+'</nav><a class="dew-logo" href="./">'+logo+'</a><div class="dew-header-actions">'+social+'<button class="dew-cart" id="openCart" aria-label="Open shopping cart" title="Shopping cart"><svg class="dew-cart-icon" viewBox="0 0 24 24"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 1.9-1.4L22 8H6"/><circle cx="10" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/></svg><b id="cartCount">'+Cart.count()+'</b></button></div></header>'+
   '<main class="product-page"><div class="product-breadcrumb"><a href="./">Home</a>'+(catalog?'<span>/</span><a href="collection/'+encodeURIComponent(String(catalog.name||'collection').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))+'/">'+esc(catalog.name)+'</a>':'')+'<span>/</span><span aria-current="page">'+esc(p.name)+'</span></div>'+
   '<div class="product-detail-grid"><section class="product-gallery" aria-label="Product photos"><div class="product-gallery-main" id="mainImage">'+mainImage+'<span class="dew-sold-out-badge product-sold-out-badge" id="productSoldOutBadge" '+(available?'hidden':'')+'>SOLD OUT</span></div>'+(gallery?'<div class="product-gallery-thumbs">'+gallery+'</div>':'')+'</section>'+
   '<section class="product-detail-info">'+(pageStyle.showCategory!==false?'<span class="dew-kicker">'+esc(catalog?.name||'DEW SKINCARE')+'</span>':'')+'<h1>'+esc(p.name)+'</h1><div class="product-detail-price">'+oldPrice+'<strong id="productPrice" class="'+(initialDiscount?'is-sale':'')+'">'+money(variantUnit())+'</strong><span class="product-sale-label" id="productSaleLabel" '+(initialDiscount?'':'hidden')+'>Sale</span></div>'+
   
   (hasMultipleVariantValues(p)?'<div class="product-variant-selectors">'+(p.options||[]).map(o=>'<div class="product-variant-group"><span>'+esc(o.name)+'</span><div class="product-variant-values">'+(o.values||[]).map(v=>'<button type="button" class="product-variant-value" data-variant-option="'+esc(o.name)+'" data-option-value="'+esc(v)+'" aria-pressed="'+(initialVariant?.options?.[o.name]===v?'true':'false')+'">'+esc(v)+'</button>').join('')+'</div></div>').join('')+'</div>':'')+'<div class="product-stock '+(available?'in-stock':'out-stock')+'" id="productStock" '+(pageStyle.showStock===false?'hidden':'')+'><i></i>'+(available?(selectedVariant?'In stock · '+stock+' available':'Select an option to check availability'):'Sold out')+'</div>'+
   '<div class="product-buy-row" '+(pageStyle.showQuantity===false?'hidden':'')+'><div class="product-quantity"><label class="product-quantity-label" for="productQty">Quantity</label><div class="product-quantity-controls"><button type="button" id="qtyMinus" aria-label="Decrease quantity">−</button><input id="productQty" type="number" min="1" max="'+Math.max(1,stock)+'" value="1" inputmode="numeric"><button type="button" id="qtyPlus" aria-label="Increase quantity">+</button></div></div></div>'+
   '<div class="product-purchase-actions '+(pageStyle.buttonLayout==='horizontal'?'horizontal':'vertical')+'"><button class="dew-add" id="addProduct" '+(!available||(!selectedVariant&&hasMultipleVariantValues(p))?'disabled':'')+'>'+(esc(pageStyle.addCartText||'Add to cart'))+'</button><button class="product-buy-now" id="buyNow" '+(!available||(!selectedVariant&&hasMultipleVariantValues(p))?'disabled':'')+'>'+(esc(pageStyle.buyNowText||'Buy it now'))+'</button></div>'+
   (pageStyle.showDeliveryNotes===false?'':'<p class="product-delivery-note"><span>✓</span> Secure checkout · Cash on delivery and InstaPay</p><p class="product-delivery-note"><span>✓</span> Delivery across Egypt · Fee calculated at checkout</p>')+
   '<div class="product-accordions">'+(p.description||p.descriptionAr?'<details><summary>'+esc(pageStyle.descriptionTitle||'Description')+'</summary>'+(p.description?'<p>'+esc(p.description)+'</p>':'')+(p.descriptionAr?'<p lang="ar" dir="rtl">'+esc(p.descriptionAr)+'</p>':'')+'</details>':'')+(tagsHtml?'<details><summary>'+esc(pageStyle.tagsTitle||'Tags')+'</summary>'+tagsHtml+'</details>':'')+(pageStyle.showHowToUse!==false&&p.howToUse?'<details><summary>'+esc(pageStyle.howToUseTitle||'How to use')+'</summary><p>'+esc(p.howToUse)+'</p></details>':'')+(pageStyle.showShipping!==false?'<details><summary>'+esc(pageStyle.shippingTitle||'Shipping & payment')+'</summary><p>Delivery is available across Egypt. Your delivery fee is shown after choosing your governorate at checkout. Pay using Cash on Delivery or InstaPay where available.</p></details>':'')+(pageStyle.showDetails!==false?'<details><summary>'+esc(pageStyle.detailsTitle||'Product details')+'</summary><p>'+esc(p.description||'Natural skincare, made with care in Egypt.')+'</p>'+(p.descriptionAr?'<p lang="ar" dir="rtl">'+esc(p.descriptionAr)+'</p>':'')+'</details>':'')+'</div>'+
   '</section></div>'+(suggestions.length?'<section class="product-recommendations"><div class="product-recommendations-head"><div><h2>You may also like</h2></div><a href="./#shop">Shop all products ↗</a></div><div class="product-recommendation-grid">'+suggestions.map(x=>'<article class="product-recommendation-card"><a href="'+encodeURIComponent(x.shopifyHandle||x.name.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))+'"><div class="product-recommendation-photo">'+(x.images?.[0]?responsiveRecommendation(x.images[0],imageAltFor(x,x.images[0],0)):'<span>DEW</span>')+'</div><h3>'+esc(x.name)+'</h3><p>'+(x.salePrice>0&&x.salePrice<x.price?'<del>'+money(x.price)+'</del> ':'')+money(price(x))+'</p></a></article>').join('')+'</div></section>':'')+'</main>'+
   '<footer class="dew-footer"><div class="dew-footer-about"><h3>About Dew</h3><p>Natural skincare, made with love in Egypt.</p></div><div class="dew-footer-social"></div><nav></nav><small></small></footer>'+
   '<div class="dew-cart-toast" id="cartToast" role="status" aria-live="polite">Added to cart</div><div class="dew-scrim" id="scrim"></div><aside class="dew-drawer" id="drawer"><header><b>Your cart</b><button id="closeCart" aria-label="Close cart">×</button></header><div id="cartItems"></div><footer><div class="dew-total"><span>Subtotal</span><b id="cartSub">EGP 0</b></div><div class="dew-total" id="cartDiscountRow" hidden><span id="cartDiscountLabel">Discount</span><b id="cartDiscountAmount">−EGP 0</b></div><p class="dew-cart-savings-note" id="cartSavingsMessage" hidden></p><div class="dew-total"><span>Total</span><b id="cartTotal">EGP 0</b></div><a class="dew-btn" href="checkout.html">Continue to checkout ↗</a></footer></aside>';
   markProductReady();
  const qtyInput=$('#productQty');
  function quantity(){let n=Math.floor(Number(qtyInput.value)||1);n=Math.max(1,Math.min(stock||1,n));qtyInput.value=n;return n;}
  $('#qtyMinus').onclick=()=>{qtyInput.value=Math.max(1,quantity()-1);quantity()};
  $('#qtyPlus').onclick=()=>{qtyInput.value=Math.min(stock||1,quantity()+1);quantity()};
  qtyInput.onchange=quantity;qtyInput.oninput=()=>{if(qtyInput.value)quantity()};
  document.querySelectorAll('[data-image]').forEach(b=>b.onclick=()=>{const im=galleryImages[+b.dataset.image],main=$('#productMainPhoto');main.src=optimizedImage(im,1400);const source=$('#productMainSource');if(source)source.srcset=responsiveSrcset(im);main.alt=imageAltFor(p,im,+b.dataset.image);document.querySelectorAll('.product-thumb').forEach(x=>x.classList.toggle('active',x===b));});
  function cartAutomaticDiscount(cartLines,subtotal){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()),values=Object.fromEntries(parts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value])),now=values.year+'-'+values.month+'-'+values.day+'T'+values.hour+':'+values.minute;
    const live=d=>d.active!==false&&(!d.startsAt||now>=d.startsAt+'T'+(d.startTime||'00:00'))&&(!d.endsAt||now<=d.endsAt+'T'+(d.endTime||'23:59')),offer=S.settings?.offer||{},day=now.slice(0,10),offerLive=offer.show!==false&&offer.active!==false&&(!offer.startDate||day>=offer.startDate)&&(!offer.endDate||day<=offer.endDate),selected=offerLive&&offer.type==='automatic'?(S.discounts||[]).find(x=>String(x.id)===String(offer.automaticDiscountId)&&x.method==='automatic'&&live(x)):null,d=selected||(S.discounts||[]).find(x=>x.method==='automatic'&&live(x)),lineDiscounts=cartLines.map(()=>0);
    if(!d)return {amount:0,label:'',lineDiscounts};let amount=0;
    const hasCollection=(cid,id)=>(S.catalogs||[]).some(c=>String(c.id)===String(cid)&&(c.productIds||[]).map(String).includes(String(id)));
    if(d.discountKind==='buy_x_get_y'){
      const buyIds=(d.buyProductIds||[]).map(String),buyCids=(d.buyCollectionIds||[]).map(String),getIds=(d.getProductIds||[]).map(String),getQty=Math.max(1,Number(d.getQuantity||1)),buyOk=l=>(!buyIds.length&&!buyCids.length)||buyIds.includes(String(l.product.id))||buyCids.some(cid=>hasCollection(cid,l.product.id)),buys=cartLines.map((line,index)=>({line,index})).filter(x=>buyOk(x.line)).sort((a,b)=>Number(getIds.includes(String(a.line.product.id)))-Number(getIds.includes(String(b.line.product.id))));
      const buyQty=buys.reduce((n,x)=>n+x.line.qty,0),buyAmount=buys.reduce((n,x)=>n+x.line.total,0),mode=d.buyMode||'quantity',reqQty=Math.max(1,Number(d.buyQuantity||1)),reqAmount=Number(d.buyAmount||0),rewardBuy=buys.reduce((n,x)=>n+(!getIds.length||getIds.includes(String(x.line.product.id))?x.line.qty:0),0),rewardOutside=cartLines.reduce((n,l)=>n+((!getIds.length||getIds.includes(String(l.product.id)))&&!buyOk(l)?l.qty:0),0),rewardQty=rewardBuy+rewardOutside,groups=mode==='amount'?Math.min(Math.floor(buyAmount/Math.max(1,reqAmount)),Math.floor(rewardQty/getQty)):Math.min(Math.floor((rewardBuy>0?buyQty+rewardOutside:buyQty)/(reqQty+getQty)),Math.floor(rewardQty/getQty));
      if(groups>0){const amountTarget=mode==='amount'?groups*reqAmount:0,slotsInit=mode==='amount'?null:groups*reqQty,consumed=new Map();let slots=slotsInit,counted=0;
        for(const item of buys){let take=0;for(let i=0;i<item.line.qty;i++){if(mode==='amount'?counted>=amountTarget:slots<=0)break;take++;counted+=item.line.unit;if(mode!=='amount')slots--;}if(take)consumed.set(item.index,take);if(mode==='amount'?counted>=amountTarget:slots<=0)break;}
        const rewards=cartLines.flatMap((line,index)=>{const qty=Math.max(0,line.qty-(consumed.get(index)||0));return (!getIds.length||getIds.includes(String(line.product.id)))?Array.from({length:qty},()=>({index,unit:line.unit})):[];}).sort((a,b)=>a.unit-b.unit);let remaining=Number(d.maxUsesPerOrder||0)>0?Math.min(groups*getQty,Number(d.maxUsesPerOrder)):groups*getQty;
        for(const reward of rewards){if(remaining<=0)break;const v=d.getValue==='free'?reward.unit:d.getValue==='percentage'?reward.unit*Math.min(100,Number(d.getAmount||0))/100:Math.min(reward.unit,Number(d.getAmount||0));lineDiscounts[reward.index]+=v;amount+=v;remaining--;}
      }
    }else if(d.discountKind==='amount_off_products'){
      const eligible=cartLines.map((line,index)=>({line,index})).filter(({line})=>d.scope!=='products'||(!d.productIds?.length&&!d.collectionIds?.length)||(d.productIds||[]).map(String).includes(String(line.product.id))||(d.collectionIds||[]).some(cid=>String(line.product.catalog)===String(cid)||hasCollection(cid,line.product.id))),base=eligible.reduce((n,x)=>n+x.line.total,0),kind=d.valueType||(d.type==='fixed'?'fixed':'percentage'),value=Math.max(0,Number(d.value||0));
      amount=kind==='fixed'?Math.min(base,value):Math.round(base*Math.min(100,value)/100);if(base>0)for(const x of eligible)lineDiscounts[x.index]=amount*x.line.total/base;
    }
    amount=Math.min(subtotal,Math.round(amount*100)/100);return {amount,label:d.title||d.code||'Automatic discount',lineDiscounts:lineDiscounts.map(v=>Math.round(v*100)/100)};
  }
  function renderCart(){
    const c=Cart.get(),ids=Object.keys(c);const valid=ids.filter(cid=>{const bits=cid.split('::'),x=products.find(y=>y.id===bits[0]),v=bits[1]?x?.variants?.find(z=>z.id===bits[1]):null;return !!x&&(!bits[1]||!!v)});
    ids.filter(cid=>!valid.includes(cid)).forEach(cid=>delete c[cid]);if(ids.length!==valid.length)Cart.set(c);
    $('#cartCount').textContent=valid.reduce((n,id)=>n+Math.max(0,Number(c[id])||0),0);
    let subtotal=0;
    const cartLines=valid.map(cid=>{const bits=cid.split('::'),x=products.find(y=>y.id===bits[0]),v=x?.variants?.find(z=>z.id===bits[1]);if(!x)return null;const unit=v?(Number(v.salePrice)>0&&Number(v.salePrice)<Number(v.price)?Number(v.salePrice):Number(v.price)):price(x),qty=Math.max(0,Number(c[cid])||0),label=x.name+(v?' · '+Object.values(v.options||{}).join(' / '):'');subtotal+=unit*qty;return {cid,product:x,variant:v,unit,originalUnit:v?Number(v.price||0):Number(x.price||0),qty,total:unit*qty,label};}).filter(Boolean);
    const discount=cartAutomaticDiscount(cartLines,subtotal),total=Math.max(0,Math.round((subtotal-discount.amount)*100)/100);
    $('#cartItems').innerHTML=cartLines.map((line,index)=>{const lineDiscount=Number(discount.lineDiscounts?.[index]||0),finalLine=Math.max(0,Math.round((line.total-lineDiscount)*100)/100),originalTotal=line.originalUnit*line.qty,lineSaving=Math.max(0,Math.round((originalTotal-finalLine)*100)/100),hasPriceCut=lineSaving>0;const priceHtml=hasPriceCut?'<div class="dew-line-price"><span>'+money(line.unit)+' each</span><div><del>'+money(originalTotal)+'</del><strong class="'+(finalLine===0?'is-free':'is-discounted')+'">'+(finalLine===0?'FREE':money(finalLine))+'</strong></div><small>You save '+money(lineSaving)+(lineDiscount>0?' · '+esc(discount.label):'')+'</small></div>':'<span>'+money(line.unit)+' each</span>';return '<div class="dew-line">'+((line.variant?.image||line.product.images?.[0])?'<img src="'+esc(line.variant?.image||line.product.images[0])+'" alt="'+esc(line.product.name)+'">':'<div class="dew-line-placeholder">DEW</div>')+'<div class="dew-line-info"><b>'+esc(line.label)+'</b>'+priceHtml+'<div class="dew-qty"><button data-minus="'+esc(line.cid)+'" aria-label="Decrease quantity">−</button><span>'+line.qty+'</span><button data-plus="'+esc(line.cid)+'" aria-label="Increase quantity" '+(line.qty>=(line.variant?Number(line.variant.stock||0):Number(line.product.stock||0))?'disabled':'')+'>+</button></div></div><button class="dew-remove" data-remove="'+esc(line.cid)+'">Remove</button></div>';}).join('')||'<p class="dew-empty">Your cart is empty.</p>';
    $('#cartSub').textContent=money(subtotal);$('#cartDiscountRow').hidden=discount.amount<=0;$('#cartDiscountLabel').textContent='Discount ('+discount.label+')';$('#cartDiscountAmount').textContent='−'+money(discount.amount);$('#cartSavingsMessage').hidden=discount.amount<=0;$('#cartSavingsMessage').textContent=discount.amount>0?'You save '+money(discount.amount)+' with '+discount.label+'.':' ';$('#cartTotal').textContent=money(total);
    document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{Cart.setQty(b.dataset.remove,0);renderCart()});
    document.querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>{Cart.setQty(b.dataset.minus,(Cart.get()[b.dataset.minus]||1)-1);renderCart()});
    document.querySelectorAll('[data-plus]').forEach(b=>b.onclick=()=>{const cid=b.dataset.plus,bits=cid.split('::'),x=products.find(y=>y.id===bits[0]),v=x?.variants?.find(z=>z.id===bits[1]);if(x)Cart.add(cid,1,v?Number(v.stock||0):x.stock);renderCart()});
  }
  const open=()=>{$('#drawer').classList.add('open');$('#scrim').classList.add('open')},close=()=>{$('#drawer').classList.remove('open');$('#scrim').classList.remove('open')};
  function addToCart(goCheckout){if(!available||(hasMultipleVariantValues(p)&&!selectedVariant))return;const n=quantity();Cart.add(cartKey(),n,stock);metaTrack('AddToCart',{content_ids:[String(p.id)],content_type:'product',content_name:String(p.name||''),contents:[{id:String(p.id),quantity:n,item_price:Number(variantUnit())||0}],value:(Number(variantUnit())||0)*n,currency:'EGP'});$('#cartCount').textContent=Cart.count();renderCart();if(goCheckout){location.href='checkout.html';return;}$('#cartToast').textContent=p.name+' added to cart';$('#cartToast').classList.add('show');clearTimeout(window.dewCartToastTimer);window.dewCartToastTimer=setTimeout(()=>$('#cartToast').classList.remove('show'),2200);}
  function showVariantPhoto(url){
    if(!url)return;
    const main=$('#productMainPhoto');if(main){main.src=optimizedImage(url,1400);const source=$('#productMainSource');if(source)source.srcset=responsiveSrcset(url);main.alt=imageAltFor(p,url,-1);}
    let thumbs=$('.product-gallery-thumbs');
    if(!thumbs){thumbs=document.createElement('div');thumbs.className='product-gallery-thumbs';$('.product-gallery').appendChild(thumbs);}
    let button=[...thumbs.querySelectorAll('[data-variant-photo]')].find(x=>x.dataset.variantPhoto===url)||[...thumbs.querySelectorAll('[data-image]')].find(x=>x.dataset.imageUrl===url||x.querySelector('img')?.getAttribute('src')===optimizedImage(url,240));
    if(!button){button=document.createElement('button');button.type='button';button.className='product-thumb';button.dataset.variantPhoto=url;button.innerHTML='<img src="'+esc(optimizedImage(url,240))+'" alt="'+esc(imageAltFor(p,url,-1))+'">';thumbs.appendChild(button);}
    thumbs.querySelectorAll('.product-thumb').forEach(x=>x.classList.toggle('active',x===button));
    button.onclick=()=>{if(main){main.src=optimizedImage(url,1400);const source=$('#productMainSource');if(source)source.srcset=responsiveSrcset(url);main.alt=imageAltFor(p,url,-1);}thumbs.querySelectorAll('.product-thumb').forEach(x=>x.classList.toggle('active',x===button));};
  }
  function updateVariant(){
    const chosen={};document.querySelectorAll('[data-variant-option]').forEach(el=>{if(el.getAttribute('aria-pressed')==='true')chosen[el.dataset.variantOption]=el.dataset.optionValue;});
    const complete=variantOptionDefs.every(o=>chosen[o.name]);
    selectedVariant=complete?(p.variants||[]).find(v=>variantOptionDefs.every(o=>String(v.options?.[o.name]??'')===String(chosen[o.name]))):null;
    if(!selectedVariant){
      stock=0;available=false;updateProductSchema();$('#productSoldOutBadge').hidden=false;$('#productStock').className='product-stock out-stock';$('#productStock').innerHTML='<i></i>Combination unavailable';$('#productPrice').textContent='—';$('#productOldPrice').hidden=true;$('#productSaleLabel').hidden=true;$('#productPrice').classList.remove('is-sale');qtyInput.max=1;qtyInput.value=1;$('#addProduct').disabled=$('#buyNow').disabled=true;return;
    }
    stock=Number(selectedVariant.stock||0);available=stock>0;updateProductSchema();$('#productSoldOutBadge').hidden=available;$('#productPrice').textContent=money(variantUnit());
    const variantWas=Number(selectedVariant.price||0),variantNow=variantUnit(),oldEl=$('#productOldPrice'),saleEl=$('#productSaleLabel');
    if(variantWas>variantNow){oldEl.textContent=money(variantWas);oldEl.hidden=false;saleEl.hidden=false;$('#productPrice').classList.add('is-sale');}
    else{oldEl.textContent='';oldEl.hidden=true;saleEl.hidden=true;$('#productPrice').classList.remove('is-sale');}
    qtyInput.max=Math.max(1,stock);qtyInput.value=1;$('#productStock').className='product-stock '+(available?'in-stock':'out-stock');$('#productStock').innerHTML='<i></i>'+(available?'In stock · '+stock+' available':'Sold out');$('#addProduct').disabled=$('#buyNow').disabled=!available;
    showVariantPhoto(selectedVariant.image||images[0]);
  }
  document.querySelectorAll('[data-variant-option]').forEach(el=>el.onclick=()=>{
    document.querySelectorAll('[data-variant-option][data-option-value][data-variant-option="'+el.dataset.variantOption+'"]').forEach(x=>x.setAttribute('aria-pressed',String(x===el)));
    updateVariant();
  });
  $('#addProduct').onclick=()=>addToCart(false);$('#buyNow').onclick=()=>addToCart(true);$('#openCart').onclick=open;$('#closeCart').onclick=close;$('#scrim').onclick=close;renderCart();
  // Refresh live stock after the product UI is visible; inventory latency must not delay page rendering.
  (async()=>{
    try{
      const response=await fetch('https://dew-orders-api.aalshari.workers.dev/api/inventory',{cache:'no-store'});
      const data=await response.json();
      if(!response.ok||!data.ok||!Array.isArray(data.items))return;
      const liveStock=new Map(data.items.map(item=>[String(item.productId)+'::'+String(item.variantId||''),Math.max(0,Number(item.stock)||0)]));
      for(const product of S.products||[]){
        if(product.variants?.length){
          for(const variant of product.variants){
            const key=String(product.id)+'::'+String(variant.id);
            if(liveStock.has(key))variant.stock=liveStock.get(key);
          }
          product.stock=product.variants.reduce((sum,variant)=>sum+Math.max(0,Number(variant.stock)||0),0);
        }else{
          const key=String(product.id)+'::';
          if(liveStock.has(key))product.stock=liveStock.get(key);
        }
      }
      if(hasMultipleVariantValues(p)){
        updateVariant();
      }else{
        stock=selectedVariant?Number(selectedVariant.stock||0):(p.variants?.length?p.variants.reduce((sum,variant)=>sum+Math.max(0,Number(variant.stock)||0),0):Number(p.stock||0));
        if(selectedVariant&&p.variants?.length)stock=Number(selectedVariant.stock||0);
        available=stock>0;
        updateProductSchema();
        $('#productSoldOutBadge').hidden=available;
        $('#productStock').className='product-stock '+(available?'in-stock':'out-stock');
        $('#productStock').innerHTML='<i></i>'+(available?(selectedVariant?'In stock · '+stock+' available':'In stock'):'Sold out');
        qtyInput.max=Math.max(1,stock);
        if(Number(qtyInput.value)>stock)qtyInput.value=Math.max(1,stock);
        $('#addProduct').disabled=$('#buyNow').disabled=!available;
      }
      renderCart();
    }catch(error){
      console.warn('Live inventory refresh failed; checkout will verify stock.',error);
    }
  })();
  if(!document.querySelector('link[rel~="icon"]')){const icon=document.createElement('link');icon.rel='icon';icon.type='image/png';icon.href='favicon.png?v=20261118-product-page-fix-2';document.head.appendChild(icon);}
  if(![...document.scripts].some(script=>script.src.includes('storefront-ui.js'))){const storefrontUI=document.createElement('script');storefrontUI.src='storefront-ui.js?v=20261118-product-page-fix-2';document.body.appendChild(storefrontUI);}
 }catch(e){console.error(e);root.innerHTML='<main class="product-page"><h2>Could not load this product.</h2><p>Please refresh and try again.</p><a href="./#shop">Back to shop</a></main>';markProductReady();}
})();