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
  const logo=header.logoImage?'<img class="dew-logo-image" src="'+esc(optimizedImage(header.logoImage,360))+'" alt="'+esc(header.logo||'Dew')+'">':"<img class=\"dew-logo-image\" src=\"dew-logo.svg\" alt=\"Dew Skincare Egypt\" width=\"569\" height=\"207\">";
  const navLinks=[...(header.links||[{label:'Shop',url:'./#shop'},{label:'Our Story',url:'./#about'},{label:'Contact',url:'./#contact'}]),...(S.pages||[]).filter(pg=>pg.published&&pg.showInHeader).map(pg=>({label:pg.title,url:'page.html?slug='+encodeURIComponent(pg.slug)}))];
  const social=(store.instagramUrl&&/^https?:\/\//i.test(store.instagramUrl)?'<a class="dew-social-icon" href="'+esc(store.instagramUrl)+'" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1"/></svg></a>':'')+(store.facebookUrl&&/^https?:\/\//i.test(store.facebookUrl)?'<a class="dew-social-icon" href="'+esc(store.facebookUrl)+'" target="_blank" rel="noopener noreferrer" aria-label="Facebook"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h1.7V1.4C17 1.2 15.8 1 14.4 1 11.4 1 9.5 2.8 9.5 6.1V9H6v4h3.5v8z"/></svg></a>':'');
  document.title=c.name+' | '+(store.storeName||'Dew Skincare');
  const collectionUrl='https://dewskincaree.com/collection/'+encodeURIComponent(String(c.name||'collection').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))+'/';const collectionDescription='Explore the '+c.name+' collection from Dew Skincare, natural skincare made in Egypt.';const setCollectionMeta=(sel,attr,val)=>{let el=document.head.querySelector(sel);if(!el){el=document.createElement('meta');el.setAttribute(attr==='property'?'property':'name',attr);document.head.appendChild(el)}el.content=val};setCollectionMeta('meta[name="description"]','name',collectionDescription);setCollectionMeta('meta[property="og:title"]','property',document.title);setCollectionMeta('meta[property="og:description"]','property',collectionDescription);setCollectionMeta('meta[property="og:url"]','property',collectionUrl);setCollectionMeta('meta[property="og:type"]','property','website');setCollectionMeta('meta[name="twitter:card"]','name','summary_large_image');setCollectionMeta('meta[name="twitter:title"]','name',document.title);setCollectionMeta('meta[name="twitter:description"]','name',collectionDescription);let collectionCanonical=document.head.querySelector('link[rel="canonical"]');if(!collectionCanonical){collectionCanonical=document.createElement('link');collectionCanonical.rel='canonical';document.head.appendChild(collectionCanonical);}collectionCanonical.href=collectionUrl;
  const transparent='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';const desktop=c.desktopImageRemoved?'':(c.desktopImage||c.image||c.mobileImage||'');const mobile=c.mobileImageRemoved?'':(c.mobileImage||c.image||c.desktopImage||'');const heroImage=desktop||mobile;
  root.innerHTML='<header class="dew-header dew-collection-header header-logo-'+esc(header.logoPosition||'center')+' header-nav-'+esc(header.navPosition||'left')+'"><nav class="dew-collection-nav">'+navLinks.map(x=>'<a href="'+esc(x.url)+'">'+esc(x.label)+'</a>').join('')+'</nav><a class="dew-logo" href="./">'+logo+'</a><div class="dew-header-actions">'+social+'<button class="dew-cart dew-collection-cart" id="openCollectionCart" type="button" aria-label="Open shopping cart" title="Shopping cart"><svg class="dew-cart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 1.9-1.4L22 8H6"/><circle cx="10" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/></svg><b id="collectionCartCount">'+(window.Cart?.count?.()||0)+'</b></button></div></header><main class="dew-main dew-collection-page"><section class="dew-collection-hero dew-collection-hero-simple"><div class="dew-collection-hero-heading"><a class="dew-collection-back" href="./">← Back to all collections</a><h1>'+esc(c.name)+'</h1></div><div class="dew-collection-hero-art">'+(heroImage?'<picture class="dew-collection-responsive-picture"><source media="(max-width: 700px)" srcset="'+(mobile?esc(optimizedImage(mobile,1000)):transparent)+'"><source media="(min-width: 701px)" srcset="'+(desktop?esc(optimizedImage(desktop,1800)):transparent)+'"><img src="'+esc(optimizedImage(desktop||mobile,1800))+'" alt="'+esc(c.name)+'" loading="eager" decoding="async"></picture>':'<div class="dew-collection-art-fallback"><b>'+esc(c.name)+'</b></div>')+'</div></section><div class="dew-collection-section-heading"><div><span class="dew-kicker">SHOP THE COLLECTION</span><h2>Find your favourites</h2></div><span class="dew-collection-count">'+products.length+' ITEMS</span></div><div class="dew-collection-grid" id="collectionProductGrid">'+products.map(productCard).join('')+'</div>'+(products.length?'':'<div class="dew-empty dew-collection-empty"><h3>Something lovely is on its way</h3><p>No products have been added to this collection yet.</p></div>')+'</main><footer class="dew-footer"><div class="dew-footer-about"><h3>About Dew</h3><p>Natural skincare, made with love in Egypt.</p></div><div class="dew-footer-social"></div><nav></nav><small></small></footer><div class="dew-collection-toast" id="collectionToast" role="status" aria-live="polite">Added to cart</div><div class="dew-scrim" id="collectionCartScrim"></div><aside class="dew-drawer" id="collectionCartDrawer" aria-label="Shopping cart"><header><b>Your cart</b><button id="closeCollectionCart" type="button" aria-label="Close cart">×</button></header><div id="collectionCartItems"></div><footer><div class="dew-total"><span>Subtotal</span><b id="collectionCartSubtotal">EGP 0</b></div><div class="dew-total" id="collectionCartDiscountRow" hidden><span>Discount</span><b id="collectionCartDiscountAmount">−EGP 0</b></div><p class="dew-cart-savings-note" id="collectionCartSavings" hidden></p><div class="dew-total"><span>Total</span><b id="collectionCartTotal">EGP 0</b></div><p id="collectionCartNote"></p><a class="dew-btn" id="collectionCheckout" href="checkout.html">Continue to checkout ↗</a></footer></aside>';
  const $=s=>document.querySelector(s);
  function cartProduct(key){
   const bits=String(key).split('::'),p=(S.products||[]).find(x=>String(x.id)===bits[0]),v=bits[1]?variants(p||{}).find(x=>String(x.id)===bits[1]):null;
   if(!p||(bits[1]&&!v))return null;
   return {p,v,key,name:p.name+(v?' · '+Object.values(v.options||{}).join(' / '):''),unit:v?effectivePrice(v):effectivePrice(p),originalUnit:v?Number(v.price||0):Number(p.price||0),max:v?Number(v.stock||0):Number(p.stock||0),image:v?.image||p.images?.[0]};
  }
  function collectionCartDiscount(lines,subtotal){
   const nowParts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()),nowMap=Object.fromEntries(nowParts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value])),now=nowMap.year+'-'+nowMap.month+'-'+nowMap.day+'T'+nowMap.hour+':'+nowMap.minute,day=now.slice(0,10);
   const live=d=>d.active!==false&&(!d.startsAt||now>=d.startsAt+'T'+(d.startTime||'00:00'))&&(!d.endsAt||now<=d.endsAt+'T'+(d.endTime||'23:59')),offer=store.offer||{},offerLive=offer.show!==false&&offer.active!==false&&(!offer.startDate||day>=offer.startDate)&&(!offer.endDate||day<=offer.endDate),selected=offerLive&&offer.type==='automatic'?(S.discounts||[]).find(d=>String(d.id)===String(offer.automaticDiscountId)&&d.method==='automatic'&&live(d)):null,d=selected||(S.discounts||[]).find(x=>x.method==='automatic'&&live(x)),lineDiscounts=lines.map(()=>0);
   if(!d)return {amount:0,label:'',lineDiscounts};let amount=0;
   const hasCollection=(cid,id)=>(S.catalogs||[]).some(c=>String(c.id)===String(cid)&&(c.productIds||[]).map(String).includes(String(id)));
   if(d.discountKind==='amount_off_products'){
    const eligible=lines.map((line,index)=>({line,index})).filter(({line})=>d.scope!=='products'||(!d.productIds?.length&&!d.collectionIds?.length)||(d.productIds||[]).map(String).includes(String(line.p.id))||(d.collectionIds||[]).some(cid=>String(line.p.catalog)===String(cid)||hasCollection(cid,line.p.id))),base=eligible.reduce((n,x)=>n+x.line.total,0),kind=d.valueType||(d.type==='fixed'?'fixed':'percentage'),value=Math.max(0,Number(d.value||0));
    amount=kind==='fixed'?Math.min(base,value):Math.round(base*Math.min(100,value)/100);if(base>0)for(const x of eligible)lineDiscounts[x.index]=amount*x.line.total/base;
   }else if(d.discountKind==='buy_x_get_y'){
    const buyIds=(d.buyProductIds||[]).map(String),buyCids=(d.buyCollectionIds||[]).map(String),getIds=(d.getProductIds||[]).map(String),getQty=Math.max(1,Number(d.getQuantity||1)),buyOk=l=>(!buyIds.length&&!buyCids.length)||buyIds.includes(String(l.p.id))||buyCids.some(cid=>hasCollection(cid,l.p.id)),buys=lines.map((line,index)=>({line,index})).filter(x=>buyOk(x.line)).sort((a,b)=>Number(getIds.includes(String(a.line.p.id)))-Number(getIds.includes(String(b.line.p.id))));
    const buyQty=buys.reduce((n,x)=>n+x.line.qty,0),buyAmount=buys.reduce((n,x)=>n+x.line.total,0),mode=d.buyMode||'quantity',reqQty=Math.max(1,Number(d.buyQuantity||1)),reqAmount=Number(d.buyAmount||0),rewardBuy=buys.reduce((n,x)=>n+(!getIds.length||getIds.includes(String(x.line.p.id))?x.line.qty:0),0),rewardOutside=lines.reduce((n,l)=>n+((!getIds.length||getIds.includes(String(l.p.id)))&&!buyOk(l)?l.qty:0),0),rewardQty=rewardBuy+rewardOutside,groups=mode==='amount'?Math.min(Math.floor(buyAmount/Math.max(1,reqAmount)),Math.floor(rewardQty/getQty)):Math.min(Math.floor((rewardBuy>0?buyQty+rewardOutside:buyQty)/(reqQty+getQty)),Math.floor(rewardQty/getQty));
    if(groups>0){const amountTarget=mode==='amount'?groups*reqAmount:0,slotsInit=mode==='amount'?null:groups*reqQty,consumed=new Map();let slots=slotsInit,counted=0;
     for(const item of buys){let take=0;for(let i=0;i<item.line.qty;i++){if(mode==='amount'?counted>=amountTarget:slots<=0)break;take++;counted+=item.line.unit;if(mode!=='amount')slots--;}if(take)consumed.set(item.index,take);if(mode==='amount'?counted>=amountTarget:slots<=0)break;}
     const rewards=lines.flatMap((line,index)=>{const qty=Math.max(0,line.qty-(consumed.get(index)||0));return (!getIds.length||getIds.includes(String(line.p.id)))?Array.from({length:qty},()=>({index,unit:line.unit})):[];}).sort((a,b)=>a.unit-b.unit);let remaining=Number(d.maxUsesPerOrder||0)>0?Math.min(groups*getQty,Number(d.maxUsesPerOrder)):groups*getQty;
     for(const reward of rewards){if(remaining<=0)break;const v=d.getValue==='free'?reward.unit:d.getValue==='percentage'?reward.unit*Math.min(100,Number(d.getAmount||0))/100:Math.min(reward.unit,Number(d.getAmount||0));lineDiscounts[reward.index]+=v;amount+=v;remaining--;}
    }
   }
   amount=Math.min(subtotal,Math.round(amount*100)/100);return {amount,label:d.title||d.code||'Automatic discount',lineDiscounts:lineDiscounts.map(v=>Math.round(v*100)/100)};
  }
