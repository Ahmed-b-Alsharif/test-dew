/* One shared cart drawer and line-item renderer for every storefront page. */
(function(){
 const $=s=>document.querySelector(s),money=n=>'EGP '+Number(n||0).toLocaleString('en-US'),MINIMUM_ORDER=250;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const ids={scrim:'dewCartScrim',drawer:'dewCartDrawer',items:'dewCartItems',subtotal:'dewCartSubtotal',total:'dewCartTotal',note:'dewCartNote',checkout:'dewCartCheckout'};
 let config={};
 function markup(){return '<div class="dew-scrim" id="'+ids.scrim+'"></div><aside class="dew-drawer" id="'+ids.drawer+'" data-dew-cart-version="2" aria-label="Shopping cart"><header><b>Your cart</b><button type="button" id="dewCartClose" aria-label="Close cart">×</button></header><div id="'+ids.items+'"></div><footer><div class="dew-cart-summary"><div class="dew-total"><span>Subtotal</span><b id="'+ids.subtotal+'">EGP 0</b></div><div class="dew-total"><span>Total savings</span><b id="dewCartSavings">− EGP 0</b></div><div class="dew-total"><span>Total</span><b id="'+ids.total+'">EGP 0</b></div></div><p id="'+ids.note+'" role="status" aria-live="polite"></p><button class="dew-btn" id="'+ids.checkout+'" type="button">Continue to checkout ↗</button></footer></aside>';}
 function open(){config.onOpen?.();$('#'+ids.drawer)?.classList.add('open');$('#'+ids.scrim)?.classList.add('open');}
 function close(){$('#'+ids.drawer)?.classList.remove('open');$('#'+ids.scrim)?.classList.remove('open');}
 function init(options){
  config=options||{};
  // Delegate cart controls from document so the cart remains usable if the
  // shared header is rebuilt or its button is replaced after page load.
  if(!window.__dewCartControlsBound){
   window.__dewCartControlsBound=true;
   document.addEventListener('click',e=>{
    const target=e.target;
    if(!target||typeof target.closest!=='function')return;
    if(config.openSelector&&target.closest(config.openSelector)){e.preventDefault();open();return;}
    if(target.closest('#dewCartClose')||target.closest('#'+ids.scrim)){close();}
   });
   document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  }
 }
 function render(o){o=o||{};const lines=o.lines||[],count=lines.reduce((n,x)=>n+Math.max(0,Number(x.qty)||0),0),countEl=$(config.countSelector);if(countEl&&countEl.textContent!==String(count))countEl.textContent=count;const items=$('#'+ids.items);if(!items)return;
 items.innerHTML=lines.map(x=>{const allocated=Math.max(0,Number(x.discountAmount)||0),hasAutomatic=allocated>0,unit=Number(x.unit)||0,qty=Math.max(1,Number(x.qty)||1),isBuyXGetY=x.discountKind==='buy_x_get_y',shownUnit=isBuyXGetY?unit:Math.max(0,Math.round((unit-allocated/qty)*100)/100),wasUnit=Number(x.originalUnit||unit),hasPriceReduction=wasUnit>shownUnit,lineTotal=Math.max(0,Number(x.lineTotal??(unit*qty-allocated))),originalLineTotal=Math.max(0,Math.round(wasUnit*qty*100)/100),lineSavings=Math.max(0,Math.round((originalLineTotal-lineTotal)*100)/100),savingLabel=hasAutomatic?(x.discountLabel||'Automatic discount'):(hasPriceReduction?'Sale price':''),priceHtml='<div class="dew-line-price"><div class="dew-line-unit"><strong class="'+(hasPriceReduction?'is-discounted':'')+'">'+money(shownUnit)+'</strong><span>each</span></div>'+(lineSavings>0?'<div class="dew-line-amounts"><del>'+money(originalLineTotal)+'</del><strong class="is-discounted">'+money(lineTotal)+'</strong></div><small class="dew-line-saving">You save '+money(lineSavings)+' • '+esc(savingLabel)+'</small>':'')+'</div>';return '<div class="dew-line">'+(x.image?'<img src="'+esc(x.image)+'" alt="'+esc(x.name)+'">':'<div class="dew-line-placeholder">DEW</div>')+'<div class="dew-line-info"><b>'+esc(x.name)+'</b>'+priceHtml+'<div class="dew-qty"><button type="button" data-dew-minus="'+esc(x.key)+'" aria-label="Decrease quantity">−</button><span>'+qty+'</span><button type="button" data-dew-plus="'+esc(x.key)+'" aria-label="Increase quantity" '+(qty>=Number(x.max||0)?'disabled':'')+'>+</button></div></div><button class="dew-remove" type="button" data-dew-remove="'+esc(x.key)+'">Remove</button></div>';}).join('')||'<p class="dew-empty">Your cart is empty. Find something lovely for your routine.</p>';
 $('#'+ids.subtotal).textContent=money(o.subtotal);$('#dewCartSavings').textContent='− '+money(o.savings);$('#'+ids.total).textContent=money(o.total);const note=$('#'+ids.note);if(note)note.textContent=o.note||'';const checkout=$('#'+ids.checkout),enabled=o.checkoutEnabled!==false;if(checkout){checkout.disabled=!enabled;checkout.setAttribute('aria-disabled',String(!enabled));checkout.style.opacity=enabled?'1':'.5';checkout.style.cursor=enabled?'pointer':'not-allowed';checkout.onclick=()=>{if(enabled)location.href=new URL('checkout.html',location.href).href;else if(note)note.textContent=o.note||'Minimum order is EGP '+MINIMUM_ORDER+' for products after discounts (delivery excluded).';};}}
 document.addEventListener('click',e=>{const b=e.target.closest('[data-dew-minus],[data-dew-plus],[data-dew-remove]');if(!b)return;const key=b.dataset.dewMinus||b.dataset.dewPlus||b.dataset.dewRemove;if(b.hasAttribute('data-dew-remove')){config.onRemove?.(key);return;}if(b.hasAttribute('data-dew-minus')){config.onQuantity?.(key,-1);return;}if(!b.disabled)config.onAdd?.(key);});

 function mount(){
  let scrim=$('#'+ids.scrim),drawer=$('#'+ids.drawer);
  if(drawer&&drawer.dataset.dewCartVersion!=='2'){
   drawer.remove();scrim?.remove();drawer=null;scrim=null;
  }
  if(!scrim||!drawer){
   const holder=document.createElement('div');holder.innerHTML=markup();
   if(!scrim)scrim=holder.querySelector('#'+ids.scrim);
   if(!drawer)drawer=holder.querySelector('#'+ids.drawer);
  }
  if(scrim&&scrim.parentElement!==document.body)document.body.appendChild(scrim);
  if(drawer&&drawer.parentElement!==document.body)document.body.appendChild(drawer);
 }
 function connect(options){
    mount();
  options=options||{};
  const products=options.products||[],catalogs=options.catalogs||[],discounts=options.discounts||[],offer=options.offer||{},minOrder=Math.max(MINIMUM_ORDER,Number(options.minOrder)||0);
  const productFor=id=>products.find(p=>String(p.id)===String(id));
  const resolve=key=>{
   const bits=String(key).split('::'),p=productFor(bits[0]),v=bits[1]?(p?.variants||[]).find(x=>String(x.id)===bits[1]):null;
   if(!p||(bits[1]&&!v))return null;
   const unit=item=>Number(item?.salePrice)>0&&Number(item.salePrice)<Number(item.price)?Number(item.salePrice):Number(item?.price||0);
   return {p,v,key,name:p.name+(v?' · '+Object.values(v.options||{}).join(' / '):''),unit:v?unit(v):unit(p),originalUnit:Number((v||p).price||0),max:Math.max(0,Number((v||p).stock||0)),image:v?.image||p.images?.[0]};
  };
  function calculate(lines,subtotal){
   const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()),values=Object.fromEntries(parts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value])),now=values.year+'-'+values.month+'-'+values.day+'T'+values.hour+':'+values.minute,day=now.slice(0,10);
   const live=d=>d.active!==false&&(!d.startsAt||now>=d.startsAt+'T'+(d.startTime||'00:00'))&&(!d.endsAt||now<=d.endsAt+'T'+(d.endTime||'23:59'));
   const offerLive=offer.show!==false&&offer.active!==false&&(!offer.startDate||day>=offer.startDate)&&(!offer.endDate||day<=offer.endDate),selected=offerLive&&offer.type==='automatic'?discounts.find(d=>String(d.id)===String(offer.automaticDiscountId)&&d.method==='automatic'&&live(d)):null,d=selected||discounts.find(x=>x.method==='automatic'&&live(x)),lineDiscounts=lines.map(()=>0);
   if(!d)return {amount:0,label:'',lineDiscounts,kind:''};
   let amount=0;
   const hasCollection=(cid,id)=>catalogs.some(c=>String(c.id)===String(cid)&&(c.productIds||[]).map(String).includes(String(id)));
   if(d.discountKind==='buy_x_get_y'){
    const buyIds=(d.buyProductIds||[]).map(String),buyCids=(d.buyCollectionIds||[]).map(String),getIds=(d.getProductIds||[]).map(String),getQty=Math.max(1,Number(d.getQuantity||1)),buyOk=l=>(!buyIds.length&&!buyCids.length)||buyIds.includes(String(l.p.id))||buyCids.some(cid=>hasCollection(cid,l.p.id)),buys=lines.map((line,index)=>({line,index})).filter(x=>buyOk(x.line)).sort((a,b)=>Number(getIds.includes(String(a.line.p.id)))-Number(getIds.includes(String(b.line.p.id))));
    const buyQty=buys.reduce((n,x)=>n+x.line.qty,0),buyAmount=buys.reduce((n,x)=>n+x.line.total,0),mode=d.buyMode||'quantity',reqQty=Math.max(1,Number(d.buyQuantity||1)),reqAmount=Number(d.buyAmount||0),rewardBuy=buys.reduce((n,x)=>n+(!getIds.length||getIds.includes(String(x.line.p.id))?x.line.qty:0),0),rewardOutside=lines.reduce((n,l)=>n+((!getIds.length||getIds.includes(String(l.p.id)))&&!buyOk(l)?l.qty:0),0),rewardQty=rewardBuy+rewardOutside,groups=mode==='amount'?Math.min(Math.floor(buyAmount/Math.max(1,reqAmount)),Math.floor(rewardQty/getQty)):Math.min(Math.floor((rewardBuy>0?buyQty+rewardOutside:buyQty)/(reqQty+getQty)),Math.floor(rewardQty/getQty));
    if(groups>0){
     const amountTarget=mode==='amount'?groups*reqAmount:0,slotsInit=mode==='amount'?null:groups*reqQty,consumed=new Map();let slots=slotsInit,counted=0;
     for(const item of buys){let take=0;for(let i=0;i<item.line.qty;i++){if(mode==='amount'?counted>=amountTarget:slots<=0)break;take++;counted+=item.line.unit;if(mode!=='amount')slots--;}if(take)consumed.set(item.index,take);if(mode==='amount'?counted>=amountTarget:slots<=0)break;}
     const rewards=lines.flatMap((line,index)=>{const qty=Math.max(0,line.qty-(consumed.get(index)||0));return (!getIds.length||getIds.includes(String(line.p.id)))?Array.from({length:qty},()=>({index,unit:line.unit})):[];}).sort((a,b)=>a.unit-b.unit);let remaining=Number(d.maxUsesPerOrder||0)>0?Math.min(groups*getQty,Number(d.maxUsesPerOrder)):groups*getQty;
     for(const reward of rewards){if(remaining<=0)break;const v=d.getValue==='free'?reward.unit:d.getValue==='percentage'?reward.unit*Math.min(100,Number(d.getAmount||0))/100:Math.min(reward.unit,Number(d.getAmount||0));lineDiscounts[reward.index]+=v;amount+=v;remaining--;}
    }
   }else if(d.discountKind==='amount_off_products'){
    const eligible=lines.map((line,index)=>({line,index})).filter(({line})=>d.scope!=='products'||(!d.productIds?.length&&!d.collectionIds?.length)||(d.productIds||[]).map(String).includes(String(line.p.id))||(d.collectionIds||[]).some(cid=>String(line.p.catalog)===String(cid)||hasCollection(cid,line.p.id))),base=eligible.reduce((n,x)=>n+x.line.total,0),kind=d.valueType||(d.type==='fixed'?'fixed':'percentage'),value=Math.max(0,Number(d.value||0));
    amount=kind==='fixed'?Math.min(base,value):Math.round(base*Math.min(100,value)/100);if(base>0)for(const x of eligible)lineDiscounts[x.index]=amount*x.line.total/base;
   }
   amount=Math.min(subtotal,Math.round(amount*100)/100);
   return {amount,label:d.title||d.code||'Automatic discount',kind:d.discountKind||'',lineDiscounts:lineDiscounts.map(v=>Math.round(v*100)/100)};
  }
  function refresh(){
   if(!window.Cart)return;
   const cart=Cart.get(),ids=Object.keys(cart),valid=ids.filter(key=>!!resolve(key));
   ids.filter(key=>!valid.includes(key)).forEach(key=>delete cart[key]);
   if(valid.length!==ids.length)Cart.set(cart);
   const lines=valid.map(key=>{const x=resolve(key),qty=Math.max(0,Number(cart[key])||0);return {...x,qty,total:x.unit*qty};}),saleSubtotal=lines.reduce((n,x)=>n+x.total,0),discount=calculate(lines,saleSubtotal),total=Math.max(0,Math.round((saleSubtotal-discount.amount)*100)/100),originalSubtotal=lines.reduce((n,x)=>n+(Number(x.originalUnit)||0)*x.qty,0),savings=Math.max(0,Math.round((originalSubtotal-total)*100)/100);
   const payableItems=Math.max(0,Math.round((saleSubtotal-discount.amount)*100)/100),belowMinimum=lines.length>0&&payableItems<minOrder,remaining=Math.max(0,Math.round((minOrder-payableItems)*100)/100);render({lines:lines.map((x,i)=>({key:x.key,name:x.name,image:x.image?(options.optimizeImage?options.optimizeImage(x.image):x.image):'',qty:x.qty,max:x.max,unit:x.unit,originalUnit:x.originalUnit,discountAmount:discount.lineDiscounts?.[i]||0,discountLabel:discount.label,discountKind:discount.kind,lineTotal:Math.max(0,Math.round((x.total-(discount.lineDiscounts?.[i]||0))*100)/100)})),subtotal:originalSubtotal,savings,total,checkoutEnabled:lines.length>0&&!belowMinimum,note:belowMinimum?'Add '+money(remaining)+' more in products after discounts. The EGP '+minOrder+' minimum excludes delivery.':''});
  }
  function add(key,qty=1,maxOverride){
   const item=resolve(key);if(!item||item.max<1)return false;
   const amount=Math.max(1,Math.floor(Number(qty)||1)),limit=Math.min(item.max,Number(maxOverride)>0?Number(maxOverride):item.max),before=Number(Cart.get()[key])||0;
   Cart.add(key,amount,limit);
   refresh();
   return (Number(Cart.get()[key])||0)>before;
  }
  init({openSelector:options.openSelector,countSelector:options.countSelector,onOpen:refresh,onRemove:key=>{Cart.setQty(key,0);refresh();},onQuantity:(key,delta)=>{Cart.setQty(key,(Number(Cart.get()[key])||1)+delta);refresh();},onAdd:key=>{const x=resolve(key);if(x&&x.max>0){Cart.add(key,1,x.max);options.onAdd?.(x);}refresh();}});
  // Keep the drawer and header count synchronized with every cart mutation, including
  // changes made by product cards, product pages, quantity controls, and other tabs.
  if(window.__dewCartRefreshHandler)window.removeEventListener('dew:cart-change',window.__dewCartRefreshHandler);
  if(window.__dewCartStorageHandler)window.removeEventListener('storage',window.__dewCartStorageHandler);
  window.__dewCartRefreshHandler=()=>refresh();
  window.__dewCartStorageHandler=e=>{if(e.key===Cart.key)refresh();};
  window.addEventListener('dew:cart-change',window.__dewCartRefreshHandler);
  window.addEventListener('storage',window.__dewCartStorageHandler);
  refresh();
  window.DewCartUI.add=add;
  window.DewCartUI.refresh=refresh;
  return {refresh,add};
 }

 // Mount the homepage cart immediately, then initialize its shared product data.
 // Page-specific storefront scripts may provide their already-loaded data first;
 // connect() accepts only the first successful connection to prevent competing carts.
 mount();
 init({openSelector:'#openCart',countSelector:'#cartCount'});
 async function bootstrapSharedCart(){
  if(!window.Cart)return;
  try{
   const response=await fetch('/products.json',{cache:'no-cache'});
   if(!response.ok)throw new Error('Store products unavailable');
   const data=await response.json(),products=(data.products||[]).filter(p=>p.visible!==false);
   try{
    const inventoryResponse=await fetch('https://dew-orders-api.aalshari.workers.dev/api/inventory',{cache:'no-store'});
    const inventory=await inventoryResponse.json();
    if(inventoryResponse.ok&&inventory.ok&&Array.isArray(inventory.items)){
     const stockByKey=new Map(inventory.items.map(item=>[String(item.productId)+'::'+String(item.variantId||''),Math.max(0,Number(item.stock)||0)]));
     for(const product of products){
      if(Array.isArray(product.variants)&&product.variants.length){
       for(const variant of product.variants){const key=String(product.id)+'::'+String(variant.id);if(stockByKey.has(key))variant.stock=stockByKey.get(key);}
       product.stock=product.variants.reduce((sum,variant)=>sum+Math.max(0,Number(variant.stock)||0),0);
      }else{const key=String(product.id)+'::';if(stockByKey.has(key))product.stock=stockByKey.get(key);}
     }
    }
   }catch(error){console.warn('Shared cart is using published stock until live inventory is available.',error);}
   connect({
    products,
    catalogs:data.catalogs||[],
    discounts:data.discounts||[],
    offer:data.settings?.offer||{},
    openSelector:'#openCart',
    countSelector:'#cartCount',
    onAdd:item=>{
     const id=String(item.p.id),unit=Number(item.unit)||0;
     const payload={content_ids:[id],content_type:'product',contents:[{id,quantity:1,item_price:unit}],value:unit,currency:'EGP'};
     if(typeof window.dewMetaTrack==='function')window.dewMetaTrack('AddToCart',payload);
     else if(typeof window.fbq==='function')window.fbq('track','AddToCart',payload);
    }
   });
  }catch(error){console.warn('The shared DEW cart could not load store data.',error);}
 }
 // Pages with their own data loader keep their existing product/variant-aware
 // connection. Informational and custom pages use this shared fallback.
 const pageHasCartConnector=!!(document.getElementById('app')||document.getElementById('productApp')||document.getElementById('collectionApp'))||/\/collections\.html$/i.test(location.pathname);
 if(!pageHasCartConnector)bootstrapSharedCart();

 window.DewCartUI={markup,init,open,close,render,connect,refresh:()=>{}};
 let observedCartCount=document.querySelector('#cartCount');
 const cartCountObserver=new MutationObserver(()=>{
  const current=document.querySelector('#cartCount');
  if(current&&current!==observedCartCount){observedCartCount=current;window.DewCartUI?.refresh?.();}
 });
 cartCountObserver.observe(document.documentElement,{childList:true,subtree:true});
})();