const metaTrack=(event,params)=>{if(typeof window.dewMetaTrack==='function')window.dewMetaTrack(event,params);else(window.dewMetaPendingEvents||(window.dewMetaPendingEvents=[])).push({event,params:params||{}});};
  function renderCollectionCart(){
   if(!window.Cart)return;
   const c=Cart.get(),ids=Object.keys(c),valid=ids.filter(key=>!!cartProduct(key));ids.filter(key=>!valid.includes(key)).forEach(key=>delete c[key]);if(valid.length!==ids.length)Cart.set(c);
   $('#collectionCartCount').textContent=valid.reduce((n,key)=>n+Math.max(0,Number(c[key])||0),0);
   const lines=valid.map(key=>{const x=cartProduct(key);if(!x)return null;const qty=Math.max(0,Number(c[key])||0);return {...x,qty,total:x.unit*qty,originalTotal:x.originalUnit*qty};}).filter(Boolean),subtotal=lines.reduce((n,l)=>n+l.total,0),discount=collectionCartDiscount(lines,subtotal),total=Math.max(0,Math.round((subtotal-discount.amount)*100)/100);
   $('#collectionCartItems').innerHTML=lines.map((x,index)=>{const lineDiscount=Number(discount.lineDiscounts[index]||0),net=Math.max(0,Math.round((x.total-lineDiscount)*100)/100),saving=Math.max(0,Math.round((x.originalTotal-net)*100)/100),hasPriceCut=saving>0,priceHtml=hasPriceCut?'<div class="dew-line-price"><span>'+money(x.unit)+' each</span><div><del>'+money(x.originalTotal)+'</del><strong class="'+(net===0?'is-free':'is-discounted')+'">'+(net===0?'FREE':money(net))+'</strong></div><small>You save '+money(saving)+(lineDiscount>0?' · '+esc(discount.label):'')+'</small></div>':'<span>'+money(x.unit)+' each</span>';return '<div class="dew-line">'+(x.image?'<img src="'+esc(optimizedImage(x.image,240))+'" alt="'+esc(x.p.name)+'">':'<div class="dew-line-placeholder">DEW</div>')+'<div class="dew-line-info"><b>'+esc(x.name)+'</b>'+priceHtml+'<div class="dew-qty"><button type="button" data-cart-minus="'+esc(x.key)+'" aria-label="Decrease quantity">−</button><span>'+x.qty+'</span><button type="button" data-cart-plus="'+esc(x.key)+'" aria-label="Increase quantity" '+(x.qty>=x.max?'disabled':'')+'>+</button></div></div><button class="dew-remove" type="button" data-cart-remove="'+esc(x.key)+'">Remove</button></div>';}).join('')||'<p class="dew-empty">Your cart is empty. Find something lovely for your routine.</p>';
   $('#collectionCartSubtotal').textContent=money(subtotal);$('#collectionCartDiscountRow').hidden=discount.amount<=0;$('#collectionCartDiscountAmount').textContent='−'+money(discount.amount);$('#collectionCartTotal').textContent=money(total);$('#collectionCartSavings').hidden=discount.amount<=0;$('#collectionCartSavings').textContent=discount.amount>0?'You save '+money(discount.amount)+' with '+discount.label+'.':'';
   const minimum=Number(store.minOrder||0),canCheckout=subtotal>=minimum&&valid.length>0;
   $('#collectionCartNote').textContent=canCheckout?'Delivery calculated at checkout':'Minimum order: '+money(minimum);
   $('#collectionCheckout').style.opacity=canCheckout?'1':'.5';$('#collectionCheckout').style.pointerEvents=canCheckout?'auto':'none';
   document.querySelectorAll('[data-cart-minus]').forEach(b=>b.onclick=()=>{Cart.setQty(b.dataset.cartMinus,(Number(Cart.get()[b.dataset.cartMinus])||1)-1);renderCollectionCart()});
   document.querySelectorAll('[data-cart-plus]').forEach(b=>b.onclick=()=>{const x=cartProduct(b.dataset.cartPlus);if(x){Cart.add(x.key,1,x.max);metaTrack('AddToCart',{content_ids:[String(x.p.id)],content_type:'product',contents:[{id:String(x.p.id),quantity:1,item_price:Number(x.unit)||0}],value:Number(x.unit)||0,currency:'EGP'});}renderCollectionCart()});
   document.querySelectorAll('[data-cart-remove]').forEach(b=>b.onclick=()=>{Cart.setQty(b.dataset.cartRemove,0);renderCollectionCart()});
  }
  function openCollectionCart(){renderCollectionCart();$('#collectionCartDrawer').classList.add('open');$('#collectionCartScrim').classList.add('open')}
  function closeCollectionCart(){$('#collectionCartDrawer').classList.remove('open');$('#collectionCartScrim').classList.remove('open')}
  function addProduct(id,checkout){
   const p=products.find(x=>String(x.id)===String(id));if(!p||stock(p)<1)return;
   const availableVariant=variants(p).find(v=>Number(v.stock||0)>0),cartKey=availableVariant?p.id+'::'+availableVariant.id:p.id,max=availableVariant?Number(availableVariant.stock||0):Number(p.stock||0);
   if(window.Cart)Cart.add(cartKey,1,max);
   const itemPrice=availableVariant?(Number(availableVariant.salePrice)>0&&Number(availableVariant.salePrice)<Number(availableVariant.price)?Number(availableVariant.salePrice):Number(availableVariant.price)):Number(p.salePrice)>0&&Number(p.salePrice)<Number(p.price)?Number(p.salePrice):Number(p.price);
   metaTrack('AddToCart',{content_ids:[String(p.id)],content_type:'product',content_name:String(p.name||''),contents:[{id:String(p.id),quantity:1,item_price:itemPrice}],value:itemPrice,currency:'EGP'});
   renderCollectionCart();
   if(checkout){location.href='checkout.html';return;}
   const toast=$('#collectionToast');toast.textContent=p.name+' added to cart';toast.classList.add('show');clearTimeout(window.dewCollectionToastTimer);window.dewCollectionToastTimer=setTimeout(()=>toast.classList.remove('show'),2300);
  }
$('#openCollectionCart').onclick=openCollectionCart;$('#closeCollectionCart').onclick=closeCollectionCart;$('#collectionCartScrim').onclick=closeCollectionCart;
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeCollectionCart()});
  document.querySelectorAll('[data-collection-add]').forEach(b=>b.onclick=()=>addProduct(b.dataset.collectionAdd,false));
  document.querySelectorAll('[data-collection-buy]').forEach(b=>b.onclick=()=>addProduct(b.dataset.collectionBuy,true));
  renderCollectionCart();
  const storefrontUI=document.createElement('script');storefrontUI.src='storefront-ui.js?v=20261110-4';document.body.appendChild(storefrontUI);
 }catch(e){console.error(e);root.innerHTML='<main class="dew-main"><h1>Could not load this collection</h1><p>Please refresh the page.</p></main>'}
}
boot();