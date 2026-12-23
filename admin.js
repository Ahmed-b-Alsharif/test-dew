const $ = s => document.querySelector(s);
let D = null, SHA = null, BASE_PRODUCTS_CONTENT = null, ordersList = [], ordersSHA = null, imageLibrary = [], welcomeLeads = [], welcomeLeadsError = '', productionCostMap = {}, productionCostsAvailable = false, productionCostsError = '', tab = (() => { try { const requested=new URLSearchParams(location.search).get('tab'); return ['overview','homepage','pages','products','catalogs','media','orders','customers','discounts','offer','store','help','more'].includes(requested)?requested:'overview'; } catch { return 'overview'; } })(), q = '', chain = Promise.resolve(), themeEditorDirty = false, themeEditorDiscard = () => {};
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
const catName = id => (D.catalogs.find(c => c.id === id) || {}).name || '-';
const isDewIosWebApp = (() => { try { return new URLSearchParams(location.search).get('dew_app') === 'ios' && window.parent !== window; } catch { return false; } })();
const isNativeApp = (() => { try { return isDewIosWebApp || location.protocol === 'capacitor:' || !!window.Capacitor?.isNativePlatform?.(); } catch { return false; } })();

const isMobileAdmin = () => { try { return window.matchMedia('(max-width: 699px)').matches; } catch { return false; } };
if (isNativeApp || isMobileAdmin()) document.documentElement.classList.add('dew-native-app');
if (!isNativeApp) {
  const mobileAdminQuery = window.matchMedia?.('(max-width: 699px)');
  mobileAdminQuery?.addEventListener?.('change', event => document.documentElement.classList.toggle('dew-native-app', event.matches));
}

function setAdminUrl(nextTab, extra = {}, replace = false) {
  const params = new URLSearchParams(location.search);
  params.set('tab', nextTab);
  for (const key of ['product', 'new', 'order']) params.delete(key);
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  const url = location.pathname + (query ? '?' + query : '') + location.hash;
  history[replace ? 'replaceState' : 'pushState']({ dewAdmin: true, tab: nextTab }, '', url);
}
function navigateAdmin(nextTab, extra = {}) {
  const currentParams = new URLSearchParams(location.search);
  const leavingProductEditor = nextTab === 'products' && !Object.keys(extra).length && (currentParams.has('product') || currentParams.get('new') === '1');
  if (nextTab === tab && !Object.keys(extra).length && !leavingProductEditor) return;
  if (themeEditorDirty) {
    if (!confirm('You have unsaved theme changes. Leave without saving and discard them?')) return;
    themeEditorDiscard();
  }
  if (isNativeApp) closeModal();
  tab = nextTab;
  q = '';
  setAdminUrl(nextTab, extra);
  render();
}

/* ---------- base64 helpers ---------- */
const enc = s => { const b = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(bin); };
const dec = b => { const bin = atob(b.replace(/\n/g, '')); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new TextDecoder().decode(u); };

/* ---------- Secure admin API ---------- */
const ADMIN_API='https://dew-orders-api.aalshari.workers.dev', ADMIN_SESSION_KEY='dew_admin_session';
let nativeAdminSessionToken='', nativeAdminBridgeReady=false, nativeAdminLegacyFallback=false;
try { if(!isDewIosWebApp)localStorage.removeItem(ADMIN_SESSION_KEY); localStorage.removeItem('dew_gh'); localStorage.removeItem('dew_orders_api_key'); sessionStorage.removeItem('dew_gh'); } catch {}
function adminToken(){try{return isDewIosWebApp?(nativeAdminSessionToken||(nativeAdminLegacyFallback?(localStorage.getItem(ADMIN_SESSION_KEY)||''):'')):(sessionStorage.getItem(ADMIN_SESSION_KEY)||'')}catch{return ''}}
function setAdminToken(token){
 if(isDewIosWebApp){
  nativeAdminSessionToken=token||'';
  if(nativeAdminLegacyFallback){try{if(token)localStorage.setItem(ADMIN_SESSION_KEY,token);else localStorage.removeItem(ADMIN_SESSION_KEY)}catch{}}
 }else{try{if(token)sessionStorage.setItem(ADMIN_SESSION_KEY,token);else sessionStorage.removeItem(ADMIN_SESSION_KEY)}catch{}}
 if(isDewIosWebApp){try{window.parent.postMessage({type:'dew-admin-session',token:token||''},'*')}catch{}}
}
async function gh(method,path,body){
 const cleanPath=String(path||'').split('?')[0],url=ADMIN_API+'/api/admin/github?path='+encodeURIComponent(cleanPath);
 const headers={Authorization:'Bearer '+adminToken(),Accept:'application/vnd.github+json'};
 if(body)headers['Content-Type']='application/json';
 let r;try{r=await fetch(url,{method,cache:'no-store',headers,body:body?JSON.stringify(body):undefined})}catch{throw Error('Could not reach the secure Dew admin service.')}
 const data=await r.json().catch(()=>({}));
 if(r.status===401)throw Error('Your admin session expired. Please sign in again.');
 if(!r.ok)throw Error(data.message||data.error||'Admin service error '+r.status);
 return data;
}

async function adminInventoryRequest(method,items){
 const response=await fetch(ADMIN_API+'/api/admin/inventory',{method,headers:{Authorization:'Bearer '+adminToken(),'Content-Type':'application/json'},body:method==='PUT'?JSON.stringify({items}):undefined,cache:'no-store'});
 const result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw Error(result.error||'Could not update inventory.');return result.items||[];
}
function applyInventoryToProducts(items,products=D.products){
 const map=new Map((items||[]).map(x=>[String(x.productId)+'::'+String(x.variantId||''),Number(x.stock)||0]));
 for(const p of products||[]){if(Array.isArray(p.variants)&&p.variants.length){for(const v of p.variants){const k=String(p.id)+'::'+String(v.id);if(map.has(k))v.stock=map.get(k);}p.stock=p.variants.reduce((n,v)=>n+Math.max(0,Number(v.stock)||0),0);}else{const k=String(p.id)+'::';if(map.has(k))p.stock=map.get(k);}}
}
function inventoryItemsForProduct(p){return Array.isArray(p.variants)&&p.variants.length?p.variants.map(v=>({productId:String(p.id),variantId:String(v.id),stock:Math.max(0,Math.floor(Number(v.stock)||0))})):[{productId:String(p.id),variantId:'',stock:Math.max(0,Math.floor(Number(p.stock)||0))}];}

async function adminProductionCostsRequest(method,productId,items){
 const response=await fetch(ADMIN_API+'/api/admin/product-costs',{method,headers:{Authorization:'Bearer '+adminToken(),'Content-Type':'application/json'},body:method==='PUT'||method==='DELETE'?JSON.stringify({productId,items}):undefined,cache:'no-store'});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||!result.ok)throw Error(result.error||'Could not load or save private production costs.');
 if(method==='GET'){
  productionCostMap={};
  for(const row of result.items||[])productionCostMap[String(row.productId)]=Array.isArray(row.items)?row.items:[];
 }
 if(method==='PUT')productionCostMap[String(productId)]=Array.isArray(result.items)?result.items:[];
 if(method==='DELETE')delete productionCostMap[String(productId)];
 return result.items||[];
}

async function loadData() {
  const f = await gh('GET', 'contents/products.json?t=' + Date.now());
  SHA = f.sha; BASE_PRODUCTS_CONTENT = dec(f.content); D = JSON.parse(BASE_PRODUCTS_CONTENT);
  try { if (localStorage.getItem('dew_published_product_routes') === null) localStorage.setItem('dew_published_product_routes', JSON.stringify(productRouteSlugs())); } catch {}
  if (!D.discounts) D.discounts = [];
  D.catalogs = Array.isArray(D.catalogs) ? D.catalogs : [];
  D.catalogs.forEach(c => { if (!Array.isArray(c.productIds)) c.productIds = D.products.filter(p => p.catalog === c.id).map(p => p.id); });
  // Production costs are loaded only from the authenticated private D1 endpoint.
  (D.products||[]).forEach(product=>{if(Object.prototype.hasOwnProperty.call(product,'productionCosts'))delete product.productionCosts;});
  const inventoryItems=await adminInventoryRequest('GET');applyInventoryToProducts(inventoryItems);
  try{await adminProductionCostsRequest('GET');productionCostsAvailable=true;productionCostsError='';}catch(costLoadError){productionCostsAvailable=false;productionCostsError=costLoadError.message||'Private cost storage is not available yet.';productionCostMap={};}

  const response=await fetch(ADMIN_API+'/api/orders',{headers:{Authorization:'Bearer '+adminToken()}});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.ok)throw Error(result.error||'Could not load orders.');
  ordersList=result.orders||[];ordersSHA=null;
  welcomeLeads=[];welcomeLeadsError='';
  try{const leadResponse=await fetch(ADMIN_API+'/api/admin/welcome-leads',{headers:{Authorization:'Bearer '+adminToken()},cache:'no-store'});const leadResult=await leadResponse.json().catch(()=>({}));if(!leadResponse.ok||!leadResult.ok)throw Error(leadResult.error||'Could not load Offer contacts.');welcomeLeads=Array.isArray(leadResult.leads)?leadResult.leads:[];}catch(e){welcomeLeadsError=e.message||'Offer contacts are not available yet.';}
  try { await refreshImageLibrary(); } catch (e) { imageLibrary = []; }
}

function productRouteSlugs() {
  const slugOf=p=>String(p.shopifyHandle||p.name||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  return [...new Set((D.products||[]).filter(p=>p.visible).map(slugOf).filter(Boolean))].sort();
}
async function putGithubFileLatest(path, payload) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    let sha;
    try {
      const current = await gh('GET', 'contents/' + path);
      sha = current.sha;
    } catch (e) {
      if (!/404|not found/i.test(e.message)) throw e;
    }
    try {
      return await gh('PUT', 'contents/' + path, { ...payload, ...(sha ? { sha } : {}) });
    } catch (e) {
      lastError = e;
      if (!/sha|409|422|does not match|expected|conflict/i.test(e.message) || attempt === 3) throw e;
      await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw lastError || new Error('Could not update ' + path);
}

async function refreshProductSitemap(previousSlugs = []) {
  const origin='https://dewskincaree.com';
  const slugs=productRouteSlugs();
  const page='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="../"><title>Product | Dew Skincare</title><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700&display=swap" rel="stylesheet"><link rel="stylesheet" href="styles.css?v=20261118-social-align-2"><link rel="icon" type="image/png" href="/favicon.png?v=20261123-global-favicon-1"></head><body><div id="productApp"><div class="dew-loading">Dew Skincare</div></div><script src="cart.js?v=20261129-analytics-1"></script><script src="product.js?v=20261122-social-seo-1"></script><script src="storefront-ui.js?v=20261118-full-desktop-menu-1"></script></body></html>';
  const missing=slugs.filter(slug=>!previousSlugs.includes(slug));
  for(let i=0;i<missing.length;i+=5){
    await Promise.all(missing.slice(i,i+5).map(async slug=>{
      await putGithubFileLatest(slug+'/index.html',{message:'Publish product page: '+slug,content:enc(page)});
    }));
  }
  const urls=[origin+'/',...slugs.map(slug=>origin+'/'+slug+'/')];
  const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(loc=>'  <url><loc>'+loc.replace(/&/g,'&amp;')+'</loc><lastmod>'+new Date().toISOString().slice(0,10)+'</lastmod></url>').join('\n')+'\n</urlset>\n';
  await putGithubFileLatest('sitemap.xml',{message:'Refresh product SEO sitemap',content:enc(xml)});
}
function save(message, propagateError=false) {
  chain = chain.catch(() => {}).then(async () => {
    try {
      // Check the latest file version before saving to prevent stale-tab overwrites.
      const latest = await gh('GET', 'contents/products.json?t=' + Date.now());
      const latestContent = dec(latest.content);
      if (latest.sha !== SHA && latestContent !== BASE_PRODUCTS_CONTENT) {
        SHA = latest.sha;
        BASE_PRODUCTS_CONTENT = latestContent;
        throw new Error('Products were changed in another admin session. Your unsaved changes were not written over the newer data. Refresh this admin page, reopen the product, and apply your changes again.');
      }
      const publicData={...D,products:(D.products||[]).map(product=>{const {productionCosts,...safeProduct}=product;return safeProduct;})};
      const publicContent=JSON.stringify(publicData,null,2)+'\n';
      const r = await gh('PUT', 'contents/products.json', { message, content: enc(publicContent), sha: latest.sha });
      SHA = r.content.sha;
      BASE_PRODUCTS_CONTENT = publicContent;
      const currentSlugs=productRouteSlugs();
      let previousSlugs=[];
      try { previousSlugs=JSON.parse(localStorage.getItem('dew_published_product_routes')||'[]'); } catch {}
      if(JSON.stringify(currentSlugs)!==JSON.stringify(previousSlugs)){
        try {
          await refreshProductSitemap(previousSlugs);
          try { localStorage.setItem('dew_published_product_routes',JSON.stringify(currentSlugs)); } catch {}
          toast('Saved. Product links and sitemap updated.');
        } catch (seoError) { toast('Products saved, but the SEO sitemap could not refresh: '+seoError.message,true); }
      } else toast('Saved.');
    } catch (e) { toast(e.message, true); throw e; }
  });
  return chain.catch(error => { if(propagateError) throw error; });
}

function orderFinancialBreakdown(o,money){
 const lines=Array.isArray(o.lines)?o.lines:[];
 const itemsTotal=Math.max(0,Number(o.itemsTotal)||lines.reduce((n,l)=>n+Math.max(0,Number(l.total)||0),0));
 const hasHistoricalOriginal=Number.isFinite(Number(o.originalItemsTotal))||lines.some(l=>Number(l.originalUnit)>Number(l.unit));
 const originalItemsTotal=Math.max(itemsTotal,Number.isFinite(Number(o.originalItemsTotal))?Number(o.originalItemsTotal):lines.reduce((n,l)=>n+Math.max(Number(l.unit)||0,Number(l.originalUnit)||Number(l.unit)||0)*Math.max(0,Number(l.qty)||0),0));
 const productSaleDiscount=Math.max(0,Number(o.productSaleDiscount)||Math.round((originalItemsTotal-itemsTotal)*100)/100);
 const appliedDiscount=Math.max(0,Number(o.discount)||0),shippingDiscount=Math.max(0,Number(o.shippingDiscount)||0);
 const delivery=Math.max(0,Number(o.delivery)||0),deliveryBeforeDiscount=delivery+shippingDiscount;
 const totalSavings=productSaleDiscount+appliedDiscount+shippingDiscount;
 const method=String(o.discountInfo?.method||(o.promoCode?'code':'')).toLowerCase();
 const discountName=o.promoCode?String(o.promoCode):(o.discountInfo?.title||o.discountInfo?.name||'');
 const isPromoApplied=!!(o.promoCode||o.discountInfo?.id||o.discountInfo?.discountedLines?.length);
 const manualDiscountTitle=String(o.manualDiscountTitle||'Manual discount');
 const row=(label,value,kind='')=>'<div class="dew-admin-summary-row '+kind+'"><span>'+label+'</span><b>'+value+'</b></div>';
 let html='<section class="dew-admin-checkout-summary" aria-label="Order price summary"><h4>Order summary <button type="button" class="dew-admin-order-secondary" id="dewEditOrderSummary">Edit</button></h4>';
 html+=row('Subtotal',money(originalItemsTotal),'subtotal');
 if(productSaleDiscount>0)html+=row('Product savings','−'+money(productSaleDiscount),'saving');
 if(isPromoApplied)html+=row('Promo code · '+esc(discountName||'Applied offer'),'<span class="dew-order-promo-applied">'+(appliedDiscount>0?'−'+money(appliedDiscount):'Applied')+' <button type="button" class="dew-order-promo-remove" id="dewRemoveOrderPromo">Remove</button></span>','saving');
 else if(appliedDiscount>0)html+=row(esc(manualDiscountTitle),'−'+money(appliedDiscount),'saving');
 html+=row('Delivery',deliveryBeforeDiscount>delivery?'<del>'+money(deliveryBeforeDiscount)+'</del> '+(delivery>0?money(delivery):'<strong>Free</strong>'):delivery>0?money(delivery):'Free','delivery');
 html+='<div class="dew-admin-summary-total"><span>Total</span><strong>'+money(o.total)+'</strong></div>';
 if(totalSavings>0)html+='<p class="dew-admin-summary-you-save">You save '+money(totalSavings)+' on this order'+(shippingDiscount>0?' including free delivery':'')+'</p>';
 if(!hasHistoricalOriginal)html+='<p class="dew-admin-summary-legacy">Original product prices were not recorded for this older order.</p>';
 html+='</section>';
 return html;
}
function normalizeEgyptPhone(value){let digits=String(value||"").replace(/\D/g,"");if(digits.startsWith("0020"))digits=digits.slice(2);if(digits.startsWith("0")&&digits.length===11)digits="20"+digits.slice(1);return digits;}
function adminOrderDetailMarkup(o,money,mode='desktop'){
 const customer=o.customer||{},lines=Array.isArray(o.lines)?o.lines:[];
 const date=new Date(o.date||Date.now());
 const dateLabel=isNaN(date.getTime())?'—':date.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
 const timeLabel=isNaN(date.getTime())?'':date.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
 const paymentStatus=o.paymentStatus||'Unpaid (COD)';
 const displayAmountPaid=o.amountPaid===undefined?(paymentStatus==='Paid'?Number(o.total)||0:0):Math.max(0,Number(o.amountPaid)||0);
 const fulfillmentStatus=o.fulfillmentStatus||'Pending';
 const rawConfirmationStatus=o.confirmationStatus||'Not Yet';
 const confirmationStatus=rawConfirmationStatus==='Not confirmed'?'Not Yet':rawConfirmationStatus==='Cancelled'?'Canceled':rawConfirmationStatus;
 const method=String(o.paymentMethod||'cod').toLowerCase();
 const methodLabel=method==='instapay'?'InstaPay':'Cash on delivery';
 const area=o.area||o.areaName||o.areaId||'Not specified';
 const badge=(label,kind)=>'<span class="dew-admin-status-badge '+kind+'">'+esc(label)+'</span>';
 const waRows=[
  {kind:'order',label:'Order details + confirmation poll',status:o.whatsappOrderStatus||'not_queued',attempts:o.whatsappOrderAttempts||0,error:o.whatsappOrderError||''},
  {kind:'confirmed',label:'After-confirmation message',status:o.whatsappConfirmStatus||'not_sent',attempts:o.whatsappConfirmAttempts||0,error:o.whatsappConfirmError||''},
  {kind:'cancelled',label:'Cancellation message',status:o.whatsappCancelStatus||'not_sent',attempts:o.whatsappCancelAttempts||0,error:o.whatsappCancelError||''}
 ];
 const waLabel=s=>({sent:'Sent',pending:'Queued',retry:'Retry scheduled',sending:'Sending',failed:'Failed',not_sent:'Not triggered',not_queued:'Not queued'})[s]||s;
 const waHtml='<section class="dew-admin-order-card"><h3>WhatsApp delivery</h3>'+waRows.map(x=>'<div class="dew-admin-detail-pair"><span>'+esc(x.label)+'</span><b>'+esc(waLabel(x.status))+'</b></div>'+(x.error?'<p class="dew-admin-order-muted">Attempts: '+Number(x.attempts)+' · '+esc(x.error)+'</p>':'')+(x.status==='failed'?'<button type="button" class="dew-admin-order-secondary" data-whatsapp-retry="'+x.kind+'">Retry WhatsApp message</button>':'')).join('')+'</section>';
 const orderItemsLocked=["Shipped","Delivered","Cancelled"].includes(fulfillmentStatus)||confirmationStatus==="Canceled";
 const regularLines=lines.filter(line=>Number(line.unit)>0),giftLines=lines.filter(line=>Number(line.unit)<=0);
 const itemRows=regularLines.length?regularLines.map(line=>{ const lineIndex=lines.indexOf(line);
   const qty=Math.max(0,Number(line.qty)||0),unit=Math.max(0,Number(line.unit)||0),original=Math.max(unit,Number(line.originalUnit??line.unit)||unit);
   const lineTotal=Number.isFinite(Number(line.total))?Number(line.total):unit*qty;
   const saving=Math.max(0,(original-unit)*qty);
   const product=(D?.products||[]).find(p=>String(p.id)===String(line.id));
   const variant=product?.variants?.find(v=>String(v.id)===String(line.variantId));
   const image=variant?.image||product?.images?.[0]||'';
   const imageUrl=image?(String(image).startsWith('http')?String(image):'/'+String(image).replace(/^[/]+/,'')):'';
   const thumb=imageUrl?'<img src="'+esc(imageUrl)+'" alt="" loading="lazy">':'<span>'+esc((line.name||'P').trim()[0]||'P')+'</span>';
   const options=line.options&&Object.keys(line.options).length?Object.entries(line.options).map(([k,v])=>esc(k)+': '+esc(v)).join(' · '):'';
   const sku=variant?.sku||'';
   return '<div class="dew-admin-order-item"><div class="dew-admin-order-thumb">'+thumb+'</div><div class="dew-admin-order-item-copy"><b>'+esc(line.name||product?.name||'Product')+'</b>'+(options?'<small>'+options+'</small>':'')+(sku?'<small>SKU: '+esc(sku)+'</small>':'')+'<small>Qty '+qty+' · '+money(unit)+' each'+(original>unit?' · Was '+money(original)+' each':'')+'</small>'+(saving>0?'<small class="dew-admin-item-saving">Item savings: −'+money(saving)+'</small>':'')+'</div><div class="dew-admin-order-item-total">'+(saving>0?'<del>'+money(original*qty)+'</del>':'')+'<b>'+money(lineTotal)+'</b><small>Line total</small></div></div>';
 }).join(''):'<p class="note">No item details were saved for this order.</p>';
 const giftRows=giftLines.map(line=>'<div class="dew-admin-order-item"><div class="dew-admin-order-thumb"><span>🎁</span></div><div class="dew-admin-order-item-copy"><b>'+esc(line.name||'Free gift')+'</b><small>Qty: '+Math.max(1,Number(line.qty)||1)+'</small></div><span class="dew-admin-free-badge">FREE</span></div>').join('');
 const customerPhone=customer.phone||'';
 const customerKey=normalizeEgyptPhone(customer.phone);
 const customerOrderHistory=ordersList.filter(x=>String(x.number)!==String(o.number)&&customerKey&&normalizeEgyptPhone(x.customer?.phone)===customerKey);
 const customerLifetimeValue=customerOrderHistory.reduce((sum,x)=>sum+Math.max(0,Number(x.total)||0),Math.max(0,Number(o.total)||0));
 const whatsapp=customer.whatsapp||'';
 const address=customer.address||'No delivery address supplied';
 const customerNote=customer.note||'';
 const printId=mode==='native'?'dewNativePrintOrder':'dewPrintOrder';
 const closeId=mode==='native'?'dewNativeCloseOrder':'mCloseBtn';
 const saveStatusId=mode==='native'?'dewSaveNativeOrder':'dewSaveOrderStatus';
 const saveNoteId=mode==='native'?'saveNativeOrderNote':'saveOrderNote';
 const deleteId=mode==='native'?'dewDeleteNativeOrder':'dewDeleteOrder';
 const saveStatusLabel=mode==='native'?'Save changes':'Save order updates';
 return '<div class="dew-admin-order-detail">'+
  '<header class="dew-admin-order-header"><div class="dew-admin-order-heading"><span class="admin-eyebrow">ORDER DETAILS</span><h2>Order #'+esc(o.number||'')+'</h2><p>Placed '+dateLabel+(timeLabel?' at '+timeLabel:'')+'</p></div><div class="dew-admin-order-actions"><button type="button" class="btn" id="'+printId+'">Print / Save PDF</button><button type="button" class="btn ghost" id="'+closeId+'">'+'Back to Orders'+'</button></div></header>'+
  '<div class="dew-admin-order-statuses">'+badge(confirmationStatus,confirmationStatus==='Confirmed'?'confirmed':confirmationStatus==='Canceled'?'cancelled':'unconfirmed')+badge(paymentStatus,paymentStatus==='Paid'?'paid':'pending')+badge(fulfillmentStatus,fulfillmentStatus==='Delivered'?'fulfilled':fulfillmentStatus==='Cancelled'?'cancelled':'pending')+'</div>'+
   '<div class="dew-admin-order-layout"><main class="dew-admin-order-main">'+
   '<section class="dew-admin-order-card"><div class="dew-admin-order-card-head"><h3>Order Items ('+regularLines.length+')</h3><span>'+regularLines.reduce((n,line)=>n+Math.max(0,Number(line.qty)||0),0)+' total items</span><button type="button" class="dew-admin-order-secondary" id="dewEditOrderItems" '+(orderItemsLocked?'disabled title="Items are locked for shipped or cancelled orders"':'')+'>Edit items</button></div><div class="dew-admin-order-items">'+itemRows+'</div></section>'+orderFinancialBreakdown(o,money)+(giftRows?'<section class="dew-admin-order-card dew-admin-free-gifts"><h3>🎁 Free Gifts ('+giftLines.length+')</h3>'+giftRows+'</section>':'')+
   (customerNote?'<section class="dew-admin-order-card"><h3>Customer note</h3><p class="dew-admin-order-note">'+esc(customerNote)+'</p></section>':'')+
   '<section class="dew-admin-order-card"><h3>Internal notes</h3><p class="dew-admin-order-muted">Private notes for your team. Customers cannot see these.</p><textarea id="orderNote" rows="4" placeholder="Add a note about this order...">'+esc(o.note||'')+'</textarea><button type="button" class="dew-admin-order-secondary" id="'+saveNoteId+'">Save note</button></section>'+
   waHtml+
  '</main><aside class="dew-admin-order-sidebar">'+
   '<section class="dew-admin-order-card dew-admin-customer-card"><div class="dew-admin-order-card-head"><h3>Customer</h3><span class="dew-admin-order-muted">'+(customerPhone?'Customer profile':'Guest checkout')+'</span></div><b class="dew-admin-customer-name">'+esc([customer.first,customer.last].filter(Boolean).join(' ')||'Guest customer')+'</b><div class="dew-admin-detail-pair"><span>Phone</span><b>'+(customerPhone?'<a href="tel:'+esc(customerPhone)+'">'+esc(customerPhone)+'</a>':'—')+'</b></div><div class="dew-admin-detail-pair"><span>WhatsApp</span><b>'+(whatsapp?'<a href="https://wa.me/'+esc(whatsapp.replace(/\D/g,''))+'" target="_blank" rel="noopener">'+esc(whatsapp)+'</a>':'—')+'</b></div><div class="dew-admin-detail-pair"><span>Email</span><b>'+(customer.email?'<a href="mailto:'+esc(customer.email)+'">'+esc(customer.email)+'</a>':'—')+'</b></div><div class="dew-admin-order-divider"></div><div class="dew-admin-customer-stats"><div><b>'+(customerOrderHistory.length+1)+'</b><span>Orders</span></div><div><b>'+money(customerLifetimeValue)+'</b><span>Lifetime spend</span></div><div><b>'+(customerOrderHistory.length>0?'Returning':'First order')+'</b><span>Customer type</span></div></div><div class="dew-admin-order-history">'+(customerOrderHistory.length?customerOrderHistory.slice(0,4).map(x=>'<div class="dew-admin-detail-pair"><span>'+esc(x.number||'Previous order')+'</span><b>'+money(x.total||0)+' · '+esc(x.fulfillmentStatus||'Pending')+'</b></div>').join(''):'<small class="dew-admin-order-muted">No previous orders found for this phone number.</small>')+'</div><div class="dew-admin-order-divider"></div><div class="dew-admin-order-readonly-note">Customer details are shown as submitted at checkout.</div></section>'+'<section class="dew-admin-order-card"><h3>Delivery</h3><div class="dew-admin-detail-pair"><span>Area / Governorate</span><b>'+esc(area)+'</b></div><div class="dew-admin-detail-pair"><span>Full delivery address</span><b>'+esc(address)+'</b></div><div class="dew-admin-detail-pair"><span>Map</span><b><a href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([address,area,'Egypt'].filter(Boolean).join(', '))+'" target="_blank" rel="noopener">Open in Google Maps ↗</a></b></div><div class="dew-admin-order-readonly-note">Delivery details are shown as submitted at checkout and cannot be edited here.</div></section>'+
   '<section class="dew-admin-order-card"><h3>Fulfilment</h3><label class="dew-admin-order-field">Order status<select id="dewOrderFulfillment">'+['Pending','Processing','Shipped','Delivered','Cancelled'].map(x=>'<option '+(fulfillmentStatus===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label class="dew-admin-order-field">Payment status<select id="dewOrderPaymentStatus"><option value="Unpaid (COD)" '+(paymentStatus==='Unpaid (COD)'?'selected':'')+'>Unpaid (COD)</option><option value="Awaiting InstaPay payment" '+(paymentStatus==='Awaiting InstaPay payment'?'selected':'')+'>Awaiting InstaPay payment</option><option value="Paid" '+(paymentStatus==='Paid'?'selected':'')+'>Paid</option></select></label><label class="dew-admin-order-field">Courier<input id="dewOrderCarrier" value="'+esc(o.trackingCarrier||'')+'" placeholder="Courier name"></label><label class="dew-admin-order-field">Tracking number<input id="dewOrderTracking" value="'+esc(o.trackingNumber||'')+'" placeholder="Add tracking number"></label><label class="dew-admin-order-field">Confirmation<select id="dewOrderConfirmation"><option value="Not Yet" '+(confirmationStatus==='Not Yet'?'selected':'')+'>Not Yet</option><option value="Confirmed" '+(confirmationStatus==='Confirmed'?'selected':'')+'>Confirmed</option><option value="Canceled" '+(confirmationStatus==='Canceled'?'selected':'')+'>Canceled</option></select></label><button type="button" class="dew-admin-order-primary" id="'+saveStatusId+'">'+saveStatusLabel+'</button></section>'+
   '<div class="dew-admin-order-bottom-actions"><button type="button" class="dew-admin-order-delete" id="'+deleteId+'">Delete order</button></div>'+
  '</aside></div></div>';
}

function openOrderItemsEditor(order,onSaved){
 const locked=["Shipped","Delivered","Cancelled"].includes(String(order.fulfillmentStatus||""))||order.confirmationStatus==="Canceled";
 if(locked){toast("Items on shipped or cancelled orders cannot be edited.",true);return;}
 if(order.promoCode||order.discountInfo?.id||order.discountInfo?.discountedLines?.length){toast("This order has a promotion applied. Remove it before editing items.",true);return;}
 const money=value=>egp(Number(value||0));
 const products=(D?.products||[]).filter(p=>p&&p.id&&p.visible!==false);
 const stockFor=(p,v)=>Math.max(0,Math.floor(Number(v?.stock??p.stock)||0));
 const productOptions=products.flatMap(p=>(Array.isArray(p.variants)&&p.variants.length?p.variants:[{id:"",options:{},price:p.price,salePrice:p.salePrice,stock:p.stock}]).map(v=>{
  const stock=stockFor(p,v),optionText=v.options&&Object.values(v.options).length?" · "+Object.values(v.options).join(" / "):"";
  return '<option value="'+esc(encodeURIComponent(p.id)+"|"+encodeURIComponent(v.id||""))+'" '+(stock<1?'disabled':'')+'>'+esc(p.name+optionText+" — Stock: "+stock)+'</option>';
 })).join("");
 let draft=(Array.isArray(order.lines)?order.lines:[]).map(line=>({...line,qty:Number(line.qty)||1,unit:Number(line.unit)||0,originalUnit:Number(line.originalUnit??line.unit)||0}));
 const isCustom=line=>String(line.id||"").startsWith("custom:");
 const rowHtml=(line,index)=>'<div class="dew-order-edit-row" data-order-edit-row="'+index+'"><div class="dew-order-edit-product"><b>'+esc(line.name||"Product")+'</b><small>'+esc(isCustom(line)?"Manual item · no inventory tracking":(line.options&&Object.keys(line.options).length?Object.values(line.options).join(" / "):"Catalogue item"))+'</small></div><label>Qty<input type="number" min="1" max="99" step="1" data-edit-qty value="'+esc(line.qty)+'"></label><label>Unit price (EGP)<input type="number" min="0" step="0.01" data-edit-price value="'+esc(line.unit)+'"></label><label class="dew-order-edit-gift"><input type="checkbox" data-edit-gift '+(Number(line.unit)===0?'checked':'')+'> Free gift</label><button type="button" data-edit-remove="'+index+'" aria-label="Remove item">Remove</button></div>';
 const draw=()=>{
  const host=$("#dewOrderEditRows");if(!host)return;
  host.innerHTML=draft.map(rowHtml).join("")||'<p class="dew-admin-order-muted">No items. Add a catalogue item or a manual item below.</p>';
  host.querySelectorAll("[data-edit-remove]").forEach(button=>button.onclick=()=>{const index=Number(button.dataset.editRemove);if(!confirm("Remove this item from the order?"))return;draft.splice(index,1);draw();updateTotal();});
  host.querySelectorAll("[data-edit-gift]").forEach((checkbox,index)=>checkbox.onchange=()=>{const row=checkbox.closest("[data-order-edit-row]");row.querySelector("[data-edit-price]").value=checkbox.checked?"0":String(draft[index].originalUnit||draft[index].unit||0);updateTotal();});
 };
 modal('<div class="dew-order-editor"><header><div><span class="admin-eyebrow">ORDER ITEMS</span><h2>Edit items &amp; pricing</h2><p>Choose in-stock catalogue products or add a manual item for samples and review testing. Manual items do not change inventory.</p></div><button type="button" class="btn ghost" id="dewOrderEditCancel">Cancel</button></header><div class="dew-order-edit-rows" id="dewOrderEditRows"></div><div class="dew-order-edit-add"><label class="dew-order-edit-picker-label">In-stock products<select id="dewOrderAddProduct"><option value="">Choose a product — stock shown beside each option</option>'+productOptions+'</select></label><label><input type="checkbox" id="dewOrderAddAsGift"> Add as free gift</label><button type="button" class="dew-admin-order-secondary" id="dewOrderAddItem">＋ Add product</button></div><div class="dew-order-edit-add dew-order-edit-manual"><b>Add a manual item</b><input id="dewOrderManualName" type="text" maxlength="160" placeholder="Item name (e.g. New serum sample)"><input id="dewOrderManualPrice" type="number" min="0" max="1000000" step="0.01" placeholder="Unit price (EGP)"><input id="dewOrderManualQty" type="number" min="1" max="99" step="1" value="1" placeholder="Qty"><button type="button" class="dew-admin-order-secondary" id="dewOrderAddManual">＋ Add manual item</button><small class="dew-admin-order-muted">Manual items are saved on this order only and are not published to the storefront or deducted from stock.</small></div><div class="dew-order-edit-total" id="dewOrderEditTotal"></div><div class="dew-order-edit-actions"><button type="button" class="btn ghost" id="dewOrderEditCancelBottom">Cancel</button><button type="button" class="dew-admin-order-primary" id="dewOrderEditSave">Save item changes</button></div><p class="dew-admin-order-muted" id="dewOrderEditError"></p></div>');
 draw();
 const updateTotal=()=>{let subtotal=0;$("#dewOrderEditRows")?.querySelectorAll("[data-order-edit-row]").forEach(row=>{const qty=Math.max(0,Number(row.querySelector("[data-edit-qty]").value)||0),price=Math.max(0,Number(row.querySelector("[data-edit-price]").value)||0);subtotal+=qty*price;});$("#dewOrderEditTotal").textContent="New items subtotal: "+money(subtotal);};
 $("#dewOrderEditRows").addEventListener("input",updateTotal);
 const close=()=>closeModal();$("#dewOrderEditCancel").onclick=close;$("#dewOrderEditCancelBottom").onclick=close;
 $("#dewOrderAddItem").onclick=()=>{const selected=$("#dewOrderAddProduct").value;if(!selected){toast("Choose an in-stock product first.",true);return;}const [productId,variantId]=selected.split("|").map(decodeURIComponent);const product=products.find(p=>String(p.id)===productId);if(!product)return;const variant=(product.variants||[]).find(v=>String(v.id||"")===variantId);if(stockFor(product,variant)<1){toast("This product is out of stock.",true);return;}const original=Number(variant?.price??product.price??0),unit=$("#dewOrderAddAsGift").checked?0:Number(variant?.salePrice??product.salePrice??original),options=variant?.options||{};draft.push({id:product.id,variantId:variant?.id||"",name:product.name,options,qty:1,unit,originalUnit:Math.max(original,unit),total:unit});draw();updateTotal();};
 $("#dewOrderAddManual").onclick=()=>{const name=$("#dewOrderManualName").value.trim(),unit=Number($("#dewOrderManualPrice").value),qty=Number($("#dewOrderManualQty").value);if(!name||!Number.isFinite(unit)||unit<0||unit>1000000||!Number.isInteger(qty)||qty<1||qty>99){toast("Enter a name, valid unit price, and quantity (1–99).",true);return;}const id="custom:"+uid();draft.push({id,variantId:"",name,options:{},qty,unit,originalUnit:unit,total:Math.round(unit*qty*100)/100,customItem:true});$("#dewOrderManualName").value="";$("#dewOrderManualPrice").value="";$("#dewOrderManualQty").value="1";draw();updateTotal();};
 $("#dewOrderEditSave").onclick=async()=>{
  const rows=[...$("#dewOrderEditRows").querySelectorAll("[data-order-edit-row]")];if(!rows.length){$("#dewOrderEditError").textContent="An order must contain at least one item.";return;}
  const next=[];
  for(const row of rows){const index=Number(row.dataset.orderEditRow),source=draft[index],qty=Number(row.querySelector("[data-edit-qty]").value),unit=Number(row.querySelector("[data-edit-price]").value);if(!Number.isInteger(qty)||qty<1||qty>99||!Number.isFinite(unit)||unit<0||unit>1000000){$("#dewOrderEditError").textContent="Check each quantity and unit price.";return;}next.push({...source,qty,unit,originalUnit:Math.max(Number(source.originalUnit)||unit,unit),total:Math.round(qty*unit*100)/100});}
  const previous={lines:order.lines,itemsTotal:order.itemsTotal,originalItemsTotal:order.originalItemsTotal,productSaleDiscount:order.productSaleDiscount,total:order.total,amountPaid:order.amountPaid};
  const newSubtotal=Math.round(next.reduce((sum,line)=>sum+line.unit*line.qty,0)*100)/100,newOriginalSubtotal=Math.round(next.reduce((sum,line)=>sum+Math.max(Number(line.originalUnit)||Number(line.unit)||0,Number(line.unit)||0)*line.qty,0)*100)/100,newProductSaleDiscount=Math.round(Math.max(0,newOriginalSubtotal-newSubtotal)*100)/100,newTotal=Math.max(0,Math.round((newSubtotal+Number(order.delivery||0)-Number(order.discount||0))*100)/100);
  order.lines=next;order.itemsTotal=newSubtotal;order.originalItemsTotal=newOriginalSubtotal;order.productSaleDiscount=newProductSaleDiscount;order.total=newTotal;order.amountPaid=Math.min(Math.max(0,Number(order.amountPaid??(order.paymentStatus==="Paid"?previous.total:0))||0),newTotal);
  const button=$("#dewOrderEditSave");button.disabled=true;button.textContent="Saving…";$("#dewOrderEditError").textContent="";
  try{await saveOrders("Edit items for "+order.number,order);close();if(typeof onSaved==="function")onSaved();toast("Order items saved.");}
  catch(error){Object.assign(order,previous);button.disabled=false;button.textContent="Save item changes";$("#dewOrderEditError").textContent=error.message||"Could not save item changes.";}
 };
}
function openOrderSummaryEditor(order,onSaved){
 const locked=["Shipped","Delivered","Cancelled"].includes(String(order.fulfillmentStatus||""))||order.confirmationStatus==="Canceled";
 if(locked){toast("Order Summary is locked for shipped or cancelled orders.",true);return;}
 const money=value=>egp(Number(value||0));
 const savedDiscounts=(D?.discounts||[]).filter(d=>d&&(d.active!==false||String(d.id)===String(order.discountInfo?.id||""))&&d.discountKind!=="buy_x_get_y"&&d.type!=="buy_x_get_y");
 const previous={delivery:order.delivery,discount:order.discount,total:order.total,amountPaid:order.amountPaid,promoCode:order.promoCode,discountInfo:order.discountInfo,shippingDiscount:order.shippingDiscount,manualDiscountTitle:order.manualDiscountTitle};
 const baseDelivery=Math.max(0,Number(order.delivery||0)+Number(order.shippingDiscount||0));
 const currentId=String(order.discountInfo?.id||"");
 const currentSaved=savedDiscounts.find(d=>currentId&&String(d.id)===currentId);
 const currentIsManual=!!(order.discountInfo?.method==="manual"||(!currentSaved&&Number(order.discount||0)>0&&!order.promoCode));
 let mode=currentSaved?"saved":currentIsManual?"manual":"none";
 let selectedId=currentSaved?String(currentSaved.id):"";
 const existingManualType=order.discountInfo?.valueType||"fixed";
 const existingManualValue=existingManualType==="percentage"&&Number(order.discountInfo?.percentage)>0?Number(order.discountInfo.percentage):Number(order.discount||0);
 const dateState=d=>{
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
  const get=k=>parts.find(p=>p.type===k)?.value||"00";
  const now=get("year")+"-"+get("month")+"-"+get("day")+"T"+get("hour")+":"+get("minute");
  const start=d.startsAt?d.startsAt+"T"+(d.startTime||"00:00"):"";
  const end=d.endsAt?d.endsAt+"T"+(d.endTime||"23:59"):"";
  return (!start||now>=start)&&(!end||now<=end);
 };
 const discountBase=(d,deliveryValue=baseDelivery)=>{
  const lines=Array.isArray(order.lines)?order.lines:[];
  if(Number(d.minSpend||0)>Number(order.itemsTotal||0))throw Error("This promotion requires a minimum spend of "+money(d.minSpend)+".");
  if(Number(d.minQuantity||0)>lines.reduce((n,l)=>n+Math.max(0,Number(l.qty)||0),0))throw Error("This promotion requires more items in the order.");
  if(!dateState(d))throw Error("This promotion is outside its active dates.");
  const uses=ordersList.filter(o=>String(o.number)!==String(order.number)&&((d.id&&String(o.discountInfo?.id||"")===String(d.id))||(d.code&&String(o.promoCode||"").toUpperCase()===String(d.code).toUpperCase()))).length;
  if(Number(d.usageLimit||0)>0&&uses>=Number(d.usageLimit))throw Error("This promotion has reached its usage limit.");
  if(d.eligibility==="first_time"){
   const phone=normalizeEgyptPhone(order.customer?.phone);
   const prior=ordersList.filter(o=>String(o.number)!==String(order.number)&&phone&&normalizeEgyptPhone(o.customer?.phone)===phone).length;
   if(prior>0)throw Error("This promotion is for first-time customers only.");
  }
  if(d.onePerCustomer){
   const phone=normalizeEgyptPhone(order.customer?.phone);
   const prior=ordersList.filter(o=>String(o.number)!==String(order.number)&&phone&&normalizeEgyptPhone(o.customer?.phone)===phone&&((d.id&&String(o.discountInfo?.id||"")===String(d.id))||(d.code&&String(o.promoCode||"").toUpperCase()===String(d.code).toUpperCase()))).length;
   if(prior>0)throw Error("This customer has already used this promotion.");
  }
  if(d.discountKind==="free_shipping"||d.type==="free_shipping"){
   if(Number(d.shippingLimit||0)>0&&deliveryValue>Number(d.shippingLimit))throw Error("This promotion does not apply to this delivery fee.");
   return {amount:0,shipping:deliveryValue,discountedLines:[],kind:"free_shipping"};
  }
  const productMatches=(line)=>{
   const ids=Array.isArray(d.productIds)?d.productIds.map(String):[];
   const cids=Array.isArray(d.collectionIds)?d.collectionIds.map(String):[];
   if(d.scope!=="products"||(!ids.length&&!cids.length))return true;
   const product=(D?.products||[]).find(p=>String(p.id)===String(line.id));
   if(!product)return false;
   return ids.includes(String(line.id))||cids.some(cid=>String(product.catalog)===cid||(D?.catalogs||[]).some(c=>String(c.id)===cid&&(c.productIds||[]).map(String).includes(String(line.id))));
  };
  const eligible=lines.filter(productMatches);
  const base=eligible.reduce((n,l)=>n+Math.max(0,Number(l.unit)||0)*Math.max(0,Number(l.qty)||0),0);
  if(d.discountKind==="amount_off_products"&&d.scope==="products"&&!base)throw Error("This order has no items eligible for this promotion.");
  const value=Math.max(0,Number(d.value)||0),kind=d.valueType||((d.type==="fixed")?"fixed":"percentage");
  const amount=kind==="fixed"?Math.min(base,value):Math.round(base*Math.min(100,value)/100*100)/100;
  return {amount:Math.min(Number(order.itemsTotal||0),amount),shipping:0,discountedLines:eligible.map(l=>String(l.id)+":"+String(l.variantId||"")),kind:d.discountKind||d.type||"amount_off_order"};
 };
 const selected=()=>savedDiscounts.find(d=>String(d.id)===selectedId);
 const preview=()=>{
  let discount=0,shipping=0,label="No discount";
  if(mode==="saved"){
   const d=selected();if(d){const deliveryValue=Math.max(0,Number($("#dewSummaryDelivery")?.value)||0);const result=discountBase(d,deliveryValue);discount=result.amount;shipping=result.shipping;label=d.code||d.title||"Saved promotion";}
  }else if(mode==="manual"){
   const value=Math.max(0,Number($("#dewSummaryManualValue")?.value)||0),kind=$("#dewSummaryManualType")?.value||"fixed";
   discount=kind==="percentage"?Math.round(Number(order.itemsTotal||0)*Math.min(100,value)/100*100)/100:Math.min(Number(order.itemsTotal||0),value);
   label=$("#dewSummaryManualCode")?.value.trim()||"Manual discount";
  }
  const deliveryValue=Math.max(0,Number($("#dewSummaryDelivery")?.value)||0),delivery=Math.max(0,deliveryValue-shipping),total=Math.max(0,Math.round((Number(order.itemsTotal||0)+delivery-discount)*100)/100);
  $("#dewSummaryTotal").textContent="New total: "+money(total);
  $("#dewSummaryDiscountPreview").textContent=discount>0?"Discount: −"+money(discount):shipping>0?"Free delivery":"No discount applied";
  $("#dewSummarySelectedLabel").textContent=label;
 };
 const options=savedDiscounts.map(d=>{
  const kind=d.discountKind||d.type||"";
  const isSupported=["amount_off_order","amount_off_products","free_shipping","percentage","fixed"].includes(kind)||["percentage","fixed","free_shipping"].includes(d.type);
  const valueLabel=kind==="free_shipping"||d.type==="free_shipping"?"Free delivery":(d.valueType||d.type)==="fixed"?money(d.value)+" off":String(d.value||0)+"% off";
  return '<option value="'+esc(d.id)+'" '+(String(d.id)===selectedId?'selected':'')+' '+(!isSupported?'disabled':'')+'>'+esc((d.code||d.title||"Saved promotion")+" · "+valueLabel+(!isSupported?" · Not supported for order edits":""))+'</option>';
 }).join("");
 const currentManualCode=order.promoCode&&!currentSaved?order.promoCode:"";
 const manualInitialValue=currentIsManual?(existingManualType==="percentage"?Number(order.discountInfo?.percentage||0):Number(order.discount||0)):0;
 modal('<div class="dew-order-editor dew-order-summary-editor"><header><div><span class="admin-eyebrow">ORDER SUMMARY</span><h2>Edit order summary</h2><p>Choose a saved promotion or add a one-time manual discount.</p></div><button type="button" class="btn ghost" id="dewSummaryCancel">Cancel</button></header>'+
 '<section class="dew-summary-promo-box"><div class="dew-summary-promo-copy"><b>Promotion</b><small id="dewSummarySelectedLabel">Select a saved promotion or add a manual discount</small></div><button type="button" class="dew-admin-order-secondary" id="dewSummaryRemovePromo">Remove discount</button></section>'+
 '<div class="dew-summary-form"><label class="dew-summary-field"><span>Discount source</span><select id="dewSummaryMode"><option value="none" '+(mode==="none"?'selected':'')+'>No discount</option><option value="saved" '+(mode==="saved"?'selected':'')+'>Choose saved promotion</option><option value="manual" '+(mode==="manual"?'selected':'')+'>Add manual discount</option></select></label>'+
 '<div id="dewSummarySavedWrap"><label class="dew-summary-field"><span>Saved promotions</span><select id="dewSummarySaved"><option value="">Choose a saved promotion</option>'+options+'</select></label><p class="dew-admin-order-muted">Only active promotions are listed. Buy X Get Y offers are not applied from this order editor.</p></div>'+
 '<div id="dewSummaryManualWrap"><div class="dew-summary-manual-grid"><label class="dew-summary-field"><span>Discount name or code (optional)</span><input id="dewSummaryManualCode" type="text" maxlength="80" placeholder="e.g. MANUAL10" value="'+esc(currentManualCode)+'"></label><label class="dew-summary-field"><span>Discount type</span><select id="dewSummaryManualType"><option value="fixed" '+(existingManualType!=="percentage"?'selected':'')+'>Fixed amount (EGP)</option><option value="percentage" '+(existingManualType==="percentage"?'selected':'')+'>Percentage (%)</option></select></label><label class="dew-summary-field"><span id="dewSummaryManualValueLabel">Discount value</span><input id="dewSummaryManualValue" type="number" min="0" step="0.01" value="'+esc(manualInitialValue)+'"></label></div></div></div>'+
 '<div class="dew-order-edit-money dew-summary-delivery-grid"><label>Delivery fee (EGP)<input id="dewSummaryDelivery" type="number" min="0" step="0.01" value="'+esc(baseDelivery)+'"></label></div>'+
 '<div class="dew-summary-preview"><span id="dewSummaryDiscountPreview">No discount applied</span><strong id="dewSummaryTotal"></strong></div>'+
 '<div class="dew-order-edit-actions"><button type="button" class="btn ghost" id="dewSummaryCancelBottom">Cancel</button><button type="button" class="dew-admin-order-primary" id="dewSummarySave">Save Order Summary</button></div><p class="dew-admin-order-muted" id="dewSummaryError"></p></div>');
 const modeEl=$("#dewSummaryMode"),savedEl=$("#dewSummarySaved"),manualWrap=$("#dewSummaryManualWrap"),savedWrap=$("#dewSummarySavedWrap");
 const updateVisibility=()=>{
  mode=modeEl.value;selectedId=savedEl.value;
  savedWrap.style.display=mode==="saved"?"block":"none";
  manualWrap.style.display=mode==="manual"?"block":"none";
  $("#dewSummaryManualValueLabel").textContent=$("#dewSummaryManualType").value==="percentage"?"Discount percentage (%)":"Discount amount (EGP)";
  try{preview();$("#dewSummaryError").textContent="";}catch(error){$("#dewSummaryError").textContent=error.message;}
 };
 modeEl.onchange=()=>{mode=modeEl.value;updateVisibility();};
 savedEl.onchange=()=>{selectedId=savedEl.value;updateVisibility();};
 ["dewSummaryManualCode","dewSummaryManualType","dewSummaryManualValue","dewSummaryDelivery"].forEach(id=>$("#"+id).addEventListener("input",updateVisibility));
 $("#dewSummaryManualType").onchange=updateVisibility;
 $("#dewSummaryRemovePromo").onclick=()=>{mode="none";modeEl.value="none";savedEl.value="";selectedId="";updateVisibility();};
 const close=()=>closeModal();$("#dewSummaryCancel").onclick=close;$("#dewSummaryCancelBottom").onclick=close;
 updateVisibility();
 $("#dewSummarySave").onclick=async()=>{
  const delivery=Number($("#dewSummaryDelivery").value);
  if(!Number.isFinite(delivery)||delivery<0){$("#dewSummaryError").textContent="Enter a valid delivery fee.";return;}
  let discount=0,shipping=0,promoCode="",discountInfo=null,manualTitle="";
  try{
   if(mode==="saved"){
    const d=selected();if(!d)throw Error("Choose a saved promotion.");
    const result=discountBase(d,delivery);discount=result.amount;shipping=result.shipping;
    promoCode=d.method==="automatic"?"":String(d.code||"");
    discountInfo={id:String(d.id||""),title:d.title||d.code||"Promotion",kind:result.kind,method:d.method||"code",amount:discount,shipping,discountedLines:result.discountedLines||[]};
   }else if(mode==="manual"){
    const value=Number($("#dewSummaryManualValue").value),kind=$("#dewSummaryManualType").value,code=$("#dewSummaryManualCode").value.trim();
    if(!Number.isFinite(value)||value<=0||(kind==="percentage"&&value>100))throw Error(kind==="percentage"?"Enter a percentage from 0 to 100.":"Enter a discount amount greater than zero.");
    discount=kind==="percentage"?Math.round(Number(order.itemsTotal||0)*value/100*100)/100:Math.min(Number(order.itemsTotal||0),value);
    promoCode=code.toUpperCase();
    manualTitle=code||"Manual discount";
    discountInfo={id:"",title:manualTitle,kind:"manual",method:"manual",valueType:kind,percentage:kind==="percentage"?value:0,amount:discount,shipping:0,discountedLines:[]};
   }
  }catch(error){$("#dewSummaryError").textContent=error.message||"Check the selected discount.";return;}
  if(discount>Number(order.itemsTotal||0))discount=Number(order.itemsTotal||0);
  const effectiveDelivery=Math.max(0,delivery-shipping);
  const newTotal=Math.max(0,Math.round((Number(order.itemsTotal||0)+effectiveDelivery-discount)*100)/100);
  const button=$("#dewSummarySave");button.disabled=true;button.textContent="Saving…";
  order.amountPaid=Math.min(Math.max(0,Number(order.amountPaid??(order.paymentStatus==="Paid"?order.total:0))||0),newTotal);
  order.delivery=effectiveDelivery;order.discount=discount;order.shippingDiscount=shipping;order.promoCode=promoCode;order.discountInfo=discountInfo;order.manualDiscountTitle=manualTitle;
  order.total=newTotal;
  try{await saveOrders("Edit order summary for "+order.number,order);close();if(typeof onSaved==="function")onSaved();toast("Order Summary saved.");}
  catch(error){Object.assign(order,previous);button.disabled=false;button.textContent="Save Order Summary";$("#dewSummaryError").textContent=error.message||"Could not save Order Summary.";}
 };
}

function saveOrders(message,targetOrder){
 if(!targetOrder||!targetOrder.number) return Promise.reject(new Error('Could not identify the order to save. Refresh the order list and try again.'));
 const save=chain.catch(()=>{}).then(async()=>{
  const orderNumber=String(targetOrder.number);
  const expected={};
  for(const key of ['confirmationStatus','paymentStatus','fulfillmentStatus','trackingNumber','trackingCarrier','cancelReason','note','amountPaid','delivery','discount','itemsTotal','originalItemsTotal','productSaleDiscount','total','area','tags','lines','customer','promoCode','discountInfo','shippingDiscount','manualDiscountTitle']){
   if(targetOrder[key]!==undefined)expected[key]=targetOrder[key];
  }
  const response=await fetch(ADMIN_API+'/api/orders',{method:'PUT',headers:{'Content-Type':'application/json',Authorization:'Bearer '+adminToken()},body:JSON.stringify({orders:[targetOrder]})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.ok)throw Error(result.error||'Could not update order.');
  if(result.updatedCount!==undefined&&Number(result.updatedCount)!==1)throw Error('The server did not update this order. Refresh and try again.');
  // The Worker returns the saved order in the successful PUT response.
  // Use that authoritative record directly instead of making a second GET request.
  const saved=Array.isArray(result.orders)?result.orders.find(x=>String(x.number)===orderNumber):null;
  if(!saved)throw Error('The server saved the request but did not return the updated order. Please refresh the order list and check its status.');
  const stable=value=>JSON.stringify(value===undefined?null:value,(key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])):item);
  const normalizeLines=rows=>Array.isArray(rows)?rows.map(line=>({id:String(line.id??''),variantId:String(line.variantId??''),qty:Number(line.qty),unit:Number(line.unit),originalUnit:Number(line.originalUnit??line.unit),total:Math.round(Number(line.unit)*Number(line.qty)*100)/100,name:String(line.name||'Product'),options:line.options||{}})):rows;
  for(const [key,value] of Object.entries(expected)){
   let matches;
   if(key==='customer'){
    // The Worker sanitizes customer fields and merges them with the stored record.
    // Verify only fields explicitly sent by Admin, not extra server-owned fields.
    const fields={first:100,last:100,phone:40,whatsapp:40,email:160,address:1000};
    const sent=value&&typeof value==='object'?value:{};
    const received=saved.customer&&typeof saved.customer==='object'?saved.customer:{};
    matches=Object.entries(fields).every(([field,maxLength])=>{
     if(typeof sent[field]!=='string')return true;
     return String(received[field]??'')===sent[field].slice(0,maxLength);
    });
   }else{
    const wanted=key==='lines'?normalizeLines(value):key==='trackingCarrier'?String(value||'').slice(0,80):value;
    let actual=saved[key],received=key==='lines'?normalizeLines(actual):key==='trackingCarrier'?String(actual||'').slice(0,80):actual;
    matches=key==='amountPaid'||key==='delivery'||key==='discount'||key==='total'
     ?Number.isFinite(Number(received))&&Number.isFinite(Number(wanted))&&Math.abs(Number(received)-Number(wanted))<0.01
     :(wanted&&typeof wanted==='object')?stable(received)===stable(wanted):String(received??'')===String(wanted??'');
   }
   if(!matches)throw Error('The saved server response did not contain the expected '+key+' value. No page refresh was performed; please retry or contact support if it continues.');
  }
  Object.assign(targetOrder,saved);
  const index=ordersList.findIndex(x=>String(x.number)===orderNumber);
  if(index>=0)ordersList[index]=targetOrder;
  return targetOrder;
 });
 chain=save.catch(()=>{});
 return save;
}
async function refreshImageLibrary() {
  const files = await gh('GET', 'contents/images');
  imageLibrary = Array.isArray(files) ? files.filter(x => x.type === 'file' && /\.(webp|png|jpe?g|gif|avif)$/i.test(x.name || '')).map(x => ({ name: x.name, path: x.path, sha:x.sha, url:new URL(x.path,document.baseURI).href })) : [];
  return imageLibrary;
}
async function uploadImage(dataUrl) {
  const isWebP = /^data:image\/webp;base64,/i.test(dataUrl);
  const extension = isWebP ? 'webp' : 'jpg';
  const name = `${Date.now()}-${uid()}.${extension}`;
  const path = 'images/' + name;
  await gh('PUT', 'contents/' + path, { message: 'Add optimized photo ' + name, content: dataUrl.split(',')[1] });
  imageLibrary = [{ name, path, url:new URL(path,document.baseURI).href }, ...imageLibrary.filter(x => x.path !== path)];
  return path;
}
function chooseMedia(onChoose) {
  const files=imageLibrary||[];
  modal('<div class="media-picker-head"><div><span class="admin-eyebrow">STORE CONTENT</span><h2>Choose from Media Library</h2><p>Select an image already uploaded to your Dew store.</p></div><button type="button" class="admin-view-store" id="closeMediaPicker">Close</button></div><div class="media-picker-grid">'+(files.map((f,i)=>'<button type="button" class="media-picker-item" data-pick-media="'+i+'"><img src="'+esc(f.url)+'" alt="'+esc(f.name)+'"><span>'+esc(f.name)+'</span></button>').join('')||'<p class="editor-hint">No saved photos yet. Upload a photo in Media Library first.</p>')+'</div>');
  $('#modal').classList.add('media-picker-modal');
  $('#closeMediaPicker').onclick=()=>{$('#modal').classList.remove('media-picker-modal');closeModal();};
  document.querySelectorAll('[data-pick-media]').forEach(b=>b.onclick=()=>{const item=files[Number(b.dataset.pickMedia)];if(item){$('#modal').classList.remove('media-picker-modal');closeModal();onChoose(item.path,item);}});
}
async function deleteMediaFile(item) {
  let lastError;
  for(let attempt=0;attempt<3;attempt++){
    const current=await gh('GET','contents/'+item.path);
    try{
      await gh('DELETE','contents/'+item.path,{message:'Delete media file '+item.name,sha:current.sha});
      return;
    }catch(err){
      lastError=err;
      if(!/does not match|expected|sha|409|422/i.test(String(err.message||err)))throw err;
      await new Promise(resolve=>setTimeout(resolve,350));
    }
  }
  throw lastError||Error('Could not delete the photo because its file version kept changing. Please try again.');
}
function toast(msg, bad) {
  const t = $('#toast'); t.textContent = msg; t.style.background = bad ? 'var(--red)' : 'var(--green)'; t.style.display = 'block';
  clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = 'none', bad ? 7000 : 3500);
}

window.addEventListener('popstate',()=>{const params=new URLSearchParams(location.search);const requested=params.get('tab');const allowed=['overview','homepage','pages','products','catalogs','media','orders','customers','discounts','store','help','more'];tab=allowed.includes(requested)?requested:'overview';q='';render();});

function showNativeAdminLocked(message='Unlock Dew Admin to continue.'){
 $('#app').innerHTML=`<div class="login box" style="text-align:center"><h2>Dew Admin</h2><p>${esc(message)}</p><button class="btn red" id="nativeAdminUnlock" style="width:100%;margin-top:12px">Unlock with Face ID</button></div>`;
 $('#nativeAdminUnlock').onclick=()=>{ $('#nativeAdminUnlock').disabled=true;$('#nativeAdminUnlock').textContent='Waiting for Face ID…';try{window.parent.postMessage({type:'dew-admin-request-unlock'},'*')}catch{} };
}
if(isDewIosWebApp){
 window.addEventListener('message',event=>{
  if(event.source!==window.parent||!['capacitor://localhost','http://localhost'].includes(event.origin))return;
  const data=event.data;if(!data||typeof data!=='object')return;
  if(data.type==='dew-admin-native-auth-supported'){nativeAdminBridgeReady=true;return;}
  else if(data.type==='dew-admin-unlock'&&typeof data.token==='string'&&data.token.length>20){setAdminToken(data.token);start();}
  else if(data.type==='dew-admin-no-session'){setAdminToken('');showLogin();}
  else if(data.type==='dew-admin-locked'){showNativeAdminLocked(data.message||'Face ID was not completed. Try again to unlock Dew Admin.');}
 });
 showNativeAdminLocked('Checking your secure DEW Admin session…');
 try{window.parent.postMessage({type:'dew-admin-ready'},'*')}catch{}
 // Compatibility for an older installed IPA: keep its existing web-storage login working until the new native Face ID build is installed.
 setTimeout(()=>{
  if(nativeAdminBridgeReady)return;
  nativeAdminLegacyFallback=true;
  try{nativeAdminSessionToken=localStorage.getItem(ADMIN_SESSION_KEY)||''}catch{nativeAdminSessionToken=''}
  start();
 },1800);
}

/* ---------- login ---------- */
async function start(){
 if(!adminToken())return showLogin();
 try{await loadData();render()}catch(e){
  const message=String(e?.message||e||'Could not load Admin data.');
  if(/session expired|unauthorized/i.test(message)){setAdminToken('');showLogin(message);return;}
  showAdminLoadError(message);
 }
}
function showAdminLoadError(message){
 $('#app').innerHTML=`<div class="login box" style="text-align:center"><h2>Dew Admin</h2><p>You're still signed in, but Admin data couldn't be loaded.</p><div class="err">${esc(message)}</div><button class="btn red" id="adminRetry" style="width:100%;margin-top:12px">Try again</button></div>`;
 $('#adminRetry').onclick=()=>{ $('#adminRetry').disabled=true; $('#adminRetry').textContent='Loading...'; start(); };
}
function showLogin(msg){
 $('#app').innerHTML=`<div class="login box" style="text-align:left"><h2 style="text-align:center">Dew Admin</h2><p style="text-align:center">Private store management</p><form id="lf">
 <label>Username</label><input id="adminUser" type="text" autocomplete="username" required>
 <label>Password</label><input id="adminPass" type="password" autocomplete="current-password" required>
 <div class="err" id="le">${esc(msg||'')}</div><button class="btn red" style="width:100%;margin-top:6px">Sign in</button></form>
 <p class="note">Authorized Dew administrators only.</p><p style="text-align:center"><a href="./">Back to the shop</a></p></div>`;
 $('#lf').onsubmit=async e=>{
  e.preventDefault();const username=$('#adminUser').value.trim(),password=$('#adminPass').value;$('#le').textContent='Signing in...';
  try{
   const response=await fetch(ADMIN_API+'/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
   const result=await response.json().catch(()=>({}));if(!response.ok||!result.ok||!result.token)throw Error(result.error||'Sign-in failed.');
   setAdminToken(result.token);$('#adminPass').value='';await loadData();render();
  }catch(er){
   const message=String(er?.message||er||'Sign-in failed.');
   if(adminToken()&&/session expired|unauthorized/i.test(message)){setAdminToken('');}
   if(adminToken()){showAdminLoadError(message);return;}
   $('#le').textContent=message;
  }
 };
}

/* ---------- shell ---------- */
function render() {
  try { sessionStorage.setItem('dew_admin_tab',tab); } catch {}
  const tabs = [['overview','Overview'],['homepage','Theme editor'],['pages','Pages'],['products','Products'],['catalogs','Collections'],['media','Media library'],['orders','Orders'],['customers','Customers'],['discounts','Discounts'],['offer','Offer'],['store','Settings'],['help','Help']];
  const names = Object.fromEntries(tabs);
  const mobileNav = `<nav class="app-bottom-nav" aria-label="Main navigation">
    <button class="app-tab ${tab==='overview'?'active':''}" data-t="overview"><span class="app-tab-icon">⌂</span><span>Home</span></button>
    <button class="app-tab ${tab==='orders'?'active':''}" data-t="orders"><span class="app-tab-icon"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg></span><span>Orders</span>${ordersList.length?`<i>${ordersList.length}</i>`:''}</button>
    <button class="app-tab ${tab==='products'?'active':''}" data-t="products"><span class="app-tab-icon">◇</span><span>Products</span></button>
    <button class="app-tab ${tab==='more' || !['overview','orders','products'].includes(tab)?'active':''}" data-t="more"><span class="app-tab-icon">☰</span><span>Menu</span></button>
  </nav>`;
  $('#app').innerHTML = `
    <div class="admin-shell">
      <aside class="admin-sidebar">
        <a class="admin-brand" href="./"><span class="admin-mark">dew</span><span><b>Dew Skincare</b><small>STORE ADMIN</small></span></a>
        <div class="side-caption">STORE MANAGEMENT</div>
        <nav class="admin-nav">${tabs.map(([k,n]) => `<button class="side-link ${tab===k?'active':''}" data-t="${k}"><span class="side-dot"></span><span>${n}</span>${k==='orders'&&ordersList.length?`<i>${ordersList.length}</i>`:''}</button>`).join('')}</nav>
        <div class="admin-sidebar-actions">
          <a class="admin-view-store" href="https://dewskincaree.com/" target="_blank" rel="noopener noreferrer">View storefront ↗</a>
          <button class="admin-signout" id="out" type="button">Sign out</button>
        </div>
        <div class="sidebar-bottom"><span class="status-dot"></span><span><b>Store connected</b><small>GitHub sync enabled</small></span></div>
      </aside>
      <main class="admin-main">
        <section class="admin-content" id="view"></section>
      </main>
      ${mobileNav}
    </div>`;
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { if (b.dataset.t === 'orders' && tab === 'orders' && new URLSearchParams(location.search).has('order')) { backToOrders(); return; } navigateAdmin(b.dataset.t); });
  $('#out').onclick=async()=>{if(themeEditorDirty){if(!confirm('You have unsaved theme changes. Sign out and discard them?'))return;themeEditorDiscard();}const token=adminToken();try{await fetch(ADMIN_API+'/api/admin/logout',{method:'POST',headers:{Authorization:'Bearer '+token}})}catch{}setAdminToken('');D=null;showLogin()};
  const routeParams = new URLSearchParams(location.search);
  if (tab === 'orders' && routeParams.has('order')) renderOrderPage(routeParams.get('order'));
  else if (tab === 'products' && (routeParams.has('product') || routeParams.get('new') === '1')) productForm(routeParams.get('product') || '');
  else ({ overview, homepage, pages, products, catalogs, media, orders, customers, discounts, offer, store, help, more })[tab]();
}
function openOrderPage(orderNumber){
 const params=new URLSearchParams(location.search);params.set('tab','orders');params.set('order',String(orderNumber));
 history.pushState({dewAdmin:true,tab:'orders',order:String(orderNumber),dewOrderPage:true},'',location.pathname+'?'+params.toString()+location.hash);
 tab='orders';render();
}
function backToOrders(){
 const params=new URLSearchParams(location.search);
 if(history.state?.dewOrderPage){history.back();return;}
 params.set('tab','orders');params.delete('order');
 history.replaceState({dewAdmin:true,tab:'orders'},'',location.pathname+'?'+params.toString()+location.hash);
 tab='orders';render();
}
function orderHasPromotion(order){return !!(order?.promoCode||order?.discountInfo?.id||order?.discountInfo?.discountedLines?.length);}
async function removeOrderPromotion(order,onSaved){
 if(!orderHasPromotion(order))return;
 if(!confirm("Remove the applied promo from this order? The promo discount will be cleared and any free-shipping discount will be restored to the delivery fee."))return;
 const previous={promoCode:order.promoCode,discountInfo:order.discountInfo,shippingDiscount:order.shippingDiscount,delivery:order.delivery,discount:order.discount,total:order.total,amountPaid:order.amountPaid,manualDiscountTitle:order.manualDiscountTitle,removePromotion:order.removePromotion};
 const restoredDelivery=Math.max(0,Number(order.delivery||0)+Number(order.shippingDiscount||0));
 const itemsTotal=(Array.isArray(order.lines)?order.lines:[]).reduce((sum,line)=>sum+Math.max(0,Number(line.unit)||0)*Math.max(0,Number(line.qty)||0),0);const restoredTotal=Math.max(0,Math.round((itemsTotal+restoredDelivery)*100)/100);order.itemsTotal=Math.round(itemsTotal*100)/100;order.promoCode="";order.discountInfo=null;order.shippingDiscount=0;order.delivery=restoredDelivery;order.discount=0;order.total=restoredTotal;order.amountPaid=Math.min(Math.max(0,Number(order.amountPaid)||0),restoredTotal);order.manualDiscountTitle="Manual discount";order.removePromotion=true;
 try{await saveOrders("Remove promotion from "+order.number,order);delete order.removePromotion;if(typeof onSaved==="function")onSaved();toast("Promo removed. You can now add a manual discount.");}
 catch(error){Object.assign(order,previous);toast(error.message||"Could not remove the promo.",true);}
}
async function removeOrderLine(order,lineIndex,onSaved){
 const locked=["Shipped","Delivered","Cancelled"].includes(String(order.fulfillmentStatus||""))||order.confirmationStatus==="Canceled";
 if(locked){toast("Items on shipped or cancelled orders cannot be edited.",true);return;}
 if(orderHasPromotion(order)){toast("Remove the applied promo before removing an order item.",true);return;}
 const lines=Array.isArray(order.lines)?order.lines:[],index=Number(lineIndex);
 if(!Number.isInteger(index)||index<0||index>=lines.length)return;
 if(lines.length<=1){toast("An order must keep at least one item. You can replace this item instead.",true);return;}
 const line=lines[index];if(!confirm("Remove "+String(line.name||"this item")+" from order "+order.number+"?"))return;
 const previous={lines:order.lines,itemsTotal:order.itemsTotal,originalItemsTotal:order.originalItemsTotal,productSaleDiscount:order.productSaleDiscount,discount:order.discount,total:order.total,amountPaid:order.amountPaid};
 const next=lines.filter((_,i)=>i!==index),itemsTotal=next.reduce((sum,item)=>sum+Math.max(0,Number(item.unit)||0)*Math.max(0,Number(item.qty)||0),0),originalItemsTotal=next.reduce((sum,item)=>sum+Math.max(0,Number(item.originalUnit??item.unit)||0)*Math.max(0,Number(item.qty)||0),0),delivery=Math.max(0,Number(order.delivery)||0),discount=Math.min(Math.max(0,Number(order.discount)||0),itemsTotal+delivery),total=Math.max(0,Math.round((itemsTotal+delivery-discount)*100)/100);
 order.lines=next;order.itemsTotal=Math.round(itemsTotal*100)/100;order.originalItemsTotal=Math.round(originalItemsTotal*100)/100;order.productSaleDiscount=Math.round(Math.max(0,originalItemsTotal-itemsTotal)*100)/100;order.discount=discount;order.total=total;order.amountPaid=Math.min(Number(order.amountPaid??(order.paymentStatus==="Paid"?previous.total:0))||0,total);
 try{await saveOrders("Remove item from "+order.number,order);if(typeof onSaved==="function")onSaved();toast("Order item removed and inventory updated.");}
 catch(error){Object.assign(order,previous);toast(error.message||"Could not remove the order item.",true);}
}
function renderOrderPage(orderNumber){
 const index=ordersList.findIndex(x=>String(x.number)===String(orderNumber)),order=ordersList[index];
 if(!order){$('#view').innerHTML='<section class="dew-order-page-missing"><button type="button" class="dew-order-back" id="dewOrderBack">← Back to Orders</button><h2>Order not found</h2><p>This order may have been deleted or is no longer available.</p></section>';$('#dewOrderBack').onclick=backToOrders;return;}
 const native=isNativeApp||isMobileAdmin(),mode=native?'native':'desktop',money=value=>egp(Number(value||0));
 $('#view').innerHTML='<section class="dew-order-page-shell"><div class="dew-order-page-top"><button type="button" class="dew-order-back" id="dewOrderBack">← Back to Orders</button><div class="dew-order-page-top-status">'+(order.confirmationStatus==='Confirmed'?'<span class="dew-admin-status-badge confirmed">✓ Confirmed</span>':'<span class="dew-admin-status-badge unconfirmed">'+esc(order.confirmationStatus||'Not Yet')+'</span>')+'</div></div>'+adminOrderDetailMarkup(order,money,mode)+'</section>';
 const byId=id=>document.getElementById(id);byId('dewOrderBack').onclick=backToOrders;
 const printButton=byId(native?'dewNativePrintOrder':'dewPrintOrder');if(printButton)printButton.onclick=()=>printCustomerOrder(order);
 const closeButton=byId(native?'dewNativeCloseOrder':'mCloseBtn');if(closeButton)closeButton.onclick=backToOrders;
 const refresh=()=>renderOrderPage(order.number);
 byId('dewEditOrderItems').onclick=()=>openOrderItemsEditor(order,refresh);
 byId('dewEditOrderSummary').onclick=()=>openOrderSummaryEditor(order,refresh);
 byId('dewRemoveOrderPromo')?.addEventListener('click',()=>removeOrderPromotion(order,refresh));
 const waButton=document.createElement('button');waButton.type='button';waButton.className='btn ghost';waButton.textContent='WhatsApp';printButton?.after(waButton);waButton.onclick=()=>dewOrderWhatsApp(order);
 bindWhatsAppRetryButtons(order,refresh);
 const saveExtra=async(fields,buttonId,message)=>{const previous={};for(const key of Object.keys(fields)){previous[key]=order[key];order[key]=fields[key];}const button=byId(buttonId);if(button){button.disabled=true;button.textContent='Saving…';}try{await saveOrders('Update '+order.number,order);toast(message);refresh();}catch(error){for(const key of Object.keys(fields)){if(previous[key]===undefined)delete order[key];else order[key]=previous[key];}if(button){button.disabled=false;button.textContent='Save';}toast(error.message||'Could not save order.',true);}};
 byId(native?'dewSaveNativeOrder':'dewSaveOrderStatus').onclick=async()=>{const fields={fulfillmentStatus:byId('dewOrderFulfillment').value,paymentStatus:byId('dewOrderPaymentStatus').value,trackingNumber:byId('dewOrderTracking').value.trim(),confirmationStatus:byId('dewOrderConfirmation').value,trackingCarrier:byId('dewOrderCarrier').value.trim()},previous={};for(const key of Object.keys(fields)){previous[key]=order[key];order[key]=fields[key];}const button=byId(native?'dewSaveNativeOrder':'dewSaveOrderStatus');button.disabled=true;button.textContent='Saving…';try{await saveOrders('Update '+order.number,order);toast('Order updated.');refresh();}catch(error){Object.assign(order,previous);button.disabled=false;button.textContent=native?'Save changes':'Save order updates';toast(error.message||'Could not update order.',true);}};
 byId(native?'saveNativeOrderNote':'saveOrderNote').onclick=async()=>{const old=order.note;order.note=byId('orderNote').value.trim();const button=byId(native?'saveNativeOrderNote':'saveOrderNote');button.disabled=true;button.textContent='Saving…';try{await saveOrders('Save note for '+order.number,order);toast('Order note saved.');refresh();}catch(error){order.note=old;button.disabled=false;button.textContent='Save note';toast(error.message||'Could not save note.',true);}};
 byId(native?'dewDeleteNativeOrder':'dewDeleteOrder').onclick=async()=>{if(!confirm('Delete this order record? This cannot be undone.'))return;const button=byId(native?'dewDeleteNativeOrder':'dewDeleteOrder');button.disabled=true;try{const response=await fetch(ADMIN_API+'/api/orders/'+encodeURIComponent(order.number),{method:'DELETE',headers:{Authorization:'Bearer '+adminToken()}}),result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw Error(result.error||'Could not delete order.');ordersList.splice(index,1);toast('Order deleted.');backToOrders();}catch(error){button.disabled=false;toast(error.message||'Could not delete order.',true);}};
}
function modal(html) { $('#modal').innerHTML = html; $('#ov').classList.add('open'); }
function closeModal() { $('#ov').classList.remove('open'); }
$('#ov').onclick = e => { if (e.target.id === 'ov') closeModal(); };
const searchBox = () => `<input id="q" value="${esc(q)}" placeholder="Search" style="padding:9px 14px;border-radius:999px;border:1.5px solid #cfd3cc;margin-bottom:12px">`;
function bindSearch() { const el = $('#q'); if (!el) return; el.oninput = () => { q = el.value; const pos = q.length; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); }; }


/* ---------- homepage editor ---------- */
function homepage() {
  const base={"announcement":{"show":true,"text":"Buy 2 Get 1 Free | Free delivery on orders over 600 EGP","link":"#shop"},"header":{"logo":"Dew","logoImage":"","links":[{"label":"Shop","url":"#shop"},{"label":"Our Story","url":"#about"},{"label":"Contact","url":"#contact"}]},"hero":{"show":true,"title":"Your Skin. Your Natural Glow.","text":"Thoughtful skincare, made with love in Egypt.","button":"Discover the collection","url":"#shop","image":"","mobileImage":"","showButton":true,"buttonPosition":"left"},"categories":{"show":true,"title":"Shop by category","items":[{"title":"Face Care","image":"","url":"#shop"},{"title":"Lip Care","image":"","url":"#shop"},{"title":"Body Care","image":"","url":"#shop"},{"title":"Hair Care","image":"","url":"#shop"}]},"products":{"show":true,"title":"Our Best Sellers","limit":5,"productIds":[]},"productSections":[],"collectionFrame":{"show":true,"background":"#fffefa","borderColor":"#dce8e2","borderWidth":1,"radius":18,"padding":30,"mobilePadding":13,"shadow":true},"promo":{"show":true,"title":"A little more love for your skin","text":"Explore your everyday skincare essentials.","button":"Shop now","url":"#shop","image":"","mobileImage":"","showButton":true,"buttonPosition":"left"},"benefits":{"show":true,"items":["Made in Egypt","Thoughtfully selected ingredients","Cruelty-free","Delivery across Egypt"]},"reviews":{"show":true,"title":"Kind words from our customers","items":[{"name":"Your customer","text":"Customer feedback will appear here.","stars":5}]},"social":{"show":true,"title":"A little Dew every day","handle":"@dew_skincaree","images":["","","","","",""]},"newsletter":{"show":true,"title":"Stay in the glow","text":"Get updates, skincare tips and special offers.","button":"Join us"},"footer":{"show":true,"about":"Natural skincare, made with love in Egypt.","copyright":"All rights reserved.","links":[{"label":"About","url":"#about"},{"label":"Contact","url":"#contact"}]},"customBanners":{"show":true,"items":[]},"theme":{"green":"#1c524e","cream":"#fbf8f1","ink":"#183b35","accent":"#e7eee5"}};
  const h=D.settings.homepage||(D.settings.homepage=JSON.parse(JSON.stringify(base)));if(!Array.isArray(h.announcement?.messages))h.announcement.messages=[h.announcement?.text||base.announcement.text];const originalHomepage=JSON.parse(JSON.stringify(h));const hadProductPage=Object.prototype.hasOwnProperty.call(D.settings,'productPage');const originalProductPage=hadProductPage?JSON.parse(JSON.stringify(D.settings.productPage)):undefined;let savedThemeSnapshot='';const themeSnapshot=()=>JSON.stringify({homepage:h,productPage:D.settings.productPage??null});savedThemeSnapshot=themeSnapshot();themeEditorDirty=false;themeEditorDiscard=()=>{D.settings.homepage=JSON.parse(JSON.stringify(originalHomepage));if(hadProductPage)D.settings.productPage=JSON.parse(JSON.stringify(originalProductPage));else delete D.settings.productPage;themeEditorDirty=false;};const updateSaveBar=()=>{themeEditorDirty=themeSnapshot()!==savedThemeSnapshot;const b=$('#saveAllTheme');if(b){b.disabled=!themeEditorDirty;b.textContent=themeEditorDirty?'Save All Changes':'All Changes Saved';}const status=$('#themeSaveStatus');if(status)status.textContent=themeEditorDirty?'You have unsaved changes':'All changes saved';};if(!window.__dewThemeUnloadGuard){window.__dewThemeUnloadGuard=true;window.addEventListener('beforeunload',e=>{if(themeEditorDirty){e.preventDefault();e.returnValue='';}});}
  const mergeObj=(a,b)=>{for(const k of Object.keys(b)){const v=b[k];if(a[k]===undefined)a[k]=v&&typeof v==='object'?JSON.parse(JSON.stringify(v)):v;else if(v&&typeof v==='object'&&!Array.isArray(v)&&a[k]&&typeof a[k]==='object'&&!Array.isArray(a[k]))mergeObj(a[k],v);}return a;};mergeObj(h,base);
  // Keep these settings in the saved store data, but do not expose their controls in Theme Editor.
  const sections=[['announcement','Announcement bar','Messages, motion and visibility'],['header','Header & navigation','Logo, menu links and positioning'],['hero','Hero banner','Full-width image, text and button'],['customBanners','Custom banners','Add, position and customize extra banners'],['categories','Collection list','Shop by category tiles'],['products','Featured products','Product cards on homepage'],['promo','Image banner','Promotional image and text'],['benefits','Benefits','Trust and delivery messages'],['social','Instagram gallery','Social photo strip'],['newsletter','Newsletter','Email signup area'],['footer','Footer','Bottom links and brand details']];
  let selected='hero';
  const pathSet=(obj,path,value)=>{const bits=path.split('.');let cur=obj;for(let i=0;i<bits.length-1;i++){const k=/^\d+$/.test(bits[i])?+bits[i]:bits[i];if(cur[k]===undefined)cur[k]=/^\d+$/.test(bits[i+1])?[]:{};cur=cur[k];}const last=bits.at(-1);cur[/^\d+$/.test(last)?+last:last]=value;};
  const field=(path,label,value,type='text')=>`<div class="editor-field"><label>${label}</label><input type="${type}" data-hp="${path}" value="${esc(value??'')}"></div>`;
  const area=(path,label,value)=>`<div class="editor-field"><label>${label}</label><textarea rows="3" data-hp="${path}">${esc(value??'')}</textarea></div>`;
  const photo=(path,label,value)=>{const hint=path==='hero.image'||path==='hero.mobileImage'||path==='promo.image'||path==='promo.mobileImage'||/customBanners\\.items\\.\\d+\\.image/.test(path)?'Recommended banner image sizes: Laptop / desktop 1850 × 708 px. Mobile 1350 × 1080 px. Upload separate desktop and mobile versions where available; the storefront crops images to fit these proportions.':path==='header.logoImage'?'Your logo keeps its proportions on every screen.':'';return `<div class="editor-field"><label>${label}</label><div class="homepage-upload-preview">${value?'<img src="'+esc(value)+'" alt="">':'<span>Image preview</span>'}<label class="media-add">Upload photo<input type="file" accept="image/*" data-hp-upload="${path}"></label><button type="button" class="text-link" data-media-hp="${path}">Choose from Media Library</button></div>${hint?'<small class="editor-hint">'+hint+'</small>':''}</div>`;};
  const editorFor=key=>{
    const x=h[key]||{};
    if(key==='productPage'){const p=D.settings.productPage||(D.settings.productPage={});const defaults={addCartText:'Add to cart',buyNowText:'Buy it now',howToUseTitle:'How to use',detailsTitle:'Product details',shippingTitle:'Shipping & payment',currencyPrefix:'EGP ',currencySuffix:'',headingColor:'#1c524e',textColor:'#65746a',priceColor:'#1d2e25',buttonColor:'#1c524e',buttonTextColor:'#ffffff',buttonBorderColor:'#1c524e',buttonRadius:3,buttonHeight:50,buttonFontSize:13,priceFontSize:21,quantityWidth:42,quantityHeight:47,quantityFontSize:13,quantityBackground:'#eaf2ec',quantityBorderColor:'#9dbba7',buttonLayout:'vertical',showTags:true,tagsPosition:'under-description',showStock:true,showQuantity:true,showDeliveryNotes:true,showHowToUse:true,showDetails:true,showShipping:true,showCategory:true};for(const [k,v] of Object.entries(defaults))if(p[k]===undefined)p[k]=v;if(p.quantityBackground==='#ffffff')p.quantityBackground='#eaf2ec';const f=(k,label,type='text')=>field('productPage.'+k,label,p[k],type);const col=(k,label)=>f(k,label,'color');const ck=(k,label)=>'<label class="editor-check"><input type="checkbox" data-hp="productPage.'+k+'" '+(p[k]?'checked':'')+'> '+label+'</label>';return '<div class="theme-editor-group"><h4>What customers can see</h4><div class="editor-two-col">'+ck('showCategory','Show collection name')+ck('showTags','Show product tags')+ck('showStock','Show stock availability')+ck('showQuantity','Show quantity selector')+ck('showDeliveryNotes','Show delivery and payment notes')+ck('showHowToUse','Show How to use')+ck('showDetails','Show Product details')+ck('showShipping','Show Shipping & payment')+'</div>'+ '<div class="editor-field"><label>Product tags position</label><select data-hp="productPage.tagsPosition"><option value="under-description" '+(p.tagsPosition==='under-description'?'selected':'')+'>Under description</option><option value="under-title" '+(p.tagsPosition==='under-title'?'selected':'')+'>Under product title</option><option value="below-price" '+(p.tagsPosition==='below-price'?'selected':'')+'>Below price</option><option value="inside-details" '+(p.tagsPosition==='inside-details'?'selected':'')+'>Inside product details</option></select></div></div><div class="theme-editor-group"><h4>Product page wording</h4><div class="editor-two-col">'+f('addCartText','Add to cart button')+f('buyNowText','Buy it now button')+f('howToUseTitle','How to use heading')+f('detailsTitle','Product details heading')+f('shippingTitle','Shipping heading')+f('currencyPrefix','Price prefix (e.g. EGP )')+f('currencySuffix','Price suffix')+'</div></div><div class="theme-editor-group"><h4>Product page colours</h4><div class="editor-two-col">'+col('headingColor','Product title colour')+col('textColor','Description colour')+col('priceColor','Price colour')+col('buttonColor','Button background')+col('buttonTextColor','Button text')+col('buttonBorderColor','Button border')+col('quantityBackground','Quantity box background')+col('quantityBorderColor','Quantity box border')+'</div></div><div class="theme-editor-group"><h4>Button and quantity sizing</h4><div class="editor-two-col">'+f('priceFontSize','Price text size (px)','number')+f('buttonFontSize','Button text size (px)','number')+f('buttonHeight','Button height (px)','number')+f('buttonRadius','Button corner radius (px)','number')+f('quantityWidth','Quantity box width (px)','number')+f('quantityHeight','Quantity box height (px)','number')+f('quantityFontSize','Quantity number size (px)','number')+'</div><div class="editor-field"><label>Button arrangement</label><select data-hp="productPage.buttonLayout"><option value="vertical" '+(p.buttonLayout==='vertical'?'selected':'')+'>Stack buttons vertically</option><option value="horizontal" '+(p.buttonLayout==='horizontal'?'selected':'')+'>Side by side</option></select></div></div>';}
    if(key==='collectionFrame'){const f=(k,label,type='text')=>field('collectionFrame.'+k,label,x[k],type);return '<p class="editor-hint">These settings control the frame around each collection product section shown on the homepage. They do not change the collection pages or your products.</p><div class="editor-subgroup"><b>Collection frame appearance</b><div class="editor-two-col">'+f('background','Frame background','color')+f('borderColor','Border colour','color')+f('borderWidth','Border thickness (px)','number')+f('radius','Corner roundness (px)','number')+f('padding','Desktop inner spacing (px)','number')+f('mobilePadding','Mobile inner spacing (px)','number')+'</div><label class="editor-check"><input type="checkbox" data-hp="collectionFrame.shadow" '+(x.shadow===false?'':'checked')+'> Show a soft shadow</label></div><p class="editor-hint">Use the visibility switch above to turn the frame off without hiding the collections themselves.</p>';}
    if(key==='theme')return '<div class="theme-editor-group"><h4>Store-wide colours</h4><p class="editor-hint">These colours are used across the storefront theme.</p><div class="editor-two-col">'+field('theme.green','Primary brand colour',h.theme.green,'color')+field('theme.cream','Background colour',h.theme.cream,'color')+field('theme.ink','Main text colour',h.theme.ink,'color')+field('theme.accent','Soft accent colour',h.theme.accent,'color')+'</div></div>';
    if(key==='announcement'){const messages=Array.isArray(x.messages)?x.messages:[x.text||''];return '<div class="editor-field"><label>Announcement messages</label><p class="editor-hint">Each message has its own field. Add as many as you need; customers will see them separated in the announcement bar.</p><div id="announcementMessageList">'+messages.map((m,i)=>'<div class="announcement-message-row"><input type="text" data-ann-message="'+i+'" value="'+esc(m)+'" placeholder="Enter announcement '+(i+1)+'"><button type="button" class="admin-danger" data-ann-remove="'+i+'" '+(messages.length===1?'disabled':'')+'>Remove</button></div>').join('')+'</div><button type="button" class="admin-view-store" id="addAnnouncementMessage">＋ Add another message</button></div>'+'<div class="editor-two-col">'+
'<div class="editor-field"><label>Animation style</label><select data-hp="announcement.mode"><option value="static" '+((x.mode||'static')==='static'?'selected':'')+'>Static message</option><option value="scroll" '+(x.mode==='scroll'?'selected':'')+'>Scrolling ticker</option><option value="marquee" '+(x.mode==='marquee'?'selected':'')+'>Continuous moving line (Marquee)</option></select></div>'+
'<div class="editor-field"><label>Animation speed</label><select data-hp="announcement.speed"><option value="slow" '+((x.speed||'normal')==='slow'?'selected':'')+'>Slow</option><option value="normal" '+((x.speed||'normal')==='normal'?'selected':'')+'>Normal</option><option value="fast" '+(x.speed==='fast'?'selected':'')+'>Fast</option></select></div></div>'+field('announcement.link','Optional link destination',x.link);}
    if(key==='header')return field('header.logo','Logo text (used if no logo image)',x.logo)+photo('header.logoImage','Store logo',x.logoImage)+
      '<div class="editor-two-col"><div class="editor-field"><label>Logo position</label><select data-hp="header.logoPosition"><option value="left" '+((x.logoPosition||'center')==='left'?'selected':'')+'>Left</option><option value="center" '+((x.logoPosition||'center')==='center'?'selected':'')+'>Centre</option><option value="right" '+((x.logoPosition||'center')==='right'?'selected':'')+'>Right</option></select></div><div class="editor-field"><label>Navigation position</label><select data-hp="header.navPosition"><option value="left" '+((x.navPosition||'left')==='left'?'selected':'')+'>Left</option><option value="center" '+((x.navPosition||'left')==='center'?'selected':'')+'>Centre</option><option value="right" '+((x.navPosition||'left')==='right'?'selected':'')+'>Right</option></select></div></div>'+
      '<div class="editor-subgroup"><b>Navigation links</b><p class="editor-hint">Add your own links, reorder them, or remove links you do not need.</p>'+
      (x.links||[]).map((v,i)=>'<div class="nav-link-editor" data-nav-row="'+i+'"><span class="nav-link-order" aria-label="Link order">'+(i+1)+'</span><div class="editor-two-col">'+field('header.links.'+i+'.label','Link label',v.label)+field('header.links.'+i+'.url','Destination (URL or page.html?slug=...)',v.url)+'</div><div class="nav-link-actions"><button type="button" class="admin-view-store" data-nav-up="'+i+'" '+(!i?'disabled':'')+'>↑</button><button type="button" class="admin-view-store" data-nav-down="'+i+'" '+(i===(x.links||[]).length-1?'disabled':'')+'>↓</button><button type="button" class="admin-danger" data-nav-remove="'+i+'">Remove</button></div></div>').join('')+
      '<button type="button" class="admin-view-store" id="addHeaderLink">＋ Add navigation link</button></div>';
    if(key==='hero')return '<div class="editor-subgroup"><b>Small text above the headline</b><p class="editor-hint">This is the “Natural Skincare · Made in Egypt” line. You can change its wording or hide it.</p><label class="editor-check"><input type="checkbox" data-hp="hero.showKicker" '+(x.showKicker===false?'':'checked')+'> Show this text</label>'+field('hero.kickerText','Text above headline',x.kickerText??'Natural Skincare · Made in Egypt')+'</div>'+field('hero.title','Headline',x.title)+area('hero.text','Supporting text',x.text)+photo('hero.image','Desktop / laptop banner',x.image)+photo('hero.mobileImage','Mobile / phone banner',x.mobileImage)+'<p class="editor-hint">Upload a wide image for laptops and a vertical image for phones. Each screen will show its matching image.</p><div class="editor-subgroup"><b>Text placement on the banner</b><div class="editor-two-col"><div class="editor-field"><label>Horizontal position</label><select data-hp="hero.textHorizontal"><option value="left" '+((x.textHorizontal||'left')==='left'?'selected':'')+'>Left</option><option value="center" '+(x.textHorizontal==='center'?'selected':'')+'>Center</option><option value="right" '+(x.textHorizontal==='right'?'selected':'')+'>Right</option></select></div><div class="editor-field"><label>Vertical position</label><select data-hp="hero.textVertical"><option value="top" '+(x.textVertical==='top'?'selected':'')+'>Top</option><option value="middle" '+((x.textVertical||'middle')==='middle'?'selected':'')+'>Middle</option><option value="bottom" '+(x.textVertical==='bottom'?'selected':'')+'>Bottom</option></select></div></div><p class="editor-hint">These settings move the hero text block, including the small text, headline, description and button.</p></div><div class="editor-subgroup"><b>Hero button</b><p class="editor-hint">You can hide the button or choose where it sits under the text.</p><label class="editor-check"><input type="checkbox" data-hp="hero.showButton" '+(x.showButton===false?'':'checked')+'> Show button</label>'+field('hero.button','Button label',x.button)+field('hero.url','Button destination',x.url)+'<div class="editor-field"><label>Button alignment</label><select data-hp="hero.buttonPosition"><option value="left" '+((x.buttonPosition||'left')==='left'?'selected':'')+'>Left</option><option value="center" '+(x.buttonPosition==='center'?'selected':'')+'>Centre</option><option value="right" '+(x.buttonPosition==='right'?'selected':'')+'>Right</option></select></div></div>';
    if(key==='customBanners'){const items=x.items||(x.items=[]);const bannerFields=items.map((b,i)=>'<div class="editor-subgroup custom-banner-editor"><div class="editor-panel-title"><b>Banner '+(i+1)+'</b><div class="nav-link-actions"><button type="button" class="admin-view-store" data-banner-up="'+i+'" '+(!i?'disabled':'')+'>↑</button><button type="button" class="admin-view-store" data-banner-down="'+i+'" '+(i===items.length-1?'disabled':'')+'>↓</button><button type="button" class="admin-danger" data-banner-remove="'+i+'">Remove</button></div></div><label class="editor-check"><input type="checkbox" data-hp="customBanners.items.'+i+'.show" '+(b.show===false?'':'checked')+'> Show this banner</label>'+field('customBanners.items.'+i+'.title','Headline (optional)',b.title)+area('customBanners.items.'+i+'.text','Supporting text (optional)',b.text)+photo('customBanners.items.'+i+'.desktopImage','Desktop / laptop banner',b.desktopImage||b.image)+photo('customBanners.items.'+i+'.mobileImage','Mobile / phone banner',b.mobileImage)+'<p class="editor-hint">This banner stretches from the left edge to the right edge, like the hero banner. Upload separate desktop and mobile images. Recommended sizes: desktop 1850 × 708 px; mobile 1350 × 1080 px.</p><div class="editor-field"><label>Show banner at</label><select data-hp="customBanners.items.'+i+'.position"><option value="top" '+((b.position||'middle')==='top'?'selected':'')+'>Top of homepage (below header)</option><option value="middle" '+(b.position==='middle'?'selected':'')+'>Middle (after best sellers)</option><option value="bottom" '+(b.position==='bottom'?'selected':'')+'>Bottom (above footer)</option>'+D.catalogs.map(c=>'<option value="before-collection:'+esc(c.id)+'" '+(b.position==='before-collection:'+c.id?'selected':'')+'>Before collection: '+esc(c.name)+'</option><option value="after-collection:'+esc(c.id)+'" '+(b.position==='after-collection:'+c.id?'selected':'')+'>After collection: '+esc(c.name)+'</option>').join('')+'</select><small class="editor-hint">Choose exactly where this banner appears on the homepage.</small></div></div>').join('');return '<p class="editor-hint">Add full-width image banners like the hero. Each banner can have separate laptop and phone images, optional text, and its own position on the homepage. No buttons are added to these banners.</p>'+bannerFields+'<button type="button" class="admin-view-store" id="addCustomBanner">＋ Add banner</button>';}    if(key==='categories'){if(x.limit===undefined)x.limit=4;return field('categories.title','Section heading',x.title)+field('categories.limit','Number of collections to show',x.limit,'number')+'<label class="editor-check"><input type="checkbox" data-hp="categories.showViewAll" '+(x.showViewAll===false?'':'checked')+'> Show View All button</label>'+field('categories.viewAllText','View All button text',x.viewAllText||'View all collections')+field('categories.viewAllUrl','View All destination',x.viewAllUrl||'collections.html')+'<p class="editor-hint">Collections are pulled automatically from Admin → Collections. The View All button opens a page showing every collection.</p><p class="editor-hint">Current collections: '+D.catalogs.length+'</p>';}    if(key==='products'){
      if(!Array.isArray(x.productIds))x.productIds=[];
      if(!Array.isArray(h.productSections))h.productSections=[];
      const bestSellerIds=Array.isArray(x.productIds)&&x.productIds.length?x.productIds.slice():D.products.filter(p=>p.visible).slice().sort((a,b)=>(b.featured?1:0)-(a.featured?1:0)).slice(0,Math.max(1,Math.min(100,Number(x.limit)||5))).map(p=>p.id);
      if(!Array.isArray(x.productIds)||!x.productIds.length)h.products.productIds=bestSellerIds.slice();
      const choices=(ids,attr,index)=>D.products.filter(p=>p.visible).map(p=>'<label class="product-section-choice"><input type="checkbox" '+attr+'="'+index+'" data-product-id="'+esc(p.id)+'" '+(ids.includes(p.id)?'checked':'')+'><span>'+esc(p.name)+'</span></label>').join('');
      const custom=h.productSections.map((v,i)=>'<div class="editor-subgroup product-section-editor"><div class="editor-panel-title"><b>Section '+(i+1)+'</b><div class="nav-link-actions"><button type="button" class="admin-view-store" data-product-section-up="'+i+'" '+(!i?'disabled':'')+'>↑</button><button type="button" class="admin-view-store" data-product-section-down="'+i+'" '+(i===h.productSections.length-1?'disabled':'')+'>↓</button><button type="button" class="admin-danger" data-product-section-remove="'+i+'">Remove</button></div></div><label class="editor-check"><input type="checkbox" data-hp="productSections.'+i+'.show" '+(v.show===false?'':'checked')+'> Show this section</label>'+field('productSections.'+i+'.title','Section heading',v.title)+field('productSections.'+i+'.limit','Number of products',v.limit||5,'number')+'<div class="editor-field"><label>Place this section</label><select data-hp="productSections.'+i+'.position">'+[['before-hero','Before hero banner (very top)'],['after-hero','After hero banner'],['before-collections','Before collection list'],['after-collections','After collection list'],['before-best-sellers','Before Best Sellers'],['after-best-sellers','After Best Sellers'],['before-image-banner','Before promotional image banner'],['after-image-banner','After promotional image banner'],['before-benefits','Before benefits'],['before-reviews','Before reviews'],['before-instagram','Before Instagram gallery'],['before-newsletter','Before newsletter'],['above-footer','At the bottom (above footer)']].map(([value,label])=>'<option value="'+value+'" '+((v.position||'after-best-sellers')===value?'selected':'')+'>'+label+'</option>').join('')+'</select><small class="editor-hint">Choose the exact homepage area where this product section should appear.</small></div>'+'<label class="editor-check"><input type="checkbox" data-hp="productSections.'+i+'.showViewAll" '+(v.showViewAll===false?'':'checked')+'> Show View All button</label>'+field('productSections.'+i+'.viewAllText','View All button text',v.viewAllText||'View all')+field('productSections.'+i+'.viewAllUrl','View All destination',v.viewAllUrl||'#shop')+'<div class="editor-field"><label>Select products</label><div class="product-section-choices">'+choices(v.productIds||[],'data-custom-section-product',i)+'</div></div></div>').join('');
      return field('products.title','Section heading',x.title)+field('products.limit','Number of products to show',x.limit,'number')+'<div class="editor-field"><label>Choose Best Seller products</label><details class="best-seller-product-picker"><summary>Show all products <span class="best-seller-selected-count">'+bestSellerIds.length+' selected</span></summary><div class="product-section-choices best-seller-product-list">'+choices(bestSellerIds,'data-best-seller-product',1)+'</div></details><p class="editor-hint">Click to open the product list, then select the names you want to feature.</p></div><div class="editor-subgroup"><h4>Additional homepage product sections</h4><p class="editor-hint">Create as many sections as you need. Each section has its own title, products, product count and optional View All button.</p>'+custom+'<button type="button" class="admin-view-store" id="addProductSection">＋ Add product section</button></div>';
    }
    if(key==='promo')return field('promo.title','Headline',x.title)+area('promo.text','Supporting text',x.text)+photo('promo.image','Computer / desktop banner',x.image)+photo('promo.mobileImage','Mobile / phone banner',x.mobileImage)+'<p class="editor-hint">Upload a separate desktop image (1850 × 708 px) and mobile image (1350 × 1080 px). Customers will automatically see the correct version for their screen. If the mobile image is empty, the desktop image will be used as a fallback.</p><div class="editor-subgroup"><b>Banner button</b><label class="editor-check"><input type="checkbox" data-hp="promo.showButton" '+(x.showButton===false?'':'checked')+'> Show button</label>'+field('promo.button','Button label',x.button)+field('promo.url','Button destination',x.url)+'<div class="editor-field"><label>Button alignment</label><select data-hp="promo.buttonPosition"><option value="left" '+((x.buttonPosition||'left')==='left'?'selected':'')+'>Left</option><option value="center" '+(x.buttonPosition==='center'?'selected':'')+'>Centre</option><option value="right" '+(x.buttonPosition==='right'?'selected':'')+'>Right</option></select></div></div>';
    if(key==='benefits')return area('benefits.items','One benefit per line',(x.items||[]).join('\n'));
    if(key==='reviews')return field('reviews.title','Section heading',x.title)+field('reviews.items.0.name','Customer name',x.items?.[0]?.name)+area('reviews.items.0.text','Review text',x.items?.[0]?.text);
    if(key==='social'){if(x.postsToShow===undefined)x.postsToShow=3;return field('social.title','Section heading',x.title)+field('social.handle','Instagram handle',x.handle)+field('social.postsToShow','Number of Instagram posts to show (1–25)',x.postsToShow,'number')+'<p class="editor-hint">Choose how many of your latest Instagram posts appear on the homepage. The gallery loads directly from your connected account; no fallback photos need to be uploaded here.</p>';}
    if(key==='newsletter')return field('newsletter.title','Headline',x.title)+area('newsletter.text','Supporting text',x.text)+field('newsletter.button','Button label',x.button);
    if(key==='footer')return area('footer.about','About Dew',x.about)+field('footer.copyright','Copyright text',x.copyright)+(x.links||[]).map((v,i)=>field('footer.links.'+i+'.label','Footer link '+(i+1)+' label',v.label)+field('footer.links.'+i+'.url','Footer link '+(i+1)+' destination',v.url)).join('');
    return '';
  };
  const preview=()=>{
    const image=(src,cls='')=>src?'<img class="'+cls+'" src="'+esc(src)+'" alt="">':'<div class="'+cls+' homepage-preview-placeholder">DEW</div>';
    const P=D.products.filter(p=>p.visible),pp=D.settings.productPage||{},isProduct=selected==='productPage';
    const ann=(Array.isArray(h.announcement.messages)?h.announcement.messages:[h.announcement.text||'']).filter(Boolean).join(' · ');
    const section=(key,html)=>'<section class="hp-preview-section '+(selected===key?'is-selected':'')+'" data-preview-section="'+key+'">'+html+'</section>';
    const bannerPreview=position=>{const list=h.customBanners?.show===false?[]:(h.customBanners?.items||[]).filter(b=>b.show!==false&&(b.position||'middle')===position);return list.length?section('customBanners',list.map(b=>'<div class="hp-preview-custom-banner">'+image(b.desktopImage||b.image||b.mobileImage)+'<div><b>'+esc(b.title||'Full-width banner')+'</b><p>'+esc(b.text||'Desktop and mobile images supported · No button')+'</p></div></div>').join('')):'';};
    let content='';
    if(isProduct){
      const sample=P[0]||{name:'Your product name',price:220,description:'Your product description appears here.',images:[],tags:'Natural, Made in Egypt',options:[],variants:[],stock:12};
      const sampleImage=sample.images?.[0]?image(sample.images[0]):'<div class="hp-preview-product-placeholder">DEW<br><small>PRODUCT PHOTO</small></div>';
      const sampleOptions=(sample.options||[]).map(o=>'<label class="hp-preview-option"><b>'+esc(o.name)+'</b><span>' +esc((o.values||[])[0]||'Choose option')+'　⌄</span></label>').join('');
      const samplePrice=Number(sample.salePrice)>0&&Number(sample.salePrice)<Number(sample.price)?Number(sample.salePrice):Number(sample.price||220);
      content='<main class="hp-preview-store-product" data-preview-section="productPage"><div class="hp-preview-breadcrumb">Home　/　Shop　/　'+esc(sample.name)+'</div><div class="hp-preview-store-grid"><div class="hp-preview-store-gallery"><div class="hp-preview-store-main-image">'+sampleImage+'</div><div class="hp-preview-thumbs"><span>'+sampleImage+'</span><span>'+sampleImage+'</span><span>'+sampleImage+'</span></div></div><div class="hp-preview-store-info"><small class="hp-preview-store-kicker" '+(pp.showCategory===false?'hidden':'')+'>FACE CARE　·　DEW SKINCARE</small><h2>'+esc(sample.name)+'</h2><div class="hp-preview-store-tags" '+(pp.showTags===false?'hidden':'')+'>'+esc(sample.tags||'Natural · Made in Egypt')+'</div><div class="hp-preview-store-price"><strong style="color:'+esc(pp.priceColor||'#1d2e25')+';font-size:'+(pp.priceFontSize||21)+'px">'+esc(pp.currencyPrefix||'EGP ')+samplePrice.toLocaleString('en-US')+esc(pp.currencySuffix||'')+'</strong>'+(samplePrice<Number(sample.price||0)?'<del>'+esc(pp.currencyPrefix||'EGP ')+Number(sample.price).toLocaleString('en-US')+'</del>':'')+'</div><p class="hp-preview-store-description">'+esc(sample.description||'Discover your new everyday skincare essential.')+'</p><div class="hp-preview-store-options">'+(sampleOptions||'<label class="hp-preview-option"><b>Size</b><span>Choose an option　⌄</span></label>')+'</div><div class="hp-preview-store-stock" '+(pp.showStock===false?'hidden':'')+'>●　In stock</div><div class="hp-preview-store-qty" '+(pp.showQuantity===false?'hidden':'')+'><small>Quantity</small><div><b>−</b><strong>1</strong><b>＋</b></div></div><div class="hp-preview-store-actions"><button style="background:'+esc(pp.buttonColor||'#1c524e')+';color:'+esc(pp.buttonTextColor||'#fff')+';border-color:'+esc(pp.buttonBorderColor||'#1c524e')+';border-radius:'+(pp.buttonRadius||3)+'px;min-height:'+(pp.buttonHeight||50)+'px">'+esc(pp.addCartText||'Add to cart')+'</button><button class="hp-preview-store-buy" style="border-radius:'+(pp.buttonRadius||3)+'px;min-height:'+(pp.buttonHeight||50)+'px">'+esc(pp.buyNowText||'Buy it now')+'</button></div><p class="hp-preview-store-delivery" '+(pp.showDeliveryNotes===false?'hidden':'')+'>✓ Secure checkout　 ·　✓ Delivery across Egypt</p><div class="hp-preview-product-accordions">'+(pp.showHowToUse!==false?'<details open><summary>'+esc(pp.howToUseTitle||'How to use')+'</summary><p>Product instructions appear here.</p></details>':'')+(pp.showDetails!==false?'<details><summary>'+esc(pp.detailsTitle||'Product details')+'</summary></details>':'')+(pp.showShipping!==false?'<details><summary>'+esc(pp.shippingTitle||'Shipping & payment')+'</summary></details>':'')+'</div></div></div></main>';
    }
    else if(selected==='collectionFrame'){const f=h.collectionFrame||{};const sample=D.catalogs.find(c=>c.homepageSection?.show===true)||D.catalogs[0];const products=(sample?.productIds||[]).map(id=>P.find(p=>p.id===id)).filter(Boolean).slice(0,3);const frameStyle='background:'+esc(f.background||'#fffefa')+';border: '+Math.max(0,Math.min(8,Number(f.borderWidth??1)))+'px solid '+esc(f.borderColor||'#dce8e2')+';border-radius:'+Math.max(0,Math.min(48,Number(f.radius??18)))+'px;padding:'+Math.max(0,Math.min(80,Number(f.padding??30)))+'px;box-shadow:'+(f.shadow===false?'none':'0 8px 28px rgba(18,58,41,.08)');content='<div class="hp-preview-collection-frame" style="'+frameStyle+'"><small>THE DEW EDIT</small><h3>'+esc(sample?.name||'Your homepage collection')+'</h3><div class="hp-preview-products">'+(products.length?products.map(p=>'<div>'+image(p.images?.[0])+'<b>'+esc(p.name)+'</b></div>').join(''):'<div><b>Product cards preview</b></div><div><b>Product cards preview</b></div><div><b>Product cards preview</b></div>')+'</div><span>View all collection ↗</span></div>';}
    else if(selected==='theme'){content='<div class="hp-preview-theme"><h2>Store-wide theme colours</h2><div class="hp-preview-swatches">'+[['Primary',h.theme.green],['Background',h.theme.cream],['Text',h.theme.ink],['Accent',h.theme.accent]].map(([n,v])=>'<div><i style="background:'+esc(v)+'"></i><b>'+n+'</b><small>'+esc(v)+'</small></div>').join('')+'</div><div class="hp-preview-hero" style="background:'+esc(h.theme.cream)+';color:'+esc(h.theme.ink)+'"><div><small>NATURAL SKINCARE · MADE IN EGYPT</small><h2>'+esc(h.hero.title)+'</h2><p>'+esc(h.hero.text)+'</p>'+(h.hero.showButton!==false?'<span style="background:'+esc(h.theme.green)+'">'+esc(h.hero.button)+'</span>':'')+'</div>'+image(h.hero.image)+'</div></div>';}
    else{
      const frame=h.collectionFrame||{};
      const productCards=(ids,limit)=>{const chosen=Array.isArray(ids)&&ids.length?ids.map(id=>P.find(p=>p.id===id)).filter(Boolean):[];return chosen.slice(0,Math.max(1,Math.min(24,Number(limit)||5))).map(p=>'<div>'+image(p.images?.[0])+'<b>'+esc(p.name)+'</b><small>EGP '+Number(p.salePrice>0&&p.salePrice<p.price?p.salePrice:p.price||0).toLocaleString('en-US')+'</small></div>').join('');};
      const collectionBlock=c=>{const cfg=c.homepageSection||{};const cards=productCards(c.productIds,cfg.limit);const framed=frame.show!==false;const style='background:'+esc(frame.background||'#fffefa')+';border:'+Math.max(0,Math.min(8,Number(frame.borderWidth??1)))+'px solid '+esc(frame.borderColor||'#dce8e2')+';border-radius:'+Math.max(0,Math.min(48,Number(frame.radius??18)))+'px;padding:'+Math.max(8,Math.min(50,Number(frame.padding??30)))+'px;box-shadow:'+(frame.shadow===false?'none':'0 8px 28px rgba(18,58,41,.08)');return section('collectionFrame','<div class="hp-preview-collection-frame '+(!framed?'is-unframed':'')+'" style="'+(framed?style:'')+'"><small>THE DEW EDIT</small><h3>'+esc(c.name)+'</h3><div class="hp-preview-products">'+(cards||'<div><b>Select products for this collection</b></div>')+'</div>'+(cfg.showViewAll!==false?'<span>'+esc(cfg.viewAllText||('View all '+c.name))+' ↗</span>':'')+'</div>');};
      const productSectionPreview=(v)=>section('products','<small>THE DEW EDIT</small><h3>'+esc(v.title||'Product section')+'</h3><div class="hp-preview-products">'+productCards(v.productIds,v.limit)+'</div>'+(v.showViewAll!==false?'<span>'+esc(v.viewAllText||'View all')+' ↗</span>':''));
      const productSectionsAt=position=>(h.productSections||[]).filter(v=>v.show!==false&&(v.position||'after-best-sellers')===position).map(productSectionPreview).join('');
      const collectionCards=D.catalogs.filter(c=>c.homepageSection?.show===true).map(c=>bannerPreview('before-collection:'+c.id)+collectionBlock(c)+bannerPreview('after-collection:'+c.id)).join('');
      content=productSectionsAt('before-hero')+bannerPreview('top')+
      (h.hero.show?section('hero','<div class="hp-preview-hero" style="background:'+esc(h.theme.cream)+';color:'+esc(h.theme.ink)+'"><div><small>'+esc(h.hero.kickerText||'NATURAL SKINCARE · MADE IN EGYPT')+'</small><h2>'+esc(h.hero.title)+'</h2><p>'+esc(h.hero.text)+'</p>'+(h.hero.showButton!==false?'<span style="background:'+esc(h.theme.green)+'">'+esc(h.hero.button)+'</span>':'')+'</div>'+image(h.hero.image)+'</div>'):'')+
      productSectionsAt('after-hero')+productSectionsAt('before-collections')+
      collectionCards+productSectionsAt('after-collections')+productSectionsAt('before-best-sellers')+
      (h.products.show?section('products','<small>THE DEW EDIT</small><h3>'+esc(h.products.title)+'</h3><div class="hp-preview-products">'+(h.products.productIds?.length?productCards(h.products.productIds,h.products.limit):P.slice().sort((a,b)=>(b.featured?1:0)-(a.featured?1:0)).slice(0,Math.max(1,Number(h.products.limit)||5)).map(p=>'<div>'+image(p.images?.[0])+'<b>'+esc(p.name)+'</b><small>EGP '+Number(p.salePrice>0&&p.salePrice<p.price?p.salePrice:p.price||0).toLocaleString('en-US')+'</small></div>').join(''))+'</div>'):'')+
      productSectionsAt('after-best-sellers')+bannerPreview('middle')+productSectionsAt('before-image-banner')+
      (h.promo.show?section('promo','<div class="hp-preview-promo">'+image(h.promo.image)+'<div><h3>'+esc(h.promo.title)+'</h3><p>'+esc(h.promo.text)+'</p>'+(h.promo.showButton!==false?'<span>'+esc(h.promo.button)+'</span>':'')+'</div></div>'):'')+
      productSectionsAt('after-image-banner')+productSectionsAt('before-benefits')+
      (h.benefits.show?section('benefits','<h3>Why choose Dew</h3><div class="hp-preview-cats">'+(h.benefits.items||[]).map(v=>'<b>'+esc(v)+'</b>').join('')+'</div>'):'')+
      productSectionsAt('before-reviews')+
      (h.reviews.show?section('reviews','<h3>'+esc(h.reviews.title)+'</h3><blockquote>“'+esc(h.reviews.items?.[0]?.text||'Customer reviews appear here.')+'”</blockquote>'):'')+
      productSectionsAt('before-instagram')+
      (h.social.show?section('social','<h3>'+esc(h.social.title)+'</h3><div class="hp-preview-note">Latest Instagram posts load live on the storefront</div>'):'')+
      productSectionsAt('before-newsletter')+
      (h.newsletter.show?section('newsletter','<h3>'+esc(h.newsletter.title)+'</h3><p>'+esc(h.newsletter.text)+'</p><span>'+esc(h.newsletter.button)+'</span>'):'')+
      productSectionsAt('above-footer')+bannerPreview('bottom');
    }
    $('#homepageLivePreview').innerHTML='<div class="hp-preview-ann '+(selected==='announcement'?'is-selected':'')+'" data-preview-section="announcement">'+(h.announcement.show?esc(ann):'Announcement bar hidden')+'</div><div class="hp-preview-header '+(selected==='header'?'is-selected':'')+'" data-preview-section="header"><b>'+(h.header.logoImage?image(h.header.logoImage,'hp-preview-logo'):esc(h.header.logo))+'</b><span>'+(h.header.links||[]).map(v=>esc(v.label)).join('　')+'　♧</span></div>'+content+'<div class="hp-preview-footer '+(selected==='footer'?'is-selected':'')+'" data-preview-section="footer">Dew Skincare · Made in Egypt</div>';
    $('#homepageLivePreview').querySelectorAll('[data-preview-section]').forEach(el=>el.onclick=()=>{if(!sections.some(v=>v[0]===el.dataset.previewSection))return;selected=el.dataset.previewSection;drawEditor();preview();});updateSaveBar();
  };
  const drawEditor=()=>{
    const sec=sections.find(v=>v[0]===selected)||sections[2];const isTemplate=selected==='productPage'||selected==='theme';
    $('#homepageSectionNav').innerHTML=sections.map(([k,n,d])=>`<button class="hp-section-nav ${selected===k?'active':''}" data-section="${k}"><b>${n}</b><small>${d}</small><span>${h[k]?.show===false?'Hidden':'Visible'}</span></button>`).join('');
    $('#homepageEditorPanel').innerHTML=`<div class="homepage-editor-title"><div><span class="admin-eyebrow">THEME CUSTOMIZER / ${isTemplate?'TEMPLATE SETTINGS':'HOMEPAGE SECTION'}</span><h3>${sec[1]}</h3><p>${sec[2]}</p></div>${isTemplate?'':'<label class="editor-check"><input type="checkbox" id="sectionVisible" '+(h[selected]?.show===false?'':'checked')+'> Show section</label>'}</div><div class="homepage-editor-fields">${editorFor(selected)}</div>`;
    document.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>{selected=b.dataset.section;drawEditor();});
    $('#sectionVisible')?.addEventListener('change',e=>{h[selected].show=e.target.checked;drawEditor();preview();});
    document.querySelectorAll('[data-ann-message]').forEach(el=>el.oninput=()=>{const i=Number(el.dataset.annMessage);h.announcement.messages=h.announcement.messages||[];h.announcement.messages[i]=el.value;h.announcement.text=h.announcement.messages[0]||'';preview();});
    $('#addAnnouncementMessage')?.addEventListener('click',()=>{h.announcement.messages=h.announcement.messages||[h.announcement.text||''];h.announcement.messages.push('');selected='announcement';drawEditor();preview();const inputs=document.querySelectorAll('[data-ann-message]');inputs[inputs.length-1]?.focus();});
    document.querySelectorAll('[data-ann-remove]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.annRemove);h.announcement.messages.splice(i,1);if(!h.announcement.messages.length)h.announcement.messages.push('');h.announcement.text=h.announcement.messages[0]||'';drawEditor();preview();});
    document.querySelectorAll('[data-hp]').forEach(el=>{const update=()=>{let v=el.type==='checkbox'?el.checked:el.value;if(el.type==='number')v=Math.min(1000,Math.max(0,Number(v)||0));if(selected==='benefits'&&el.dataset.hp==='benefits.items')v=v.split('\n').map(x=>x.trim()).filter(Boolean);if(selected==='announcement'&&el.dataset.hp==='announcement.messages')v=v.split('\n').map(x=>x.trim()).filter(Boolean);pathSet(selected==='productPage'?D.settings:h,el.dataset.hp,v);preview();};el.oninput=update;el.onchange=update;});
    updateSaveBar();
    $('#addHeaderLink')?.addEventListener('click',()=>{h.header.links=h.header.links||[];h.header.links.push({label:'New link',url:'./#shop'});drawEditor();preview();});
    document.querySelectorAll('[data-best-seller-product]').forEach(el=>el.onchange=()=>{const id=el.dataset.productId;h.products.productIds=Array.isArray(h.products.productIds)?h.products.productIds:[];if(el.checked){if(!h.products.productIds.includes(id))h.products.productIds.push(id);}else h.products.productIds=h.products.productIds.filter(v=>v!==id);const count=document.querySelector('.best-seller-selected-count');if(count)count.textContent=h.products.productIds.length+' selected';preview();});
    document.querySelectorAll('[data-custom-section-product]').forEach(el=>el.onchange=()=>{const i=Number(el.dataset.customSectionProduct),id=el.dataset.productId,v=h.productSections[i];v.productIds=Array.isArray(v.productIds)?v.productIds:[];if(el.checked){if(!v.productIds.includes(id))v.productIds.push(id);}else v.productIds=v.productIds.filter(x=>x!==id);preview();});
    $('#addProductSection')?.addEventListener('click',()=>{h.productSections=h.productSections||[];h.productSections.push({id:uid(),show:true,title:'New product section',productIds:[],limit:5,position:'after-best-sellers',showViewAll:true,viewAllText:'View all',viewAllUrl:'#shop'});drawEditor();preview();});
    document.querySelectorAll('[data-product-section-remove]').forEach(b=>b.onclick=()=>{h.productSections.splice(+b.dataset.productSectionRemove,1);drawEditor();preview();});
    document.querySelectorAll('[data-product-section-up]').forEach(b=>b.onclick=()=>{const i=+b.dataset.productSectionUp;if(i>0)[h.productSections[i-1],h.productSections[i]]=[h.productSections[i],h.productSections[i-1]];drawEditor();preview();});
    document.querySelectorAll('[data-product-section-down]').forEach(b=>b.onclick=()=>{const i=+b.dataset.productSectionDown;if(i<h.productSections.length-1)[h.productSections[i+1],h.productSections[i]]=[h.productSections[i],h.productSections[i+1]];drawEditor();preview();});
    document.querySelectorAll('[data-nav-remove]').forEach(b=>b.onclick=()=>{h.header.links.splice(+b.dataset.navRemove,1);drawEditor();preview();});
    document.querySelectorAll('[data-nav-up]').forEach(b=>b.onclick=()=>{const i=+b.dataset.navUp;if(i>0)[h.header.links[i-1],h.header.links[i]]=[h.header.links[i],h.header.links[i-1]];drawEditor();preview();});
    document.querySelectorAll('[data-nav-down]').forEach(b=>b.onclick=()=>{const i=+b.dataset.navDown;if(i<h.header.links.length-1)[h.header.links[i+1],h.header.links[i]]=[h.header.links[i],h.header.links[i+1]];drawEditor();preview();});
    $('#addCustomBanner')?.addEventListener('click',()=>{h.customBanners.items=h.customBanners.items||[];h.customBanners.items.push({id:uid(),show:true,title:'',text:'',desktopImage:'',mobileImage:'',position:'middle'});drawEditor();preview();});
    document.querySelectorAll('[data-banner-remove]').forEach(b=>b.onclick=()=>{h.customBanners.items.splice(+b.dataset.bannerRemove,1);drawEditor();preview();});
    document.querySelectorAll('[data-banner-up]').forEach(b=>b.onclick=()=>{const i=+b.dataset.bannerUp;if(i>0)[h.customBanners.items[i-1],h.customBanners.items[i]]=[h.customBanners.items[i],h.customBanners.items[i-1]];drawEditor();preview();});
    document.querySelectorAll('[data-banner-down]').forEach(b=>b.onclick=()=>{const i=+b.dataset.bannerDown;if(i<h.customBanners.items.length-1)[h.customBanners.items[i+1],h.customBanners.items[i]]=[h.customBanners.items[i],h.customBanners.items[i+1]];drawEditor();preview();});
  };
  $('#view').innerHTML=`<div class="hp-intro"><div><span class="admin-eyebrow">ONLINE STORE / THEME CUSTOMIZER</span><h2>Customize your entire store in one place.</h2><p>Choose any section or product template on the left. Changes appear in the preview as you edit them.</p></div><div class="hp-theme-save-area"><span id="themeSaveStatus" role="status">All changes saved</span><button type="button" class="admin-primary" id="saveAllTheme" disabled>All Changes Saved</button><a class="admin-view-store" href="./" target="_blank">Open live store ↗</a></div></div><div class="homepage-theme-editor"><aside class="homepage-section-list"><div class="homepage-section-list-head"><b>Theme structure</b><small>Homepage, product template and global styles</small></div><div id="homepageSectionNav"></div></aside><section class="homepage-editor-work"><div class="homepage-editor-card" id="homepageEditorPanel"></div><div class="homepage-preview-card"><div class="homepage-preview-top"><b>Store preview</b><span>Click a section in the preview to edit it</span></div><div class="homepage-preview-browser"><div class="homepage-browser-dots">● ● ●</div><div id="homepageLivePreview"></div></div></div></section></div>`;
  drawEditor();preview();
  $('#saveAllTheme').onclick=async()=>{updateSaveBar();if(!themeEditorDirty)return;const b=$('#saveAllTheme'),status=$('#themeSaveStatus');b.disabled=true;b.textContent='Saving…';if(status)status.textContent='Saving your theme changes…';try{await save('Save all storefront theme changes',true);savedThemeSnapshot=themeSnapshot();themeEditorDirty=false;updateSaveBar();toast('All theme changes saved and published.');}catch(err){updateSaveBar();if(status)status.textContent='Save failed — your changes are still here. Please try again.';}};
  $('#homepageEditorPanel').addEventListener('change',async e=>{const el=e.target.closest('[data-hp-upload]');if(!el)return;const file=el.files?.[0];if(!file)return;try{const path=await uploadImage(await resize(file));pathSet(h,el.dataset.hpUpload,path);drawEditor();preview();toast('Image uploaded and added to your draft. Press Save All Changes to publish it.');}catch(err){toast(err.message,true);}});
  $('#homepageEditorPanel').addEventListener('click',e=>{const b=e.target.closest('[data-media-hp]');if(!b)return;chooseMedia(path=>{pathSet(h,b.dataset.mediaHp,path);drawEditor();preview();toast('Image added to your draft. Press Save All Changes to publish it.');});});
}


/* ---------- uploaded media library ---------- */
function media() {
  const draw=()=>{
    const files=imageLibrary||[];
    $('#view').innerHTML='<div class="shopify-page-head"><div><span class="admin-eyebrow">STORE CONTENT</span><h2>Media library</h2><p>Every photo uploaded through Admin is saved here and can be reused across your store.</p></div><label class="admin-primary media-upload-trigger">＋ Upload photos<input type="file" id="mediaUpload" accept="image/*" multiple hidden></label></div>'+
      '<div class="shopify-metrics"><div><span>Saved images</span><b>'+files.length+'</b></div><div><span>Format</span><b>WebP</b></div><div><span>Storage</span><b>Website images</b></div></div>'+
      '<div class="media-library-grid">'+(files.map((f,i)=>'<article class="media-library-card"><div class="media-library-thumb"><img src="'+esc(f.url)+'" alt="'+esc(f.name)+'" loading="lazy"></div><div class="media-library-info"><b title="'+esc(f.name)+'">'+esc(f.name)+'</b><button type="button" class="text-link" data-copy-media="'+i+'">Copy image path</button><button type="button" class="text-link danger-link" data-delete-media="'+i+'">Delete photo</button></div></article>').join('')||'<div class="admin-panel empty-note">No uploaded photos yet. Upload an image and it will be saved here.</div>')+'</div>';
    $('#mediaUpload').onchange=async e=>{
      const files=[...e.target.files||[]];if(!files.length)return;
      const input=e.target;input.disabled=true;
      for(const file of files){try{await uploadImage(await resize(file));}catch(err){toast(err.message,true);break;}}
      input.disabled=false;input.value='';await refreshImageLibrary();draw();toast('Photos uploaded and saved to the website.');
    };
    document.querySelectorAll('[data-copy-media]').forEach(b=>b.onclick=()=>{const item=files[+b.dataset.copyMedia];if(item){navigator.clipboard?.writeText(item.path).then(()=>toast('Image path copied.')).catch(()=>toast(item.path));}});
    document.querySelectorAll('[data-delete-media]').forEach(b=>b.onclick=async()=>{const item=files[+b.dataset.deleteMedia];if(!item||!confirm('Delete '+item.name+' from the entire website? Its references in products, collections and homepage settings will also be removed.'))return;b.disabled=true;try{const clear=value=>{if(Array.isArray(value)){value.forEach(clear);return;}if(value&&typeof value==='object'){for(const key of Object.keys(value)){if(value[key]===item.path){value[key]='';if(key==='desktopImage')value.desktopImageRemoved=true;if(key==='mobileImage')value.mobileImageRemoved=true;}else clear(value[key]);}}};clear(D);await save('Remove media file '+item.name,true);await deleteMediaFile(item);await refreshImageLibrary();draw();toast('Photo deleted from the media library and store.');}catch(err){toast('Could not fully delete this photo: '+err.message,true);await refreshImageLibrary().catch(()=>{});draw();}});
  };
  draw();
}

/* ---------- Custom pages manager ---------- */
function pages(){
 if(!Array.isArray(D.pages))D.pages=[];
 const slugify=t=>String(t||'page').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'page';
 const draw=()=>{
  $('#view').innerHTML='<div class="page-heading"><div><span class="admin-eyebrow">ONLINE STORE / CONTENT</span><h2>Pages</h2><p>Create About Us, FAQs, Contact, Delivery & Returns, and any custom page.</p></div><button class="admin-primary" id="newPage">＋ Add page</button></div>'+
  '<div class="admin-panel table-panel"><div class="admin-table-wrap"><table><thead><tr><th>Page</th><th>URL</th><th>Status</th><th>Show in navigation</th><th></th></tr></thead><tbody>'+(D.pages.map((p,i)=>'<tr><td><b>'+esc(p.title)+'</b></td><td><code>page.html?slug='+esc(p.slug)+'</code></td><td>'+(p.published?'Published':'Draft')+'</td><td>'+(p.showInHeader?'Header':p.showInFooter?'Footer':'—')+'</td><td><button class="text-link" data-page-edit="'+i+'">Edit</button> <button class="text-link" data-page-delete="'+i+'">Delete</button></td></tr>').join('')||'<tr><td colspan="5">No pages yet. Create your first page.</td></tr>')+'</tbody></table></div></div>';
  $('#newPage').onclick=()=>editPage();
  document.querySelectorAll('[data-page-edit]').forEach(b=>b.onclick=()=>editPage(+b.dataset.pageEdit));
  document.querySelectorAll('[data-page-delete]').forEach(b=>b.onclick=()=>{const p=D.pages[+b.dataset.pageDelete];if(confirm('Delete '+p.title+'?')){D.pages.splice(+b.dataset.pageDelete,1);save('Delete page '+p.title);draw();}});
 };
 function editPage(index){
  const old=index===undefined?null:D.pages[index],p=old?{...old}:{title:'',slug:'',intro:'',content:'',image:'',seoTitle:'',seoDescription:'',published:false,showInHeader:false,showInFooter:false};
  modal('<h2>'+(old?'Edit page':'Create page')+'</h2><div class="editor-field"><label>Page title</label><input id="pageTitle" value="'+esc(p.title)+'" placeholder="About Us"></div><div class="editor-field"><label>URL handle</label><input id="pageSlug" value="'+esc(p.slug)+'" placeholder="about-us"><small>Customer URL: page.html?slug=about-us</small></div><div class="editor-field"><label>Short introduction</label><textarea id="pageIntro" rows="2">'+esc(p.intro)+'</textarea></div><div class="editor-field"><label>Page content</label><textarea id="pageContent" rows="10" placeholder="Write your page content here. Separate paragraphs with a blank line.">'+esc(p.content)+'</textarea></div><div class="editor-field"><label>Page image URL (optional)</label><input id="pageImage" value="'+esc(p.image)+'" placeholder="https://..."><label class="media-add">Upload page image<input type="file" id="pageImageFile" accept="image/*"></label><button type="button" class="text-link" id="choosePageImage">Choose from Media Library</button></div><div class="editor-two-col"><label><input id="pagePublished" type="checkbox" '+(p.published?'checked':'')+'> Publish page</label><label><input id="pageHeader" type="checkbox" '+(p.showInHeader?'checked':'')+'> Add to header navigation</label><label><input id="pageFooter" type="checkbox" '+(p.showInFooter?'checked':'')+'> Add to footer navigation</label></div><div class="editor-field"><label>SEO title</label><input id="pageSeoTitle" value="'+esc(p.seoTitle)+'"></div><div class="editor-field"><label>SEO description</label><textarea id="pageSeoDesc" rows="2">'+esc(p.seoDescription)+'</textarea></div><div class="modal-actions"><button class="admin-view-store" id="cancelPage">Cancel</button><button class="admin-primary" id="savePage">Save page</button></div>');
  $('#cancelPage').onclick=closeModal;
  $('#pageImageFile')?.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{$('#pageImage').value=await uploadImage(await resize(file));toast('Page image uploaded. Save the page to publish it.');}catch(err){toast(err.message,true);}});
  $('#choosePageImage')?.addEventListener('click',()=>chooseMedia(path=>{$('#pageImage').value=path;toast('Page image selected. Save the page to publish it.');}));
  $('#savePage').onclick=()=>{
   const title=$('#pageTitle').value.trim();if(!title){toast('Page title is required.',true);return;}
   let slug=slugify($('#pageSlug').value||title);if(D.pages.some((v,i)=>i!==index&&v.slug===slug)){toast('That URL handle is already used. Choose another.',true);return;}
   const data={title,slug,intro:$('#pageIntro').value.trim(),content:$('#pageContent').value.trim(),image:$('#pageImage').value.trim(),published:$('#pagePublished').checked,showInHeader:$('#pageHeader').checked,showInFooter:$('#pageFooter').checked,seoTitle:$('#pageSeoTitle').value.trim(),seoDescription:$('#pageSeoDesc').value.trim()};
   if(index===undefined)D.pages.push(data);else D.pages[index]=data;
   closeModal();save((old?'Update ':'Create ')+title);draw();
  };
 }
 draw();
}

function overview() {
  const periodParam = new URLSearchParams(location.search).get('period');
  const days = periodParam === null ? 30 : Number(periodParam);
  const cutoff = days > 0 ? Date.now() - days * 86400000 : 0;
  const periodOrders = ordersList.filter(o => {
    const time = new Date(o.date || 0).getTime();
    return Number.isFinite(time) && time >= cutoff && o.fulfillmentStatus !== 'Cancelled';
  });
  const revenue = periodOrders.reduce((n,o)=>n+Number(o.total||0),0);
  const average = periodOrders.length ? revenue / periodOrders.length : 0;
  const low = D.products.filter(p=>Number(p.stock||0)<=5);
  const counts = {};
  periodOrders.forEach(o=>(o.lines||[]).forEach(l=>{const k=l.name||'Product';counts[k]=(counts[k]||0)+Number(l.qty||1);}));
  const top=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const buckets = Array.from({length:7},(_,i)=>({label:days===7?'Day '+(i+1):['-6','-5','-4','-3','-2','-1','Today'][i],value:0}));
  periodOrders.forEach(o=>{
    const d=new Date(o.date||0); if(!Number.isFinite(d.getTime()))return;
    const age=Math.floor((Date.now()-d.getTime())/86400000);
    const slot=days===7?6-age:Math.min(6,Math.max(0,Math.floor((6-age/Math.max(1,days))*1)));
    if(slot>=0&&slot<7)buckets[slot].value+=Number(o.total||0);
  });
  const max=Math.max(1,...buckets.map(x=>x.value));
  const customerCount=new Set(ordersList.map(o=>o.customer?.phone).filter(Boolean)).size;
  const repeatCount=[...ordersList.reduce((m,o)=>{const p=o.customer?.phone;if(p)m.set(p,(m.get(p)||0)+1);return m;},new Map()).values()].filter(n=>n>1).length;
  $('#view').innerHTML=`<div class="welcome-strip"><div><span class="admin-eyebrow">STORE PERFORMANCE</span><h2>Your store at a glance.</h2><p>Track sales, orders and customer activity for your selected period.</p></div><a class="admin-primary" href="./" target="_blank">View storefront ↗</a></div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:18px 0"><b>Analytics overview</b><select id="analyticsPeriod" style="padding:9px 13px;border:1px solid #d8ded8;border-radius:10px;background:#fff"><option value="7" ${days===7?'selected':''}>Last 7 days</option><option value="30" ${days===30?'selected':''}>Last 30 days</option><option value="90" ${days===90?'selected':''}>Last 90 days</option><option value="0" ${days===0?'selected':''}>All time</option></select></div>
    <div class="overview-stats">
      <article><span>Sales</span><b>${egp(revenue)}</b><small>Excludes cancelled orders</small></article>
      <article><span>Orders</span><b>${periodOrders.length}</b><small>In selected period</small></article>
      <article><span>Average order value</span><b>${egp(average)}</b><small>Sales divided by orders</small></article>
      <article><span>Customers</span><b>${customerCount}</b><small>${repeatCount} repeat customers overall</small></article>
    </div>
    <div class="overview-columns"><article class="admin-panel"><div class="panel-heading"><div><h3>Sales activity</h3><p>Daily sales trend within the selected period</p></div></div><div style="height:190px;display:flex;align-items:flex-end;gap:10px;padding:18px 4px 4px;border-bottom:1px solid #e8ece7">${buckets.map((b,i)=>`<div title="${egp(b.value)}" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:7px"><b style="font-size:11px;color:#52645c">${b.value?egp(b.value).replace('EGP ',''):''}</b><div style="width:100%;max-width:42px;height:${Math.max(3,b.value/max*100)}%;background:#1c524e;border-radius:7px 7px 2px 2px"></div><small style="font-size:10px;color:#78847d">${b.label}</small></div>`).join('')}</div></article>
    <article class="admin-panel"><div class="panel-heading"><div><h3>Top products</h3><p>Units sold in selected period</p></div><button class="text-link" data-go="products">Manage</button></div>${top.map(([n,c])=>`<div class="overview-row"><b>${esc(n)}</b><strong>${c} sold</strong></div>`).join('')||'<p class="empty-note">Sales data will appear here when orders come in.</p>'}<div class="low-stock-note"><b>${low.length} products need attention</b><small>${low.slice(0,3).map(p=>esc(p.name)+' ('+p.stock+')').join(' · ')||'All products have more than 5 in stock.'}</small><button class="text-link" data-go="inventory">Open inventory</button></div></article></div>
    <article class="admin-panel" style="margin-top:18px"><div class="panel-heading"><div><h3>Recent orders</h3><p>Latest customer orders</p></div><button class="text-link" data-go="orders">View all</button></div>${ordersList.slice().sort((a,b)=>new Date(b.date||0)-new Date(a.date||0)).slice(0,5).map(o=>`<div class="overview-row"><div><b>${esc(o.customer?.first||'Customer')} ${esc(o.customer?.last||'')}</b><small>#${esc(o.number||'—')} · ${esc(new Date(o.date||Date.now()).toLocaleDateString())}</small></div><strong>${egp(o.total||0)}</strong></div>`).join('')||'<p class="empty-note">No orders yet. New orders will appear here.</p>'}</article><section class="admin-panel" id="storeAnalytics" style="margin-top:18px"><p class="empty-note">Loading visitor and cart analytics…</p></section>`;
  $('#analyticsPeriod').onchange=()=>{const v=$('#analyticsPeriod').value;const params=new URLSearchParams(location.search);if(v==='30')params.delete('period');else params.set('period',v);history.replaceState({dewAdmin:true,tab},'',location.pathname+(params.toString()?'?'+params.toString():''));overview();};
  loadStoreAnalytics();
  document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigateAdmin(b.dataset.go));
}
let dewAnalyticsTimer=null;
async function loadStoreAnalytics(showLoading=true){
 const host=$('#storeAnalytics');if(!host)return;
 if(showLoading)host.innerHTML='<div class="admin-panel"><p class="empty-note">Loading visitor and cart analytics…</p></div>';
 const draw=data=>{
  const series=Array.isArray(data.series)?data.series:[],max=Math.max(1,...series.map(x=>Number(x.visitors)||0)),carts=Array.isArray(data.carts)?data.carts:[];
  const abandonedCarts=carts.filter(x=>x.status==='abandoned'&&String(x.customerName||'').trim()&&String(x.customerPhone||'').trim());
  const fmtTime=value=>{try{return new Date(value).toLocaleString('en-EG',{dateStyle:'medium',timeStyle:'short'});}catch{return '—';}};
  const moneyValue=value=>'EGP '+Number(value||0).toLocaleString('en-EG',{maximumFractionDigits:0});
  host.innerHTML='<div class="panel-heading"><div><h3>Visitors & abandoned carts</h3><p>Live activity refreshes every 30 seconds · Carts are abandoned after 30 minutes of inactivity</p></div><button type="button" class="admin-view-store" id="refreshStoreAnalytics">Refresh</button></div>'+
   '<div class="overview-stats"><article><span>Visitors today</span><b>'+Number(data.today?.visitors||0)+'</b><small>Unique visitors · Egypt time</small></article><article><span>Live visitors</span><b>'+Number(data.today?.live||0)+'</b><small>Active in the last 5 minutes</small></article><article><span>Page views today</span><b>'+Number(data.today?.pageViews||0)+'</b><small>Pages opened today</small></article><article><span>Abandoned cart value</span><b>'+moneyValue(data.summary?.abandonedValue)+'</b><small>'+Number(data.summary?.abandonedCarts||0)+' abandoned carts</small></article></div>'+
   '<div class="overview-columns" style="margin-top:16px"><article class="admin-panel"><div class="panel-heading"><div><h3>Daily visitors</h3><p>Unique visitors per day · last 14 days</p></div></div><div style="height:170px;display:flex;align-items:flex-end;gap:7px;padding:12px 2px 4px;border-bottom:1px solid #e8ece7">'+series.map(x=>'<div title="'+esc(x.day+': '+x.visitors+' visitors')+'" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:6px"><b style="font-size:10px;color:#52645c">'+(x.visitors||'')+'</b><div style="width:100%;max-width:30px;height:'+Math.max(3,(Number(x.visitors)||0)/max*100)+'%;background:#1c524e;border-radius:6px 6px 2px 2px"></div><small style="font-size:9px;color:#78847d">'+esc(String(x.day||'').slice(5))+'</small></div>').join('')+'</div></article>'+
   '<article class="admin-panel"><div class="panel-heading"><div><h3>Cart summary</h3><p>Current and incomplete shopping carts</p></div></div><div class="overview-row"><b>Active carts</b><strong>'+Number(data.summary?.activeCarts||0)+'</strong></div><div class="overview-row"><b>Abandoned carts</b><strong>'+Number(data.summary?.abandonedCarts||0)+'</strong></div><div class="overview-row"><b>Checkout started</b><strong>'+Number(data.summary?.checkoutStarted||0)+'</strong></div><p class="editor-hint">A cart is abandoned after 30 minutes without activity. Completed orders are excluded.</p></article></div>'+
   '<article class="admin-panel abandoned-cart-panel" style="margin-top:16px"><div class="panel-heading"><div><h3>Abandoned carts</h3><p>Only customers who entered their name and phone number are saved here</p></div><span class="abandoned-cart-count">'+abandonedCarts.length+'</span></div>'+
   (abandonedCarts.length?'<div class="abandoned-cart-list">'+abandonedCarts.map(x=>'<section class="abandoned-cart-card"><div class="abandoned-cart-top"><div><span class="shopify-status is-draft"><i></i>Abandoned</span><small class="abandoned-cart-time">'+esc(fmtTime(x.lastActivity))+'</small></div><strong class="abandoned-cart-value">'+moneyValue(x.value)+'</strong></div><div class="abandoned-cart-customer"><b>'+esc(x.customerName)+'</b><a href="tel:'+esc(x.customerPhone)+'">'+esc(x.customerPhone)+'</a></div><div class="abandoned-cart-items"><span>Items</span><ul>'+x.items.map(i=>'<li>'+esc(i.name)+' <b>× '+Number(i.qty||0)+'</b></li>').join('')+'</ul></div><div class="abandoned-cart-meta"><span>Checkout: <b>'+(x.checkoutStarted?'Started':'Not started')+'</b></span><span>Last activity: <b>'+esc(fmtTime(x.lastActivity))+'</b></span></div><div class="abandoned-cart-actions"><select aria-label="Recovery discount" data-cart-discount="'+esc(x.id)+'"><option value="">No discount</option>'+((D.discounts||[]).filter(d=>d.active&&d.method!=="automatic"&&d.code).map(d=>'<option value="'+esc(d.code)+'">'+esc(d.code)+'</option>').join(''))+'</select> <button type="button" class="btn small" data-cart-whatsapp="'+esc(x.id)+'">WhatsApp</button><button type="button" class="btn small abandoned-cart-delete" data-cart-delete="'+esc(x.id)+'">Delete</button></div></section>').join('')+'</div>':'<p class="empty-note">No abandoned carts with customer contact details yet. They will appear here after a customer enters their name and phone number at checkout and leaves without ordering.</p>')+'</article>';
  host.querySelectorAll("[data-cart-whatsapp]").forEach(button=>button.addEventListener("click",async()=>{
   const cartId=button.dataset.cartWhatsapp,select=host.querySelector("[data-cart-discount=\""+CSS.escape(cartId)+"\"]"),discountCode=select?.value||"";
   button.disabled=true;button.textContent="Preparing…";
   try{const response=await fetch(ADMIN_API+"/api/admin/carts/recovery",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+adminToken()},body:JSON.stringify({cartId,discountCode})});const result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw Error(result.error||"Could not prepare the recovery link.");
    const cart=carts.find(x=>String(x.id)===String(cartId));const items=(cart?.items||[]).map(x=>"• "+x.name+" × "+Number(x.qty||0)).join("\n");const link=new URL("checkout.html",window.location.href).href+"?recover="+encodeURIComponent(result.token);
    const offer=discountCode?"\n🎁 كود الخصم الخاص بيكي: "+discountCode+" (هيتطبق عند فتح الرابط)":"",name=cart?.customerName||"حبيبتي";
    const message="أهلاً "+name+" 💚\n\nلاحظنا إنك سيبتي منتجات في سلة DEW Skincare، وحبينا نسهّل عليكي تكملي طلبك ✨\n\n"+items+"\n\nرابط سلتك لاستكمال الطلب: "+link+offer+"\n\nلو محتاجة أي مساعدة، إحنا هنا ليكي 🌿";
    const digits=dewWhatsAppNumber(result.phone);if(!digits)throw Error("No valid WhatsApp number is available for this customer.");const whatsappUrl = new URL("https://api.whatsapp.com/send");
    whatsappUrl.searchParams.set("phone", digits);
    whatsappUrl.searchParams.set("text", message);
    window.location.href = whatsappUrl.toString();
    button.textContent="Opening WhatsApp…";
   }catch(error){toast(error.message||"Could not prepare the WhatsApp message.",true);button.disabled=false;button.textContent="WhatsApp";}
  }));
  host.querySelectorAll("[data-cart-delete]").forEach(button=>button.addEventListener("click",async()=>{
   const cartId=button.dataset.cartDelete;
   if(!window.confirm("Delete this abandoned cart permanently?"))return;
   button.disabled=true;button.textContent="Deleting…";
   try{
    const response=await fetch(ADMIN_API+"/api/admin/carts",{method:"DELETE",headers:{"Content-Type":"application/json",Authorization:"Bearer "+adminToken()},body:JSON.stringify({cartId})});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||!result.ok)throw Error(result.error||"Could not delete this cart.");
    toast("Abandoned cart deleted.");
    await loadStoreAnalytics(false);
   }catch(error){toast(error.message||"Could not delete this cart.",true);button.disabled=false;button.textContent="Delete";}
  }));
  $('#refreshStoreAnalytics')?.addEventListener('click',()=>loadStoreAnalytics());
 };
 try{
  const response=await fetch(ADMIN_API+'/api/admin/analytics',{headers:{Authorization:'Bearer '+adminToken()},cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok)throw Error(data.error||'Could not load analytics.');
  draw(data);
 }catch(error){
  host.innerHTML='<div class="panel-heading"><div><h3>Visitors & abandoned carts</h3><p>'+esc(error.message||'Analytics are not available.')+'</p></div><button type="button" class="admin-view-store" id="retryStoreAnalytics">Try again</button></div>';
  $('#retryStoreAnalytics')?.addEventListener('click',()=>loadStoreAnalytics());
 }
 if(!dewAnalyticsTimer)dewAnalyticsTimer=setInterval(()=>{if($('#storeAnalytics'))loadStoreAnalytics(false);else{clearInterval(dewAnalyticsTimer);dewAnalyticsTimer=null;}},30000);
}
function exportCustomersExcel(rows) {
  if (typeof XLSX === 'undefined') {
    toast('Excel export library did not load. Refresh the admin page and try again.', true);
    return;
  }
  const data = rows.map(c => {
    const history = c.orders.slice().sort((a,b) => new Date(b.date||0)-new Date(a.date||0));
    const latest = history[0] || {};
    return {
      'Customer names used': (c.names||[]).join(' / '),
      'Phone number': c.phone || '',
      'Order numbers': history.map(o=>o.number||'').join(', '),
      'Address': latest.customer?.address || c.address || '',
      'Total orders': c.count,
      'Total spent (EGP)': Number(c.total||0)
    };
  });
  const ws = XLSX.utils.json_to_sheet(data, {header:['Customer names used','Phone number','Order numbers','Address','Total orders','Total spent (EGP)']});
  ws['!cols'] = [{wch:32},{wch:18},{wch:34},{wch:48},{wch:14},{wch:20}];
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:F1');
  for (let row=1; row<=range.e.r; row++) {
    const cell=ws[XLSX.utils.encode_cell({r:row,c:5})];
    if(cell) cell.z='#,##0.00 "EGP"';
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Customers');
  XLSX.writeFile(wb, 'Dew-Customers.xlsx');
  toast('Customer Excel file exported.');
}

function customers() {
  const map=new Map();
  const normalizePhone=value=>{let digits=String(value||'').replace(/\D/g,'');if(digits.startsWith('0020'))digits='0'+digits.slice(4);else if(digits.startsWith('20')&&digits.length>=11)digits='0'+digits.slice(2);return digits;};
  ordersList.forEach(o=>{const c=o.customer||{},phone=String(c.phone||'').trim(),normalized=normalizePhone(phone),key=normalized?'phone:'+normalized:'order:'+(o.number||'unknown');if(!map.has(key))map.set(key,{...c,phone,count:0,total:0,last:o.date,orders:[],names:[]});const x=map.get(key);x.count++;x.total+=Number(o.total||0);x.orders.push(o);const usedName=[c.first,c.last].filter(Boolean).join(' ').trim()||'Guest customer';if(!x.names.includes(usedName))x.names.push(usedName);if(new Date(o.date||0)>new Date(x.last||0))x.last=o.date;});
  welcomeLeads.forEach(lead=>{const phone=String(lead.phone||'').trim(),normalized=normalizePhone(phone);if(!normalized)return;const key='phone:'+normalized;let x=map.get(key);if(!x){x={phone,count:0,total:0,last:lead.updated_at||lead.created_at,orders:[],names:[],address:''};map.set(key,x);}const name=String(lead.name||'').trim();if(name&&!x.names.includes(name))x.names.unshift(name);x.source='Offer';x.offerTitle=lead.offer_title||'';x.offerType=lead.offer_type||'';x.leadDate=lead.created_at||'';if(!x.last||new Date(lead.updated_at||lead.created_at)>new Date(x.last))x.last=lead.updated_at||lead.created_at;});
  const rows=[...map.values()].sort((a,b)=>new Date(b.last||0)-new Date(a.last||0));
  const filtered=()=>rows.filter(c=>!q||((c.names||[]).join(' ')+' '+(c.phone||'')+' '+(c.orders||[]).map(o=>o.number||'').join(' ')).toLowerCase().includes(q.toLowerCase()));
  const native=isNativeApp || isMobileAdmin();
  $('#view').innerHTML=`<div class="shopify-page-head"><div><span class="admin-eyebrow">RELATIONSHIPS</span><h2>Customers</h2><p>Customer details collected from orders and the Offer popup.</p></div><button class="admin-view-store" id="exportCustomers">Export Excel</button></div>
    <div class="shopify-metrics"><div><span>Total customers</span><b>${rows.length}</b></div><div><span>Total orders</span><b>${ordersList.length}</b></div><div><span>Customer sales</span><b>${egp(rows.reduce((n,c)=>n+c.total,0))}</b></div></div>
    <div class="shopify-toolbar"><div class="shopify-search"><span>⌕</span><input id="q" value="${esc(q)}" placeholder="Search name, phone or order number"></div><span class="shopify-muted" id="customerCount">${filtered().length} customers</span></div>
    ${welcomeLeadsError?'<p class="note">Offer contacts could not be loaded: '+esc(welcomeLeadsError)+'</p>':''}${native?'<div class="dew-customer-list" id="dewCustomerList"></div>':`<div class="admin-panel table-panel"><div class="admin-table-wrap"><table class="customers-mobile-table"><thead><tr><th>Names used</th><th>Phone</th><th>Orders</th><th>Total spent</th><th></th></tr></thead><tbody>${filtered().map(c=>`<tr><td><b>${esc((c.names||[]).join(' / '))}</b></td><td>${esc(c.phone||'—')}</td><td>${c.count}</td><td>${egp(c.total)}</td><td><button class="btn small" data-customer="${rows.indexOf(c)}">View</button></td></tr>`).join('')||'<tr><td colspan="5">No customers yet.</td></tr>'}</tbody></table></div></div>`}`;
  $('#exportCustomers').onclick=()=>exportCustomersExcel(rows);
  function showCustomer(index){
    const c=rows[index];if(!c)return;
    const history=c.orders.slice().sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
    const names=(c.names||[]).map(n=>'<span class="dew-customer-name-chip">'+esc(n)+'</span>').join('')||'<span class="note">No name recorded</span>';
    const orderRows=history.map(o=>{
      const name=[o.customer?.first,o.customer?.last].filter(Boolean).join(' ')||'Guest customer';
      return '<article class="dew-customer-order-row"><div><b>'+esc(o.number||'Order')+'</b><small>'+esc(name)+' · '+esc(new Date(o.date||0).toLocaleDateString())+'</small>'+(o.customer?.note?'<small class="dew-customer-order-note">Note: '+esc(o.customer.note)+'</small>':'')+'</div><strong>'+egp(o.total)+'</strong></article>';
    }).join('')||'<p class="note">No orders found.</p>';
    if(native){
      $('#view').innerHTML='<div class="dew-customer-detail-page"><div class="editor-breadcrumb"><button class="text-link" id="backCustomers">← Customers</button><span>/</span><b>Customer</b></div><div class="shopify-page-head"><div><span class="admin-eyebrow">CUSTOMER PROFILE</span><h2>'+esc((c.names||[]).join(' / ')||'Guest customer')+'</h2><p>'+esc(c.phone||'No phone number')+'</p></div><button class="admin-view-store" id="exportCustomerHistory">Export Excel</button></div><div class="shopify-metrics"><div><span>Orders</span><b>'+c.count+'</b></div><div><span>Total spent</span><b>'+egp(c.total)+'</b></div><div><span>Last order</span><b class="dew-customer-last-date">'+(c.last?esc(new Date(c.last).toLocaleDateString()):'—')+'</b></div></div><section class="editor-panel dew-customer-profile-section"><h3>Customer information</h3><div class="dew-customer-profile-line"><span>Phone number</span><b>'+esc(c.phone||'—')+'</b></div><div class="dew-customer-profile-line"><span>Source</span><b>'+esc(c.source||'Order checkout')+'</b></div>'+(c.leadDate?'<div class="dew-customer-profile-line"><span>Offer details collected</span><b>'+esc(new Date(c.leadDate).toLocaleDateString())+'</b></div>':'')+'<div class="dew-customer-profile-line"><span>Names recorded</span><div class="dew-customer-name-chips">'+names+'</div></div><div class="dew-customer-profile-line"><span>Address</span><b>'+esc(history[0]?.customer?.address||c.address||'—')+'</b></div></section><section class="editor-panel dew-customer-history-section"><div class="editor-panel-title"><h3>Order history</h3><span>'+history.length+' orders</span></div><div class="dew-customer-order-list">'+orderRows+'</div></section></div>';
      $('#backCustomers').onclick=()=>{q='';tab='customers';render();};
      $('#exportCustomerHistory').onclick=()=>exportCustomersExcel([c]);
      return;
    }
    modal('<div class="dew-customer-detail"><h2>Customer details</h2><p><b>Phone:</b> '+esc(c.phone||'—')+'<br><b>Total orders:</b> '+c.count+'<br><b>Total spent:</b> '+egp(c.total)+'<br><b>Last order:</b> '+(c.last?new Date(c.last).toLocaleString():'—')+'</p><h3>Names used on orders</h3><ul>'+(c.names||[]).map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul><h3>All orders</h3>'+history.map(o=>{const name=[o.customer?.first,o.customer?.last].filter(Boolean).join(' ')||'Guest customer';return '<div class="overview-row"><div><b>'+esc(o.number||'Order')+'</b><small>'+esc(name)+' · '+esc(new Date(o.date||0).toLocaleDateString())+' · '+esc(o.fulfillmentStatus||'Pending')+'</small></div><strong>'+egp(o.total)+'</strong></div>'+(o.customer?.note?'<p class="note">Customer note: '+esc(o.customer.note)+'</p>':'');}).join('')+'<button class="btn" style="margin-top:16px" id="closeCustomerDetail">Close</button></div>');
    $('#closeCustomerDetail').onclick=closeModal;
  }
  const draw=()=>{const list=filtered(),el=$('#dewCustomerList');$('#customerCount').textContent=list.length+' customers';if(el)el.innerHTML=list.map(c=>{const i=rows.indexOf(c),name=(c.names||[]).join(' / ')||'Guest customer';return `<button class="dew-customer-card" data-customer="${i}"><span class="dew-customer-avatar">${esc(name[0].toUpperCase())}</span><span class="dew-customer-main"><b>${esc(name)}</b><small>${esc(c.phone||'No phone number')}</small><small>${c.count} ${c.count===1?'order':'orders'}${c.source?' · '+esc(c.source):''} · ${(c.orders||[]).map(o=>esc(o.number||'')).join(', ')}</small></span><span class="dew-customer-spend"><b>${egp(c.total)}</b><small>Total spent</small></span><span class="dew-card-chevron">›</span></button>`;}).join('')||'<div class="dew-mobile-empty">Customers collected through the Offer popup or checkout will appear here.</div>';};
  $('#q').oninput=()=>{q=$('#q').value;draw();};
  if(native){draw();$('#dewCustomerList').onclick=e=>{const b=e.target.closest('[data-customer]');if(b)showCustomer(Number(b.dataset.customer));};}
  else document.querySelectorAll('[data-customer]').forEach(b=>b.onclick=()=>showCustomer(Number(b.dataset.customer)));
}
function inventory() {
 const rows=D.products.flatMap(p=>Array.isArray(p.variants)&&p.variants.length?p.variants.map(v=>({p,v,stock:Number(v.stock||0),variantId:String(v.id),label:Object.values(v.options||{}).join(' / ')})):[{p,v:null,stock:Number(p.stock||0),variantId:'',label:''}]).sort((a,b)=>a.stock-b.stock);
 $('#view').innerHTML=`<div class="page-heading"><div><h2>Inventory</h2><p>Keep track of available stock for every product and variant.</p></div><span class="admin-count">${rows.reduce((n,x)=>n+x.stock,0)} units in stock</span></div><div class="admin-panel table-panel"><div class="admin-table-wrap"><table class="inventory-mobile-table"><thead><tr><th>Product / option</th><th>Price</th><th>Available</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(x=>`<tr><td><b>${esc(x.p.name)}</b>${x.label?'<small style="display:block;color:#78847d;margin-top:3px">'+esc(x.label)+'</small>':''}</td><td>${egp(x.v?(x.v.salePrice>0&&x.v.salePrice<x.v.price?x.v.salePrice:x.v.price):(x.p.salePrice>0&&x.p.salePrice<x.p.price?x.p.salePrice:x.p.price))}</td><td><input class="stock-input" type="number" min="0" max="1000000" value="${x.stock}" data-inv-product="${esc(x.p.id)}" data-inv-variant="${esc(x.variantId)}"></td><td><span class="stock-status ${x.stock<=0?'out':x.stock<=5?'low':''}">${x.stock<=0?'Out of stock':x.stock<=5?'Low stock':'In stock'}</span></td><td><button class="text-link" data-edit-inv="${esc(x.p.id)}">Edit product</button></td></tr>`).join('')}</tbody></table></div></div>`;
 document.querySelectorAll('[data-inv-product]').forEach(el=>el.onchange=async()=>{const p=D.products.find(x=>String(x.id)===el.dataset.invProduct);if(!p)return;const v=(p.variants||[]).find(x=>String(x.id)===el.dataset.invVariant),stock=Math.max(0,Math.min(1000000,Math.floor(Number(el.value)||0)));if(v)v.stock=stock;else p.stock=stock;if(v)p.stock=p.variants.reduce((n,x)=>n+Math.max(0,Number(x.stock)||0),0);el.disabled=true;try{await save('Update inventory for '+p.name,true);await adminInventoryRequest('PUT',[{productId:String(p.id),variantId:v?String(v.id):'',stock}]);toast('Inventory updated.');}catch(e){toast(e.message||'Could not update inventory.',true);}finally{inventory();}});
 document.querySelectorAll('[data-edit-inv]').forEach(b=>b.onclick=()=>productForm(b.dataset.editInv));
}
/* ---------- products ---------- */
/* ---------- products ---------- */
function products() {
  const query=()=>q.toLowerCase();
  let activeFilter='All';
  const selectedProductIds=new Set();
  const list=()=>D.products.filter(p=>(!query()||String(p.name||'').toLowerCase().includes(query()))&&(activeFilter==='All'||(activeFilter==='Active'?!!p.visible:!p.visible)));
  const live=D.products.filter(p=>p.visible).length;
  const low=D.products.filter(p=>Number(p.stock||0)<=5).length;
  const native=isNativeApp || isMobileAdmin();
  const quickStockMarkup=p=>{
    const variants=Array.isArray(p.variants)&&p.variants.length?p.variants:null;
    if(variants)return '<div class="dew-quick-stock-list">'+variants.map(v=>'<label class="dew-quick-stock-row"><span>'+esc(Object.values(v.options||{}).join(' / ')||'Variant')+'</span><input class="stock-input dew-quick-stock-input" type="number" min="0" max="1000000" step="1" value="'+Math.max(0,Number(v.stock)||0)+'" data-quick-stock="'+esc(p.id)+'" data-quick-variant="'+esc(v.id)+'" aria-label="Quantity for '+esc(p.name)+' '+esc(Object.values(v.options||{}).join(' / '))+'"></label>').join('')+'</div>';
    return '<label class="dew-quick-stock-row dew-quick-stock-single"><span class="dew-quick-stock-label">Available</span><input class="stock-input dew-quick-stock-input" type="number" min="0" max="1000000" step="1" value="'+Math.max(0,Number(p.stock)||0)+'" data-quick-stock="'+esc(p.id)+'" data-quick-variant="" aria-label="Quantity for '+esc(p.name)+'"></label>';
  };
  const bindQuickStock=root=>{
    (root||document).querySelectorAll('[data-quick-stock]').forEach(input=>{
      input.onchange=async()=>{
        const product=D.products.find(x=>String(x.id)===String(input.dataset.quickStock));if(!product)return;
        const variant=(product.variants||[]).find(x=>String(x.id)===String(input.dataset.quickVariant||''));
        const oldValue=variant?Math.max(0,Number(variant.stock)||0):Math.max(0,Number(product.stock)||0);
        const next=Math.max(0,Math.min(1000000,Math.floor(Number(input.value)||0)));
        input.value=String(next);input.disabled=true;
        if(variant)variant.stock=next;else product.stock=next;
        if(variant)product.stock=product.variants.reduce((n,x)=>n+Math.max(0,Number(x.stock)||0),0);
        try{await adminInventoryRequest('PUT',inventoryItemsForProduct(product));toast('Stock updated for '+product.name+'.');}
        catch(error){if(variant)variant.stock=oldValue;else product.stock=oldValue;if(variant)product.stock=product.variants.reduce((n,x)=>n+Math.max(0,Number(x.stock)||0),0);input.value=String(oldValue);toast(error.message||'Could not update stock.',true);}
        finally{input.disabled=false;}
      };
    });
  };
  $('#view').innerHTML=`
    <div class="shopify-page-head"><div><span class="admin-eyebrow">CATALOGUE</span><h2>Products</h2><p>Manage your products, prices, stock and storefront visibility.</p></div><button class="admin-primary" id="newP">＋ Add product</button></div>
    <div class="shopify-metrics"><div><span>All products</span><b>${D.products.length}</b></div><div><span>Active</span><b>${live}</b></div><div><span>Low stock</span><b>${low}</b></div></div>
    <div class="shopify-toolbar"><div class="shopify-search"><span>⌕</span><input id="q" value="${esc(q)}" placeholder="Search products by name"></div><div class="dew-mobile-toolbar-actions"><button class="admin-view-store" id="exportProducts">Export Excel</button><button class="admin-view-store" id="importProducts">Import CSV / Excel</button><input id="productExcelFile" type="file" accept=".xlsx,.xls,.csv" hidden><button class="admin-view-store" id="selectAllProducts">Select all</button><span class="shopify-muted" id="productCount">${list().length} products</span></div></div>
    <div class="dew-bulk-actions" id="productBulkActions" hidden><strong id="productSelectionCount">0 selected</strong><button type="button" class="admin-view-store" id="bulkActivate">Set active</button><button type="button" class="admin-view-store" id="bulkDraft">Set draft</button><button type="button" class="admin-danger" id="bulkDelete">Delete selected</button><button type="button" class="text-link" id="clearProductSelection">Clear</button></div>
    ${native?`<div class="dew-mobile-filter-row" id="productFilters">${['All','Active','Draft'].map(x=>`<button class="dew-mobile-filter ${x==='All'?'active':''}" data-product-filter="${x}">${x}</button>`).join('')}</div>
    <div class="dew-product-list" id="dewProductList"></div>`:`<div class="admin-panel table-panel"><div class="admin-table-wrap"><table class="shopify-table products-mobile-table"><thead><tr><th class="dew-select-cell"><input type="checkbox" id="selectAllTableProducts" aria-label="Select all visible products"></th><th>Product</th><th>Status</th><th>Collection</th><th>Price</th><th>Inventory</th><th>Homepage</th><th></th></tr></thead><tbody id="dewProductsTableBody">
    ${list().map(p=>`<tr><td class="dew-select-cell"><input type="checkbox" data-select-product="${esc(p.id)}" aria-label="Select ${esc(p.name)}"></td><td><div class="product-cell"><div class="product-thumb">${p.images?.[0]?`<img src="${esc(p.images[0])}" alt="">`:'<span>DEW</span>'}</div><div><b>${esc(p.name)}</b><small>${esc(p.tags||'No tags')}</small></div></div></td><td><span class="shopify-status ${p.visible?'is-live':'is-draft'}"><i></i>${p.visible?'Active':'Draft'}</span></td><td>${esc(catName(p.catalog))}</td><td><b>${p.salePrice>0&&p.salePrice<p.price?egp(p.salePrice):egp(p.price)}</b></td><td>${quickStockMarkup(p)}</td><td>${p.featured?'Featured':'—'}</td><td><button class="text-link" data-e="${p.id}">Edit</button></td></tr>`).join('')||'<tr><td colspan="8" class="empty-note">No products found.</td></tr>'}</tbody></table></div></div>`}
  `;
  $('#newP').onclick=()=>{setAdminUrl('products',{new:1});productForm();};
  $('#exportProducts').onclick=()=>exportProductsExcel();
  $('#importProducts').onclick=()=>$('#productExcelFile').click();
  $('#productExcelFile').onchange=async e=>{try{await importProductsExcel(e.target.files[0]);}catch(err){toast(err.message,true);}e.target.value='';};
  const draw=()=>{
    const rows=list();const el=$('#dewProductList');
    const tableBody=$('#dewProductsTableBody');
    if(tableBody) tableBody.innerHTML=rows.map(p=>'<tr><td class="dew-select-cell"><input type="checkbox" data-select-product="'+esc(p.id)+'" aria-label="Select '+esc(p.name)+'"></td><td><div class="product-cell"><div class="product-thumb">'+(p.images?.[0]?'<img src="'+esc(p.images[0])+'" alt="">':'<span>DEW</span>')+'</div><div><b>'+esc(p.name)+'</b><small>'+esc(p.tags||'No tags')+'</small></div></div></td><td><span class="shopify-status '+(p.visible?'is-live':'is-draft')+'"><i></i>'+(p.visible?'Active':'Draft')+'</span></td><td>'+esc(catName(p.catalog))+'</td><td><b>'+(p.salePrice>0&&p.salePrice<p.price?egp(p.salePrice):egp(p.price))+'</b></td><td>'+quickStockMarkup(p)+'</td><td>'+(p.featured?'Featured':'—')+'</td><td><button class="text-link" data-e="'+esc(p.id)+'">Edit</button></td></tr>').join('')||'<tr><td colspan="8" class="empty-note">No products found.</td></tr>';
    const count=$('#productCount');if(count)count.textContent=rows.length+' products';
    if(el)el.innerHTML=rows.map(p=>`
    <article class="dew-product-card" data-open-product="${esc(p.id)}" role="button" tabindex="0" aria-label="Edit ${esc(p.name)}"><label class="dew-product-select" aria-label="Select ${esc(p.name)}"><input type="checkbox" data-select-product="${esc(p.id)}"><span></span></label><div class="dew-product-image">${p.images?.[0]?`<img src="${esc(p.images[0])}" alt="">`:'<span>DEW</span>'}</div><div class="dew-product-info"><b>${esc(p.name)}</b><span class="dew-product-status ${p.visible?'active':'draft'}">${p.visible?'Active':'Draft'}</span><strong>${egp(p.salePrice>0&&p.salePrice<p.price?p.salePrice:p.price)}</strong>${quickStockMarkup(p)}<small>${esc(catName(p.catalog))}</small>${p.featured?'<small class="dew-product-featured">Featured on homepage</small>':''}</div><button class="dew-card-more" data-e="${p.id}" aria-label="Edit product">›</button></article>`).join('')||'<div class="dew-mobile-empty">No products found. Try another search or add a product.</div>';
    document.querySelectorAll('[data-open-product]').forEach(card=>{
      const open=()=>{setAdminUrl('products',{product:card.dataset.openProduct});productForm(card.dataset.openProduct);};
      card.onclick=e=>{if(e.target.closest('input,label,button'))return;open();};
      card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};
      const edit=card.querySelector('[data-e]');
      if(edit)edit.onclick=e=>{e.stopPropagation();open();};
    });
    document.querySelectorAll('[data-select-product]').forEach(input=>{input.checked=selectedProductIds.has(String(input.dataset.selectProduct));input.onchange=()=>{const id=String(input.dataset.selectProduct);if(input.checked)selectedProductIds.add(id);else selectedProductIds.delete(id);syncSelection();};});
    if(tableBody){
      tableBody.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{setAdminUrl('products',{product:b.dataset.e});productForm(b.dataset.e);});
      tableBody.querySelectorAll('[data-select-product]').forEach(input=>{input.checked=selectedProductIds.has(String(input.dataset.selectProduct));input.onchange=()=>{const id=String(input.dataset.selectProduct);if(input.checked)selectedProductIds.add(id);else selectedProductIds.delete(id);syncSelection();};});
      bindQuickStock(tableBody);
    }
    bindQuickStock(el||document);
    syncSelection();
  };
  const syncSelection=()=>{
    const visibleIds=list().map(p=>String(p.id));
    const selectedVisible=visibleIds.filter(id=>selectedProductIds.has(id)).length;
    const bar=$('#productBulkActions');if(bar)bar.hidden=selectedProductIds.size===0;
    const count=$('#productSelectionCount');if(count)count.textContent=selectedProductIds.size+' selected';
    const all=$('#selectAllTableProducts');if(all){all.checked=visibleIds.length>0&&selectedVisible===visibleIds.length;all.indeterminate=selectedVisible>0&&selectedVisible<visibleIds.length;}
    const selectButton=$('#selectAllProducts');if(selectButton)selectButton.textContent=visibleIds.length>0&&selectedVisible===visibleIds.length?'Deselect all':'Select all';
  };
  const setBulkStatus=async visible=>{
    const targets=D.products.filter(p=>selectedProductIds.has(String(p.id)));
    if(!targets.length)return;
    const previous=targets.map(p=>({p,visible:p.visible}));
    targets.forEach(p=>p.visible=visible);
    try{await save('Bulk update product status',true);selectedProductIds.clear();products();}
    catch(error){previous.forEach(x=>x.p.visible=x.visible);toast(error.message||'Could not update selected products.',true);}
  };
  const deleteSelected=async()=>{
    const targets=D.products.filter(p=>selectedProductIds.has(String(p.id)));
    if(!targets.length)return;
    if(!confirm('Delete '+targets.length+' selected product'+(targets.length===1?'':'s')+'? This removes them from the product catalog, collections and homepage product sections. Past orders will remain unchanged.'))return;
    const snapshot=JSON.parse(JSON.stringify(D));
    const ids=new Set(targets.map(p=>String(p.id)));
    D.products=D.products.filter(p=>!ids.has(String(p.id)));
    (D.catalogs||[]).forEach(c=>{if(Array.isArray(c.productIds))c.productIds=c.productIds.filter(id=>!ids.has(String(id)));});
    const hp=D.settings?.homepage;
    if(hp?.products?.productIds)hp.products.productIds=hp.products.productIds.filter(id=>!ids.has(String(id)));
    if(Array.isArray(hp?.productSections))hp.productSections.forEach(section=>{if(Array.isArray(section.productIds))section.productIds=section.productIds.filter(id=>!ids.has(String(id)));});
    try{await save('Bulk delete '+targets.length+' products',true);selectedProductIds.clear();products();}
    catch(error){D=snapshot;toast(error.message||'Could not delete selected products.',true);}
  };
  $('#selectAllProducts').onclick=()=>{const ids=list().map(p=>String(p.id));const allSelected=ids.length>0&&ids.every(id=>selectedProductIds.has(id));ids.forEach(id=>allSelected?selectedProductIds.delete(id):selectedProductIds.add(id));draw();};
  $('#selectAllTableProducts')?.addEventListener('change',e=>{list().forEach(p=>e.target.checked?selectedProductIds.add(String(p.id)):selectedProductIds.delete(String(p.id)));draw();});
  $('#bulkActivate').onclick=()=>setBulkStatus(true);
  $('#bulkDraft').onclick=()=>setBulkStatus(false);
  $('#bulkDelete').onclick=deleteSelected;
  $('#clearProductSelection').onclick=()=>{selectedProductIds.clear();draw();};
  const search=$('#q');search.oninput=()=>{q=search.value;draw();};
  document.querySelectorAll('[data-product-filter]').forEach(b=>b.onclick=()=>{activeFilter=b.dataset.productFilter;document.querySelectorAll('[data-product-filter]').forEach(x=>x.classList.toggle('active',x===b));draw();});
  if(!native)document.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{setAdminUrl('products',{product:b.dataset.e});productForm(b.dataset.e);});
  draw();
  bindQuickStock(document);
}
function productForm(id) {
  const p = id ? D.products.find(x => x.id === id) : { name:'', catalog:D.catalogs[0]?.id||'', price:'', salePrice:'', stock:0, description:'', howToUse:'', tags:'', images:[], visible:true, featured:false };
  if (!p) return;
  const initialInventorySnapshot=id?JSON.stringify(inventoryItemsForProduct(p)):null;
  let images=[...(p.images||[])];
  let productionCosts=Array.isArray(productionCostMap[String(id)])?productionCostMap[String(id)].map(x=>({name:String(x.name||''),cost:Math.max(0,Number(x.cost)||0)})):[];
  let productionCostsEditing=false;
  let optionRows=(p.options||[]).map(x=>({name:x.name,values:[...(x.values||[])]}));
  let variantRows=(p.variants||[]).map(v=>({...v,options:{...(v.options||{})}}));
  const moneyLabel=n=>'EGP '+Number(n||0).toLocaleString('en-US');
  $('#view').innerHTML=`
    <div class="editor-breadcrumb"><button class="text-link" id="backProducts">← Products</button><span>/</span><b>${id?'Edit product':'Add product'}</b></div>
    <div class="shopify-page-head product-editor-head"><div><span class="admin-eyebrow">PRODUCTS / ${id?'EDIT':'NEW'}</span><h2>${id?esc(p.name):'Add product'}</h2><p>Organize product details just like Shopify Admin.</p></div><div class="editor-head-actions">${id?'<button class="text-link danger-link" id="deleteProduct">Delete product</button>':''}<button class="admin-view-store" id="cancelProduct">Discard</button><button class="admin-primary" id="saveProduct">Save</button></div></div>
    <div class="product-editor-layout">
      <div class="product-editor-main">
        <section class="editor-panel"><div class="editor-panel-title"><h3>Media</h3><span>Up to 8 images</span></div><div class="product-media-grid" id="productMedia"></div><label class="media-add">＋ Add images<input type="file" id="pf" accept="image/*" multiple></label><button type="button" class="text-link" id="chooseProductMedia">Choose from Media Library</button><p class="editor-hint">Product photos are automatically fitted to 1000 × 1250 px (4:5). The full photo is preserved without cropping and adapts to phone and desktop screens.</p></section>
        <section class="editor-panel"><h3>Product information</h3><div class="editor-field"><label>Title</label><input id="pn" value="${esc(p.name)}" placeholder="e.g. Dew Lip Balm"></div><div class="editor-field"><label>Description</label><textarea id="pdesc" rows="6" placeholder="Describe your product">${esc(p.description)}</textarea></div></section>
        <section class="editor-panel" id="pricingPanel"><h3>Base product pricing</h3><p class="editor-hint">Used only when this product has no variants. Each variant has its own price and sale price below.</p><div class="editor-two-col"><div class="editor-field"><label>Price (EGP)</label><input id="pp" type="number" min="0" step="1" value="${esc(p.price)}"></div><div class="editor-field"><label>Compare-at price / Sale price (EGP)</label><input id="pd" type="number" min="0" step="1" value="${esc(p.salePrice||'')}"><small>Enter a lower price to show a sale.</small></div></div><div class="price-preview" id="pricePreview">${moneyLabel(p.salePrice>0&&p.salePrice<p.price?p.salePrice:p.price)}</div></section>
        <section class="editor-panel dew-production-costs" id="productionCostsPanel">
          <div class="editor-panel-title dew-cost-heading"><div><span class="dew-cost-eyebrow">PRODUCT ECONOMICS</span><h3>Production cost</h3><p class="editor-hint">${productionCostsAvailable?'Your per-unit making cost, kept private to Admin.':('Private storage connection issue: '+esc(productionCostsError||'retry when saving.'))}</p></div><div class="dew-cost-heading-meta"><span class="dew-cost-state is-saved" id="productionCostState">Saved</span><span class="dew-cost-total" id="productionCostTotal">${productionCostsAvailable?'EGP 0':'Check connection'}</span></div></div>
          <div class="dew-cost-items" id="productionCostItems"></div>
          <button type="button" class="admin-view-store dew-cost-add" id="addProductionCost" ${productionCostsEditing?'':'hidden'}>＋ Add item</button>
          <div class="dew-cost-actions" id="productionCostActions"><button type="button" class="admin-view-store" id="editProductionCosts" ${productionCostsEditing?'hidden':''}>Edit</button><button type="button" class="admin-primary" id="doneProductionCosts" ${productionCostsEditing?'':'hidden'}>Done</button></div>
          <div class="dew-cost-summary"><div><span>Total cost per unit</span><b id="productionCostSummary">EGP 0</b></div><div><span>Selling price</span><b id="productionSellingPrice">EGP 0</b></div><div><span>Profit per unit</span><b id="productionProfit">EGP 0</b></div><div><span>Profit margin</span><b id="productionMargin">0%</b></div></div>
          <p class="editor-hint dew-cost-footnote">Add each ingredient and packaging part separately — formula, bottle, pump, cap, sticker, label, box. Profit uses the active selling price before order-level discounts and delivery.</p>
        </section>
        <section class="editor-panel"><div class="editor-panel-title"><h3>Variants</h3><span>Options such as Size, Color, Scent or Volume</span></div><div id="variantOptions"></div><button type="button" class="admin-view-store shopify-add-option" id="addVariantOption">＋ Add another option</button><div id="variantTable" style="margin-top:14px"></div><p class="editor-hint">Each variant has its own photo, price, sale price, quantity, SKU and barcode.</p></section>
        <section class="editor-panel" id="inventoryPanel"><h3>Base product inventory</h3><div class="editor-field"><label>Available quantity (used when there are no variants)</label><input id="ps" type="number" min="0" step="1" value="${Number(p.stock||0)}"></div><p class="editor-hint">For products with variants, stock is managed separately for each variant.</p></section>
        <section class="editor-panel"><h3>Search engine listing</h3>
        <p class="editor-hint">Customize how this product appears in Google search results. Use the words customers actually search for, such as moisturizer, lip balm, or sunscreen.</p>
        <div class="editor-field"><label>URL handle</label><input id="pHandle" value="${esc(p.shopifyHandle||String(p.name||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))}" placeholder="moisturizer"><small>Product link: product.html?handle=your-product-name. You can edit this handle.</small></div>
        <div class="editor-field"><label>SEO page title</label><input id="pSeoTitle" maxlength="70" value="${esc(p.seoTitle||'')}" placeholder="${esc(p.name||'Product name')} | Dew Skincare"><small>Recommended: around 50–60 characters.</small></div>
        <div class="editor-field"><label>Meta description</label><textarea id="pSeoDescription" rows="3" maxlength="320" placeholder="Describe this product clearly and naturally for customers searching on Google.">${esc(p.seoDescription||'')}</textarea><small>Recommended: around 140–160 characters.</small></div>
      </section><section class="editor-panel"><h3>Product organization</h3><div class="editor-two-col"><div class="editor-field"><label>Collection membership</label><p class="editor-hint">Manage collections separately in Admin → Collections. Removing a collection never deletes its products.</p></div><div class="editor-field"><label>Tags</label><input id="ptags" value="${esc(p.tags||'')}" placeholder="lip care, skincare, gift"></div></div><div class="editor-field"><label>How to use</label><textarea id="phow" rows="3" placeholder="Usage instructions">${esc(p.howToUse||'')}</textarea></div></section>
      </div>
      <aside class="product-editor-side"><section class="editor-panel"><h3>Status</h3><select id="pvStatus"><option value="active" ${p.visible?'selected':''}>Active</option><option value="draft" ${!p.visible?'selected':''}>Draft</option></select><p class="editor-hint">Active products can appear in your storefront.</p></section><section class="editor-panel"><h3>Sales channels</h3><label class="editor-check"><input id="pfe" type="checkbox" ${p.featured?'checked':''}> Feature on homepage</label><p class="editor-hint">Featured products appear in the homepage product section.</p></section><section class="editor-panel"><h3>Store preview</h3><div class="mini-product-preview" id="miniProductPreview"><div class="mini-product-photo">${images[0]?'<img src="'+esc(images[0])+'" alt="">':'<span>DEW</span>'}</div><b id="miniProductName">${esc(p.name||'Product title')}</b><span id="miniProductPrice">${moneyLabel(p.salePrice>0&&p.salePrice<p.price?p.salePrice:p.price)}</span></div></section></aside>
    </div>`;
  const paint=()=>{$('#productMedia').innerHTML=images.map((u,i)=>`<div class="product-media-item ${i===0?'is-cover':''}" draggable="true" data-drag-image="${i}" title="Drag to rearrange"><img src="${esc(u)}" alt=""><button type="button" data-remove-image="${i}" aria-label="Remove image">×</button>${i===0?'<small>Cover photo</small>':'<small>Photo '+(i+1)+'</small>'}</div>`).join('')+'<div class="product-media-empty">＋</div>';document.querySelectorAll('[data-remove-image]').forEach(b=>b.onclick=()=>{images.splice(+b.dataset.removeImage,1);paint();});let dragIndex=-1;document.querySelectorAll('[data-drag-image]').forEach(item=>{item.addEventListener('dragstart',e=>{dragIndex=+item.dataset.dragImage;item.classList.add('is-dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(dragIndex));});item.addEventListener('dragend',()=>{dragIndex=-1;document.querySelectorAll('[data-drag-image]').forEach(x=>x.classList.remove('is-dragging','is-drop-target'));});item.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='move';item.classList.add('is-drop-target');});item.addEventListener('dragleave',()=>item.classList.remove('is-drop-target'));item.addEventListener('drop',e=>{e.preventDefault();item.classList.remove('is-drop-target');const from=dragIndex>=0?dragIndex:Number(e.dataTransfer.getData('text/plain')),to=+item.dataset.dragImage;if(!Number.isInteger(from)||from<0||from>=images.length||from===to)return;const [moved]=images.splice(from,1);images.splice(to,0,moved);paint();});});const mini=$('#miniProductPreview .mini-product-photo');mini.innerHTML=images[0]?'<img src="'+esc(images[0])+'" alt="">':'<span>DEW</span>';};
  const refreshPreview=()=>{$('#miniProductName').textContent=$('#pn').value||'Product title';const v=Number($('#pd').value)>0&&Number($('#pd').value)<Number($('#pp').value)?Number($('#pd').value):Number($('#pp').value);$('#miniProductPrice').textContent=moneyLabel(v);$('#pricePreview').textContent=moneyLabel(v);};
  const escAttr=s=>esc(s);
  const productionMoney=n=>moneyLabel(Math.round((Number(n)||0)*100)/100);
  const updateProductionSummary=()=>{
    const total=productionCosts.reduce((n,x)=>n+Math.max(0,Number(x.cost)||0),0);
    const sale=Number($('#pd')?.value)>0&&Number($('#pd').value)<Number($('#pp').value)?Number($('#pd').value):Number($('#pp').value);
    const profit=sale-total,margin=sale>0?(profit/sale)*100:0;
    $('#productionCostTotal').textContent=productionMoney(total);
    $('#productionCostSummary').textContent=productionMoney(total);
    $('#productionSellingPrice').textContent=productionMoney(sale);
    $('#productionProfit').textContent=productionMoney(profit);
    $('#productionMargin').textContent=sale>0?margin.toFixed(1)+'%':'—';
    $('#productionProfit').classList.toggle('is-negative',profit<0);
  };
  const paintProductionCosts=()=>{
    const host=$('#productionCostItems');if(!host)return;
    host.innerHTML=productionCosts.length?productionCosts.map((item,i)=>'<div class="dew-cost-row"><label><span>Item name</span><input type="text" maxlength="80" data-production-name="'+i+'" value="'+esc(item.name)+'" placeholder="e.g. Bottle, ingredients, sticker" '+(productionCostsEditing?'':'disabled')+'></label><label><span>Cost (EGP)</span><input type="number" min="0" step="0.01" inputmode="decimal" data-production-value="'+i+'" value="'+(Number(item.cost)||'')+'" placeholder="0.00" '+(productionCostsEditing?'':'disabled')+'></label>'+(productionCostsEditing?'<button type="button" class="dew-cost-remove" data-production-remove="'+i+'" aria-label="Remove cost item">×</button>':'')+'</div>').join(''):'<div class="dew-cost-empty">No production costs added yet. Add your first item below.</div>';
    $('#addProductionCost').hidden=!productionCostsEditing;
    $('#editProductionCosts').hidden=productionCostsEditing;
    $('#doneProductionCosts').hidden=!productionCostsEditing;
    const state=$('#productionCostState');if(state){state.textContent=productionCostsEditing?'Editing':'Saved';state.classList.toggle('is-editing',productionCostsEditing);state.classList.toggle('is-saved',!productionCostsEditing);}
    updateProductionSummary();
  };
  $('#addProductionCost').onclick=()=>{productionCosts.push({name:'',cost:0});paintProductionCosts();const inputs=document.querySelectorAll('[data-production-name]');inputs[inputs.length-1]?.focus();};
  $('#editProductionCosts').onclick=()=>{productionCostsEditing=true;paintProductionCosts();};
  $('#doneProductionCosts').onclick=async()=>{
    const button=$('#doneProductionCosts');if(button.disabled)return;
    if(productionCosts.some(item=>!String(item.name||'').trim()||!Number.isFinite(Number(item.cost))||Number(item.cost)<0)){toast('Enter an item name and a valid non-negative cost for every row.',true);return;}
    const cleaned=productionCosts.map(item=>({name:String(item.name).trim(),cost:Math.round(Number(item.cost)*100)/100}));
    button.disabled=true;button.textContent='Saving…';
    try{
      if(id){if(!productionCostsAvailable)throw Error(productionCostsError||'Private production cost storage is unavailable. Please refresh and try again.');await adminProductionCostsRequest('PUT',id,cleaned);}
      productionCosts=cleaned;productionCostsEditing=false;paintProductionCosts();
      toast(id?'Production costs saved and locked.':'Production costs will be saved when you save this new product.');
    }catch(error){toast(error.message||'Could not save production costs.',true);}
    finally{button.disabled=false;button.textContent='Done';}
  };
  $('#productionCostItems').addEventListener('input',e=>{
    const nameIndex=e.target.dataset.productionName,valueIndex=e.target.dataset.productionValue;
    if(nameIndex!==undefined)productionCosts[Number(nameIndex)].name=e.target.value;
    if(valueIndex!==undefined){productionCosts[Number(valueIndex)].cost=Math.max(0,Number(e.target.value)||0);updateProductionSummary();}
  });
  $('#productionCostItems').addEventListener('click',e=>{
    const button=e.target.closest('[data-production-remove]');if(!button)return;
    productionCosts.splice(Number(button.dataset.productionRemove),1);paintProductionCosts();
  });
  paintProductionCosts();
  const makeCombos=opts=>{if(!opts.length)return [];return opts.reduce((acc,opt)=>acc.flatMap(base=>opt.values.map(value=>({...base,[opt.name]:value}))),[{}]);};
  const optionIsMapped=(v,opts)=>opts.every(o=>o.name&&o.values.includes(String(v.options?.[o.name]??'')));
  let editingOptionRows=new Set();
  let expandedVariantRows=new Set();
  let groupByOption=optionRows[0]?.name||'';
  const renderVariants=()=>{
    const opts=optionRows.filter(o=>o.name.trim()&&o.values.length),combos=makeCombos(opts);
    if(!variantRows.length&&combos.length){
      variantRows=combos.map(o=>({id:uid(),options:o,price:Number($('#pp').value||p.price||0),salePrice:Number($('#pd').value||p.salePrice||0),stock:0,sku:'',barcode:''}));
    }else if(variantRows.length&&opts.length){
      const existing=new Set(variantRows.filter(v=>optionIsMapped(v,opts)).map(v=>JSON.stringify(opts.map(o=>String(v.options?.[o.name]??'')))));
      combos.forEach(o=>{const key=JSON.stringify(opts.map(x=>String(o[x.name]??'')));if(!existing.has(key)){variantRows.push({id:uid(),options:o,price:Number($('#pp').value||p.price||0),salePrice:0,stock:0,sku:'',barcode:''});existing.add(key);}});
    }
    if(!opts.some(o=>o.name===groupByOption))groupByOption=opts[0]?.name||'';
    $('#pricingPanel').hidden=opts.length>0;
    $('#inventoryPanel').hidden=opts.length>0;
    $('#variantOptions').innerHTML=optionRows.map((o,i)=>{
      const editing=editingOptionRows.has(i);
      return '<section class="shopify-option-card '+(editing?'is-editing':'')+'"><div class="shopify-option-heading"><span class="shopify-drag">⠿</span><div class="shopify-option-body">'+
        (editing?'<label>Option name</label><input class="shopify-option-name" data-opt-name="'+i+'" value="'+escAttr(o.name)+'" placeholder="e.g. Size, Color, Scent">':'<b>'+esc(o.name||'New option')+'</b>')+
        (editing?'<div class="shopify-option-values"><label>Option values</label><div class="shopify-value-chips">'+o.values.map((v,vi)=>'<span class="shopify-value-chip">'+esc(v)+'<button type="button" aria-label="Remove '+esc(v)+'" data-opt-value-remove="'+i+'" data-value-index="'+vi+'">×</button></span>').join('')+'</div><div class="shopify-add-value"><input data-opt-new-value="'+i+'" placeholder="Add a value"><button type="button" class="admin-view-store" data-opt-value-add="'+i+'">Add</button></div></div>':'<div class="shopify-option-summary">'+o.values.map(v=>'<span>'+esc(v)+'</span>').join('')+'</div>')+
        '</div><div class="shopify-option-actions">'+(editing?'<button type="button" class="admin-primary shopify-done" data-opt-done="'+i+'">Done</button>':'<button type="button" class="admin-view-store" data-opt-edit="'+i+'">Edit</button>')+'<button type="button" class="text-link danger-link" data-opt-remove="'+i+'">Delete</button></div></div></section>';
    }).join('');
    document.querySelectorAll('[data-opt-name]').forEach(el=>el.onchange=()=>{const row=optionRows[+el.dataset.optName],oldName=row.name,newName=el.value.trim();if(oldName!==newName){variantRows.forEach(v=>{if(v.options&&Object.prototype.hasOwnProperty.call(v.options,oldName)){v.options[newName]=v.options[oldName];delete v.options[oldName];}});row.name=newName;}renderVariants();});
    document.querySelectorAll('[data-opt-new-value]').forEach(el=>{const add=()=>{const i=+el.dataset.optNewValue,value=el.value.trim();if(!value)return;const row=optionRows[i];if(!row.values.some(v=>v.toLowerCase()===value.toLowerCase()))row.values.push(value);renderVariants();};el.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();add();}};});
    document.querySelectorAll('[data-opt-value-add]').forEach(b=>b.onclick=()=>{const input=document.querySelector('[data-opt-new-value="'+b.dataset.optValueAdd+'"]');const value=input?.value.trim();if(!value)return;const row=optionRows[+b.dataset.optValueAdd];if(!row.values.some(v=>v.toLowerCase()===value.toLowerCase()))row.values.push(value);renderVariants();});
    document.querySelectorAll('[data-opt-value-remove]').forEach(b=>b.onclick=()=>{const oi=+b.dataset.optValueRemove,vi=+b.dataset.valueIndex,row=optionRows[oi],removed=row.values[vi];row.values.splice(vi,1);variantRows=variantRows.filter(v=>String(v.options?.[row.name]??'')!==String(removed));renderVariants();});
    document.querySelectorAll('[data-opt-done]').forEach(b=>b.onclick=()=>{editingOptionRows.delete(+b.dataset.optDone);renderVariants();});
    document.querySelectorAll('[data-opt-edit]').forEach(b=>b.onclick=()=>{editingOptionRows.add(+b.dataset.optEdit);renderVariants();});
    document.querySelectorAll('[data-opt-remove]').forEach(el=>el.onclick=()=>{const index=+el.dataset.optRemove,removed=optionRows.splice(index,1)[0];variantRows.forEach(v=>{if(v.options)delete v.options[removed.name];});editingOptionRows=new Set([...editingOptionRows].filter(i=>i!==index).map(i=>i>index?i-1:i));renderVariants();});
    const groupValues=opts.find(o=>o.name===groupByOption)?.values||[];
    const grouped=groupByOption?[...groupValues.map(value=>({value,rows:variantRows.map((v,i)=>({v,i})).filter(x=>String(x.v.options?.[groupByOption]??'')===String(value))})).filter(g=>g.rows.length),{value:'Unassigned',rows:variantRows.map((v,i)=>({v,i})).filter(x=>!groupValues.includes(String(x.v.options?.[groupByOption]??'')))}].filter(g=>g.rows.length):[{value:'',rows:variantRows.map((v,i)=>({v,i}))}];
    const optionSelect=(v,oi,o,vi)=>'<select data-voption="'+vi+'" data-vo="'+oi+'" aria-label="'+esc(o.name)+'"><option value="">Choose '+esc(o.name)+'</option>'+o.values.map(x=>'<option value="'+esc(x)+'" '+(String(v.options?.[o.name]??'')===String(x)?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select>';
    const variantRow=({v,i})=>'<article class="shopify-variant-row"><div class="shopify-variant-main"><div class="variant-media-controls"><div class="shopify-variant-thumb variant-linked-photo">'+(v.image?'<img src="'+esc(v.image)+'" alt="Linked product photo">':'<span>No photo linked</span>')+'</div><button type="button" class="variant-choose-photo" data-vpick="'+i+'">Link existing photo</button>'+(v.image?'<button type="button" class="variant-unlink-photo" data-vunlink="'+i+'">Remove link</button>':'')+'</div><div class="shopify-variant-name"><b>'+esc(Object.values(v.options||{}).filter(Boolean).join(' / ')||'Choose options')+'</b><div class="shopify-variant-selects">'+opts.map((o,oi)=>optionSelect(v,oi,o,i)).join('')+'</div></div><label class="shopify-variant-price"><span>Price</span><input type="number" min="0" step="1" data-vfield="price" data-vi="'+i+'" value="'+Number(v.price??p.price??0)+'"></label><label class="shopify-variant-stock"><span>Available</span><input type="number" min="0" step="1" data-vfield="stock" data-vi="'+i+'" value="'+Number(v.stock||0)+'"></label><button type="button" class="shopify-variant-more" data-variant-details="'+i+'">'+(expandedVariantRows.has(i)?'Hide details':'Edit details')+'⌄</button><button type="button" class="text-link danger-link" data-vremove="'+i+'">Remove</button></div>'+(expandedVariantRows.has(i)?'<div class="shopify-variant-details"><label><span>Sale price (EGP)</span><input type="number" min="0" step="1" data-vfield="salePrice" data-vi="'+i+'" value="'+(Number(v.salePrice||0)||'')+'"></label><label><span>SKU</span><input data-vfield="sku" data-vi="'+i+'" value="'+esc(v.sku||'')+'" placeholder="SKU"></label><label><span>Barcode</span><input data-vfield="barcode" data-vi="'+i+'" value="'+esc(v.barcode||'')+'" placeholder="Barcode"></label></div>':'')+'</article>';
    $('#variantTable').innerHTML=opts.length?'<div class="shopify-variant-toolbar"><b>'+variantRows.length+' variants</b><label>Group by <select id="variantGroupBy">'+opts.map(o=>'<option value="'+esc(o.name)+'" '+(groupByOption===o.name?'selected':'')+'>'+esc(o.name)+'</option>').join('')+'</select></label></div><div class="shopify-variant-list">'+grouped.map(g=>(g.value?'<div class="shopify-variant-group-title">'+(g.value==='Unassigned'?'Needs option values':esc(groupByOption)+': '+esc(g.value))+'</div>':'')+g.rows.map(variantRow).join('')).join('')+'</div><button type="button" class="admin-view-store shopify-add-variant" id="addSingleVariant">＋ Add another variant</button>':'<p class="empty-note">Add an option and its values to create variants.</p>';
    $('#variantGroupBy')?.addEventListener('change',e=>{groupByOption=e.target.value;renderVariants();});
    document.querySelectorAll('[data-vfield]').forEach(el=>el.onchange=()=>{const v=variantRows[+el.dataset.vi],k=el.dataset.vfield;v[k]=['price','salePrice','stock'].includes(k)?Math.max(0,Number(el.value||0)):el.value.trim();});
    document.querySelectorAll('[data-voption]').forEach(el=>el.onchange=()=>{const v=variantRows[+el.dataset.voption],o=opts[+el.dataset.vo];v.options={...(v.options||{}),[o.name]:el.value};renderVariants();});
    // Variant photos are references to the product gallery; selecting one never uploads or copies a file.
    document.querySelectorAll('[data-vpick]').forEach(el=>el.onclick=()=>{
      const vi=+el.dataset.vpick;
      const choices=[...new Set(images.filter(Boolean))];
      if(!choices.length){toast('Upload product photos first, then link one to this variant.',true);return;}
      modal('<div class="media-picker-modal"><div class="editor-panel-title"><h3>Link an existing product photo</h3><button type="button" class="text-link" id="closeMediaPicker">Close</button></div><p class="editor-hint">This only links the selected photo. It does not upload or create another image.</p><div class="media-picker-grid">'+choices.map((src,ci)=>'<button type="button" class="media-picker-item" data-vpick-image="'+ci+'"><img src="'+esc(src)+'" alt=""><small>Product photo '+(ci+1)+'</small></button>').join('')+'</div></div>');
      $('#closeMediaPicker').onclick=closeModal;
      document.querySelectorAll('[data-vpick-image]').forEach(b=>b.onclick=()=>{variantRows[vi].image=choices[+b.dataset.vpickImage];closeModal();renderVariants();toast('Existing product photo linked. No new upload created.');});
    });
    document.querySelectorAll('[data-vunlink]').forEach(el=>el.onclick=()=>{variantRows[+el.dataset.vunlink].image='';renderVariants();});
    document.querySelectorAll('[data-vremove]').forEach(el=>el.onclick=()=>{variantRows.splice(+el.dataset.vremove,1);renderVariants();});
    document.querySelectorAll('[data-variant-details]').forEach(b=>b.onclick=()=>{const i=+b.dataset.variantDetails;expandedVariantRows.has(i)?expandedVariantRows.delete(i):expandedVariantRows.add(i);renderVariants();});
    $('#addSingleVariant')?.addEventListener('click',()=>{variantRows.push({id:uid(),options:{},price:Number($('#pp').value||p.price||0),salePrice:0,stock:0,sku:'',barcode:''});expandedVariantRows.add(variantRows.length-1);renderVariants();});
  };
  $('#addVariantOption').onclick=()=>{optionRows.push({name:'',values:[]});editingOptionRows.add(optionRows.length-1);renderVariants();};
  renderVariants();
  paint();$('#backProducts').onclick=()=>navigateAdmin('products');$('#cancelProduct').onclick=()=>navigateAdmin('products');
  const deleteButton=$('#deleteProduct');
  if(deleteButton)deleteButton.onclick=async()=>{
    const current=D.products.find(x=>String(x.id)===String(id));
    if(!current)return;
    if(!confirm('Delete “'+current.name+'” from your store? This removes it from the product catalog and collections. Past orders will remain unchanged.'))return;
    deleteButton.disabled=true;deleteButton.textContent='Deleting…';
    const removedIndex=D.products.indexOf(current);
    const collectionSnapshots=(D.catalogs||[]).map(c=>({collection:c,productIds:Array.isArray(c.productIds)?[...c.productIds]:null}));
    D.products.splice(removedIndex,1);
    (D.catalogs||[]).forEach(c=>{if(Array.isArray(c.productIds))c.productIds=c.productIds.filter(productId=>String(productId)!==String(id));});
    try{
      await save('Delete product '+current.name,true);
      if(productionCostsAvailable){try{await adminProductionCostsRequest('DELETE',id,[]);}catch(costError){toast('Product deleted, but its private cost record could not be cleaned up: '+costError.message,true);}}
      navigateAdmin('products');
    }catch(error){
      D.products.splice(Math.min(removedIndex,D.products.length),0,current);
      collectionSnapshots.forEach(snapshot=>{if(snapshot.productIds)snapshot.collection.productIds=snapshot.productIds;});
      productForm(id);
    }
  };
  let productHandleEdited=!!p.shopifyHandle;$('#pHandle').oninput=()=>{productHandleEdited=true;};$('#pn').oninput=()=>{refreshPreview();if(!productHandleEdited)$('#pHandle').value=$('#pn').value.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');};$('#pp').oninput=()=>{refreshPreview();updateProductionSummary();};$('#pd').oninput=()=>{refreshPreview();updateProductionSummary();};
  $('#pf').onchange=async e=>{const files=[...e.target.files];if(images.length+files.length>8){toast('You can add up to 8 product photos.',true);}for(const file of files.slice(0,8-images.length)){try{const path=await uploadImage(await resizeProductImage(file));images.push(path);paint();}catch(err){toast(err.message,true);break;}}e.target.value='';};
  $('#chooseProductMedia').onclick=()=>chooseMedia(path=>{if(images.length>=8){toast('You can add up to 8 product photos.',true);return;}images.push(path);paint();});
  $('#saveProduct').onclick=async()=>{const saveButton=$('#saveProduct');if(saveButton.disabled)return;saveButton.classList.remove('is-saved');saveButton.disabled=true;saveButton.textContent='Saving…';const name=$('#pn').value.trim(),enteredPrice=Number($('#pp').value);if(!name){toast('Product title is required.',true);saveButton.disabled=false;saveButton.textContent='Save';return;}const cleanOptions=optionRows.filter(o=>o.name.trim()&&o.values.length).map(o=>({name:o.name.trim(),values:[...new Set(o.values)]}));const cleanVariants=cleanOptions.length?variantRows:[];if(!cleanOptions.length&&!(enteredPrice>0)){toast('Enter a valid product price.',true);saveButton.disabled=false;saveButton.textContent='Save';return;}if(cleanOptions.length&&(!cleanVariants.length||cleanVariants.some(v=>!(Number(v.price)>0)||cleanOptions.some(o=>!o.values.includes(String(v.options?.[o.name]??'')))))){toast('Complete every variant: choose its option values and enter its own price.',true);saveButton.disabled=false;saveButton.textContent='Save';return;}const price=cleanOptions.length?Number(cleanVariants[0].price):enteredPrice;const shopifyHandle=$('#pHandle').value.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');if(!shopifyHandle){toast('Enter a URL handle for this product.',true);saveButton.disabled=false;saveButton.textContent='Save';return;}if(D.products.some(x=>x.id!==id&&(x.shopifyHandle||String(x.name||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))===shopifyHandle)){toast('This product URL handle is already used. Choose another.',true);saveButton.disabled=false;saveButton.textContent='Save';return;}const data={name,shopifyHandle,seoTitle:$('#pSeoTitle').value.trim(),seoDescription:$('#pSeoDescription').value.trim(),price,salePrice:cleanOptions.length?Number(cleanVariants[0].salePrice||0):Number($('#pd').value)||0,stock:cleanOptions.length?cleanVariants.reduce((n,v)=>n+Number(v.stock||0),0):Math.max(0,Math.floor(Number($('#ps').value)||0)),description:$('#pdesc').value.trim(),howToUse:$('#phow').value.trim(),tags:$('#ptags').value.trim(),images,visible:$('#pvStatus').value==='active',featured:$('#pfe').checked,options:cleanOptions,variants:cleanVariants};const cleanedProductionCosts=productionCosts.filter(x=>x.name.trim()||Number(x.cost)>0).map(x=>({name:x.name.trim(),cost:Math.max(0,Number(x.cost)||0)}));let savedId=id;if(id)Object.assign(p,data);else{savedId=uid();D.products.unshift({id:savedId,...data});}let productSaveComplete=false;save((id?'Update ':'Add ')+name,true).then(async()=>{const savedProduct=D.products.find(x=>String(x.id)===String(savedId));if(savedProduct&&(!id||JSON.stringify(inventoryItemsForProduct(savedProduct))!==initialInventorySnapshot))await adminInventoryRequest('PUT',inventoryItemsForProduct(savedProduct));if(cleanedProductionCosts.length||productionCostsAvailable){if(!productionCostsAvailable)throw Error(productionCostsError||'Private production cost storage is unavailable. Product details were saved, but production costs were not saved.');await adminProductionCostsRequest('PUT',savedId,cleanedProductionCosts);}const heading=$('.product-editor-head h2');if(heading)heading.textContent=name;productSaveComplete=true;saveButton.textContent='Saved';saveButton.classList.add('is-saved');}).catch(err=>toast(err.message||'Product or stock could not be saved.',true)).finally(()=>{const b=$('#saveProduct');if(b){b.disabled=false;if(!productSaveComplete){b.textContent='Save';b.classList.remove('is-saved');}}});};
  $('#view').addEventListener('input',()=>{const b=$('#saveProduct');if(b&&!b.disabled&&b.classList.contains('is-saved')){b.textContent='Save';b.classList.remove('is-saved');}});
  $('#view').addEventListener('change',()=>{const b=$('#saveProduct');if(b&&!b.disabled&&b.classList.contains('is-saved')){b.textContent='Save';b.classList.remove('is-saved');}});
}

function exportProductsExcel(){
  if(!window.XLSX){toast('Excel tools are still loading. Refresh and try again.',true);return;}
  const rows=[];
  D.products.forEach(p=>{
    const vars=p.variants?.length?p.variants:[{options:{},price:p.price,salePrice:p.salePrice,stock:p.stock,sku:p.sku||'',barcode:p.barcode||''}];
    vars.forEach(v=>rows.push({productId:p.id,name:p.name,description:p.description||'',collection:p.catalog||'',tags:p.tags||'',visible:p.visible?'Active':'Draft',featured:p.featured?'Yes':'No',image1:p.images?.[0]||'',image2:p.images?.[1]||'',image3:p.images?.[2]||'',price:v.price??p.price,salePrice:v.salePrice??p.salePrice??'',stock:v.stock??p.stock,sku:v.sku||'',barcode:v.barcode||'',variantImage:v.image||'',option1Name:p.options?.[0]?.name||'',option1Value:v.options?.[p.options?.[0]?.name]||'',option2Name:p.options?.[1]?.name||'',option2Value:v.options?.[p.options?.[1]?.name]||'',option3Name:p.options?.[2]?.name||'',option3Value:v.options?.[p.options?.[2]?.name]||''}));
  });
  const ws=XLSX.utils.json_to_sheet(rows),wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Products');XLSX.writeFile(wb,'dew-products.xlsx');
}
async function importProductsExcel(file){
  if(!file)return;
  if(!window.XLSX)throw new Error('Import tools are still loading. Refresh and try again.');
  const wb=XLSX.read(await file.arrayBuffer(),{type:'array',raw:true});
  const sheet=wb.Sheets[wb.SheetNames[0]],rows=XLSX.utils.sheet_to_json(sheet,{defval:'',raw:false});
  if(!rows.length)throw new Error('The spreadsheet is empty.');
  const norm=s=>String(s||'').trim().toLowerCase().replace(/[\s_-]+/g,' ');
  const headers=Object.keys(rows[0]),headerMap=new Map(headers.map(h=>[norm(h),h]));
  const col=(r,...names)=>{for(const n of names){const h=headerMap.get(norm(n));if(h!==undefined&&r[h]!==''&&r[h]!==null&&r[h]!==undefined)return r[h];}return '';};
  const isShopify=headerMap.has('handle')&&headerMap.has('title')&&(headerMap.has('variant price')||headerMap.has('body (html)'));
  const number=(v,fallback=0)=>{const n=Number(String(v??'').replace(/[, EGP$]/g,''));return Number.isFinite(n)?n:fallback;};
  const cleanHtml=v=>String(v||'').replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'').replace(/<\/(p|div|li|h[1-6])>/gi,'\n').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  const splitNames=v=>String(v||'').split(/[;,|]/).map(x=>x.trim()).filter(Boolean);
  const groups=new Map();
  if(isShopify){
    rows.forEach((r,i)=>{
      const handle=String(col(r,'Handle')||'').trim();
      const title=String(col(r,'Title')||'').trim();
      if(!handle&&!title)return;
      const key=handle||('title:'+title.toLowerCase());
      if(!groups.has(key)){
        const collectionValue=col(r,'Collection','Collections','Collection title','Collection name');
        const type=String(col(r,'Type')||'').trim();
        groups.set(key,{handle,name:title||handle,description:cleanHtml(col(r,'Body (HTML)','Body','Description')),tags:String(col(r,'Tags')||''),visible:!['false','0','draft','archived'].includes(String(col(r,'Published','Status')||'true').toLowerCase()),images:[],collectionNames:splitNames(collectionValue),type,variants:[],optionNames:[],featured:false});
      }
      const g=groups.get(key);
      const image=String(col(r,'Image Src','Image URL')||'').trim();
      if(image&&!g.images.includes(image))g.images.push(image);
      const variantPriceRaw=col(r,'Variant Price','Price');
      if(variantPriceRaw===''||variantPriceRaw===null||variantPriceRaw===undefined)return;
      const sale=number(variantPriceRaw,-1);
      if(sale<0)throw new Error('Invalid variant price on CSV row '+(i+2)+'.');
      const compareRaw=col(r,'Variant Compare At Price','Compare At Price');
      const compare=number(compareRaw,0);
      const opts={};
      for(let n=1;n<=3;n++){
        const on=String(col(r,'Option'+n+' Name')||'').trim(),ov=String(col(r,'Option'+n+' Value')||'').trim();
        if(on&&ov){opts[on]=ov;if(!g.optionNames.includes(on))g.optionNames.push(on);}
      }
      g.variants.push({id:uid(),options:opts,price:compare>sale?compare:sale,salePrice:compare>sale?sale:0,stock:Math.max(0,Math.floor(number(col(r,'Variant Inventory Qty','Inventory quantity'),0))),sku:String(col(r,'Variant SKU','SKU')||''),barcode:String(col(r,'Variant Barcode','Barcode')||''),image:String(col(r,'Variant Image','Image Src')||'')});
    });
  }else{
    const required=['name','price'];if(required.some(k=>!headerMap.has(k)))throw new Error('This CSV is not a Shopify export or a Dew template. Expected Shopify columns such as Handle, Title and Variant Price, or Dew columns name and price.');
    rows.forEach((r,i)=>{
      const name=String(col(r,'name')||'').trim(),price=number(col(r,'price'),-1);
      if(!name||price<0)throw new Error('Invalid product name or price on spreadsheet row '+(i+2)+'.');
      const key=String(col(r,'productId')||'').trim()||('new:'+name);
      if(!groups.has(key))groups.set(key,{id:String(col(r,'productId')||'').trim()||uid(),name,description:String(col(r,'description')||''),tags:String(col(r,'tags')||''),visible:String(col(r,'visible')||'Active').toLowerCase()!=='draft',featured:String(col(r,'featured')||'').toLowerCase()==='yes',images:[col(r,'image1'),col(r,'image2'),col(r,'image3')].map(String).filter(Boolean),collectionNames:splitNames(col(r,'collection')),variants:[],optionNames:[]});
      const g=groups.get(key),opts={};
      for(let n=1;n<=3;n++){const on=String(col(r,'option'+n+'Name')||'').trim(),ov=String(col(r,'option'+n+'Value')||'').trim();if(on&&ov){opts[on]=ov;if(!g.optionNames.includes(on))g.optionNames.push(on);}}
      g.variants.push({id:uid(),options:opts,price,salePrice:number(col(r,'salePrice'),0),stock:Math.max(0,Math.floor(number(col(r,'stock'),0))),sku:String(col(r,'sku')||''),barcode:String(col(r,'barcode')||''),image:String(col(r,'variantImage')||'')});
    });
  }
  if(!groups.size)throw new Error('No products were found in this file.');
  const incoming=[];
  for(const g of groups.values()){
    if(!g.variants.length)continue;
    const options=g.optionNames.map(name=>({name,values:[...new Set(g.variants.map(v=>v.options[name]).filter(Boolean))]}));
    const first=g.variants[0],existing=D.products.find(p=>(g.handle&&p.shopifyHandle===g.handle)||String(p.name||'').trim().toLowerCase()===String(g.name||'').trim().toLowerCase());
    const id=g.id||existing?.id||uid();
    const catalogNames=g.collectionNames;
    // Imports may contain either a collection name (Shopify CSV) or a Dew collection ID (Dew Excel export).
    // Only match collections that already exist in Admin. Never create collections during product import.
    const matchedCatalog=catalogNames.map(value=>D.catalogs.find(c=>String(c.id)===String(value).trim()||String(c.name||'').trim().toLowerCase()===String(value).trim().toLowerCase())).find(Boolean);
    const existingCatalogIsValid=existing?.catalog&&D.catalogs.some(c=>String(c.id)===String(existing.catalog));
    const catalog=matchedCatalog?.id||(existingCatalogIsValid?existing.catalog:'');
    incoming.push({id,name:g.name,shopifyHandle:g.handle||undefined,description:g.description||existing?.description||'',catalog,tags:g.tags||existing?.tags||'',visible:g.visible,featured:existing?.featured||g.featured||false,images:g.images.length?g.images:(existing?.images||[]),howToUse:existing?.howToUse||'',options,variants:g.variants,price:first.price,salePrice:first.salePrice,stock:g.variants.reduce((n,v)=>n+v.stock,0)});
  }
  if(!incoming.length)throw new Error('Products were found, but none had a valid variant price.');
  const collectionCount=D.catalogs.length;
  const preview=incoming.slice(0,8).map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+esc(catName(p.catalog))+'</td><td>'+egp(p.salePrice>0?p.salePrice:p.price)+'</td><td>'+p.variants.length+'</td></tr>').join('');
  const newCount=incoming.filter(p=>!D.products.some(x=>x.id===p.id||String(x.name||'').trim().toLowerCase()===p.name.trim().toLowerCase())).length;
  const updateCount=incoming.length-newCount;  const note='Imported collection values are matched only to collections already created in Dew Admin. Unknown collection names or IDs are ignored; importing products will never create new collections.';
  modal('<div class="shopify-page-head"><div><span class="admin-eyebrow">SHOPIFY CSV IMPORT</span><h2>Review products</h2><p>Check the products before saving them to your Dew store.</p></div></div><div class="shopify-metrics"><div><span>Products</span><b>'+incoming.length+'</b></div><div><span>New</span><b>'+newCount+'</b></div><div><span>Matching names to update</span><b>'+updateCount+'</b></div><div><span>Collections in store</span><b>'+D.catalogs.length+'</b></div></div>'+(note?'<p class="editor-hint">'+esc(note)+'</p>':'')+'<div class="admin-table-wrap"><table class="shopify-table"><thead><tr><th>Product</th><th>Collection</th><th>Price</th><th>Variants</th></tr></thead><tbody>'+preview+'</tbody></table></div>'+(incoming.length>8?'<p class="editor-hint">Showing the first 8 products. All '+incoming.length+' will be imported.</p>':'')+'<p class="editor-hint">Product descriptions, prices, variants, stock, SKUs, barcodes and image links will be imported. Existing products with matching names will be updated rather than duplicated.</p><div class="editor-head-actions" style="justify-content:flex-end;margin-top:18px"><button class="admin-view-store" id="cancelProductImport">Cancel</button><button class="admin-primary" id="confirmProductImport">Import '+incoming.length+' products</button></div>');  $('#cancelProductImport').onclick=closeModal;
  $('#confirmProductImport').onclick=async()=>{
    const btn=$('#confirmProductImport');btn.disabled=true;btn.textContent='Importing...';
    try{
      const byName=new Map(D.products.map(p=>[String(p.name||'').trim().toLowerCase(),p]));
      const merged=incoming.map(p=>{const old=byName.get(p.name.trim().toLowerCase());if(old){p.id=old.id;p.images=p.images.length?p.images:old.images;p.catalog=p.catalog||old.catalog;p.description=p.description||old.description;p.tags=p.tags||old.tags;p.featured=old.featured||p.featured;}return p;});
      const ids=new Set(merged.map(p=>p.id));D.products=[...D.products.filter(p=>!ids.has(p.id)),...merged];
      const importPublicData={...D,products:(D.products||[]).map(product=>{const {productionCosts,...safeProduct}=product;return safeProduct;})};const saved=await gh('PUT','contents/products.json',{message:'Import products from '+(isShopify?'Shopify CSV':'CSV/Excel'),content:enc(JSON.stringify(importPublicData,null,2)+'\n'),sha:SHA});
      SHA=saved.content.sha;
       const stockItems=merged.flatMap(inventoryItemsForProduct);await adminInventoryRequest('PUT',stockItems);
      closeModal();toast('Imported '+merged.length+' products successfully.');products();
    }catch(err){btn.disabled=false;btn.textContent='Try import again';toast(err.message,true);}
  };
}
function resizeProductImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const width = 1080, height = 1387;
      // Fill the portrait canvas edge-to-edge; crop excess from the longer dimension.
      const scale = Math.max(width / img.width, height / img.height);
      const drawWidth = Math.round(img.width * scale);
      const drawHeight = Math.round(img.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;      const context = canvas.getContext('2d', { alpha: false });
      context.fillStyle = '#f1f3ed';
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(img, Math.round((width - drawWidth) / 2), Math.round((height - drawHeight) / 2), drawWidth, drawHeight);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => {
        if (!blob) return reject(new Error('Could not optimize this product photo. Please try another image.'));
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not prepare the product photo.'));
        reader.readAsDataURL(blob);
      }, 'image/webp', 0.84);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this product photo.')); };
    img.src = url;
  });
}

function resize(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      canvas.toBlob(blob => {
        if (!blob) {
          reject(new Error('Could not optimize this image. Please try another photo.'));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not prepare the optimized image.'));
        reader.readAsDataURL(blob);
      }, 'image/webp', 0.78);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read image.'));
    };
    img.src = url;
  });
}

/* ---------- catalogs ---------- */
function collectionSlug(c) {
  return String(c.name||'collection').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'collection';
}
function collectionCustomerUrl(c) {
  return new URL('collection/'+encodeURIComponent(collectionSlug(c)),location.href).href;
}
function catalogs() {
  const rows=D.catalogs.map(c=>({...c,items:D.products.filter(p=>(c.productIds||[]).includes(p.id))}));
  $('#view').innerHTML=`
    <div class="shopify-page-head"><div><span class="admin-eyebrow">PRODUCT ORGANIZATION</span><h2>Collections</h2><p>Group products so customers can browse your store easily.</p></div><button class="admin-primary" id="newC">＋ Create collection</button></div>
    <div class="shopify-metrics"><div><span>Collections</span><b>${rows.length}</b></div><div><span>Products assigned</span><b>${D.catalogs.reduce((n,c)=>n+(c.productIds||[]).filter(id=>D.products.some(p=>p.id===id)).length,0)}</b></div><div><span>Unassigned products</span><b>${D.products.filter(p=>!D.catalogs.some(c=>(c.productIds||[]).includes(p.id))).length}</b></div></div>
    <div class="collection-grid">${rows.map(c=>{const cover=c.image||c.items.find(p=>p.images?.[0])?.images?.[0];return `<article class="collection-card"><div class="collection-cover">${cover?`<img src="${esc(cover)}" alt="">`:'<span>DEW</span>'}<span class="collection-count">${c.items.length} products</span></div><div class="collection-card-body"><div><h3>${esc(c.name)}</h3><p>${esc(c.description||'No description added')}</p></div><div class="collection-card-actions"><a class="text-link" href="${esc(collectionCustomerUrl(c))}" target="_blank" rel="noopener noreferrer">View collection ↗</a><button class="text-link" type="button" data-copy-c="${c.id}">Copy link</button><button class="text-link" data-e="${c.id}">Edit collection</button><button class="text-link danger-link" data-x="${c.id}">Delete</button></div></div></article>`;}).join('')||'<div class="admin-panel empty-note">No collections yet. Create your first collection to organize your products.</div>'}</div>`;
  $('#newC').onclick=()=>catForm();
  document.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>catForm(b.dataset.e));
  document.querySelectorAll('[data-copy-c]').forEach(b=>b.onclick=async()=>{const c=D.catalogs.find(x=>String(x.id)===String(b.dataset.copyC));if(!c)return;const link=collectionCustomerUrl(c);try{await navigator.clipboard.writeText(link);toast('Collection link copied.');}catch{const field=document.createElement('textarea');field.value=link;document.body.appendChild(field);field.select();const copied=document.execCommand('copy');field.remove();toast(copied?'Collection link copied.':'Copy this link: '+link,!copied);}});
  document.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>{const c=D.catalogs.find(x=>x.id===b.dataset.x);if(!c)return;if(confirm('Delete collection "'+c.name+'"? Products will stay in your store and will not be deleted.')){D.catalogs=D.catalogs.filter(x=>x!==c);render();save('Delete collection '+c.name);}});
}
function catForm(id) {
  const c=id?D.catalogs.find(x=>x.id===id):{name:'',description:'',image:'',desktopImage:'',mobileImage:''};if(!c)return;
  let image=c.image||'',desktopImage=c.desktopImage||'',mobileImage=c.mobileImage||'';
  const selected=new Set(c.productIds||D.products.filter(p=>p.catalog===c.id).map(p=>p.id));
  $('#view').innerHTML=`
    <div class="editor-breadcrumb"><button class="text-link" id="backCollections">← Collections</button><span>/</span><b>${id?'Edit collection':'New collection'}</b></div>
    <div class="shopify-page-head product-editor-head"><div><span class="admin-eyebrow">COLLECTIONS / ${id?'EDIT':'NEW'}</span><h2>${id?esc(c.name):'Create collection'}</h2><p>Arrange products into an easy-to-browse group.</p></div><div class="editor-head-actions"><button class="admin-view-store" id="cancelCollection">Discard</button><button class="admin-primary" id="saveCollection">Save</button></div></div>
    <div class="product-editor-layout collection-editor-layout"><div class="product-editor-main">
      <section class="editor-panel"><h3>Collection details</h3><div class="editor-field"><label>Title</label><input id="cn" value="${esc(c.name)}" placeholder="e.g. Lip Care"></div><div class="editor-field"><label>Description</label><textarea id="cd" rows="5" placeholder="Describe this collection">${esc(c.description||'')}</textarea></div></section>
      <section class="editor-panel"><h3>Collection images</h3><p class="editor-hint">Each collection has its own desktop and mobile banner. Upload a wide desktop image and a portrait mobile image; the storefront automatically displays the matching image on each device. The general image is kept as a fallback for older collections.</p><div class="editor-field"><label>Desktop image — recommended 2400 × 1000 px</label><div class="collection-editor-image" id="collectionDesktopPreview">${c.desktopImageRemoved?'<span>Desktop image removed</span>':desktopImage?'<img src="'+esc(desktopImage)+'" alt="">':image?'<img src="'+esc(image)+'" alt="">':'<span>Desktop preview</span>'}</div><label class="media-add">＋ Upload desktop image<input type="file" id="cfd" accept="image/*"></label><button type="button" class="text-link" data-media-collection="desktopImage" data-preview="#collectionDesktopPreview">Choose from Media Library</button><button type="button" class="text-link danger-link" id="removeDesktopImage" ${desktopImage||image?'':'disabled'}>Remove desktop image</button></div><div class="editor-field"><label>Mobile image — recommended 1080 × 1350 px</label><div class="collection-editor-image" id="collectionMobilePreview">${c.mobileImageRemoved?'<span>Mobile image removed</span>':mobileImage?'<img src="'+esc(mobileImage)+'" alt="">':image?'<img src="'+esc(image)+'" alt="">':'<span>Mobile preview</span>'}</div><label class="media-add">＋ Upload mobile image<input type="file" id="cfm" accept="image/*"></label><button type="button" class="text-link" data-media-collection="mobileImage" data-preview="#collectionMobilePreview">Choose from Media Library</button><button type="button" class="text-link danger-link" id="removeMobileImage" ${mobileImage||image?'':'disabled'}>Remove mobile image</button></div><div class="editor-field"><label>General image (fallback)</label><div class="collection-editor-image" id="collectionPreview">${image?'<img src="'+esc(image)+'" alt="">':'<span>DEW</span>'}</div><label class="media-add">＋ Upload general image<input type="file" id="cf" accept="image/*"></label><button type="button" class="text-link" data-media-collection="image" data-preview="#collectionPreview">Choose from Media Library</button><button type="button" class="text-link danger-link" id="removeCollectionImage" >Remove general image</button></div></section>
      <section class="editor-panel"><div class="editor-panel-title"><h3>Products</h3><span id="selectedProductCount">${selected.size} selected</span></div><div class="collection-product-picker">${D.products.map(p=>`<label class="collection-product-option"><input type="checkbox" data-collection-product="${esc(p.id)}" ${selected.has(p.id)?'checked':''}><span class="product-thumb">${p.images?.[0]?'<img src="'+esc(p.images[0])+'" alt="">':'DEW'}</span><span><b>${esc(p.name)}</b><small>${moneyLabelCat(p.price)} · ${Number(p.stock||0)} in stock</small></span></label>`).join('')||'<p class="editor-hint">Add products first, then assign them to this collection.</p>'}</div></section>
      <section class="editor-panel"><h3>Homepage display</h3><p class="editor-hint">Show this collection as a product-card section on your homepage. These settings affect only this collection.</p><label class="editor-check"><input type="checkbox" id="cShowOnHome" ${c.homepageSection?.show===true?'checked':''}> Show this collection on homepage</label><div class="editor-field"><label>Number of product cards</label><input type="number" id="cHomeLimit" min="1" max="24" step="1" value="${Math.max(1,Math.min(24,Number(c.homepageSection?.limit)||5))}"></div><label class="editor-check"><input type="checkbox" id="cHomeViewAll" ${c.homepageSection?.showViewAll!==false?'checked':''}> Show View All button</label><div class="editor-field"><label>View All button text</label><input id="cHomeButtonText" value="${esc(c.homepageSection?.viewAllText||('View all '+(c.name||'collection')))}" placeholder="e.g. View all Body Care"></div></section>
    </div><aside class="product-editor-side"><section class="editor-panel"><h3>Collection status</h3><span class="shopify-status is-live"><i></i>Available on storefront</span><p class="editor-hint">Collections are displayed in your store when linked from the homepage or navigation.</p></section><section class="editor-panel"><h3>Search preview</h3><div class="collection-search-preview"><b id="collectionPreviewTitle">${esc(c.name||'Collection title')}</b><p id="collectionPreviewDesc">${esc(c.description||'Collection description')}</p><small>DEW SKINCARE</small></div></section><section class="editor-panel"><div class="editor-panel-title"><h3>Homepage section preview</h3><span class="collection-preview-live">LIVE PREVIEW</span></div><p class="editor-hint">See how this collection will look on your homepage. Changes here are a preview until you press Save.</p><div id="collectionHomepagePreview" class="collection-home-preview"></div></section></aside></div>`;
  function moneyLabelCat(n){return 'EGP '+Number(n||0).toLocaleString('en-US');}
  const updateCount=()=>{$('#selectedProductCount').textContent=document.querySelectorAll('[data-collection-product]:checked').length+' selected';renderHomepagePreview();};
  const renderHomepagePreview=()=>{const name=$('#cn').value.trim()||'Collection title';const chosen=[...document.querySelectorAll('[data-collection-product]:checked')].map(el=>D.products.find(p=>p.id===el.dataset.collectionProduct)).filter(Boolean);const limit=Math.max(1,Math.min(24,Number($('#cHomeLimit').value)||5));const visible=chosen.slice(0,limit);const show=$('#cShowOnHome').checked;const showButton=$('#cHomeViewAll').checked;const button=$('#cHomeButtonText').value.trim()||'View all '+name;const frame=D.settings.homepage?.collectionFrame||{};const framed=frame.show!==false;const cards=visible.map(p=>'<article class="collection-home-preview-product">'+(p.images?.[0]?'<img src="'+esc(p.images[0])+'" alt="">':'<div class="collection-home-preview-image">DEW</div>')+'<b>'+esc(p.name)+'</b><span>EGP '+Number(p.price||0).toLocaleString('en-US')+'</span></article>').join('');const style='background:'+esc(frame.background||'#fffefa')+';border:'+Math.max(0,Math.min(8,Number(frame.borderWidth??1)))+'px solid '+esc(frame.borderColor||'#dce8e2')+';border-radius:'+Math.max(0,Math.min(48,Number(frame.radius??18)))+'px;padding:'+Math.max(8,Math.min(50,Number(frame.padding??30)))+'px;box-shadow:'+(frame.shadow===false?'none':'0 7px 20px rgba(18,58,41,.07)');$('#collectionHomepagePreview').innerHTML='<div class="collection-home-preview-device"><div class="collection-home-preview-brand">dew skincare</div><div class="collection-home-preview-frame '+(!framed?'is-unframed':'')+'" style="'+(framed?style:'')+'"><small>THE DEW EDIT</small><h4>'+esc(name)+'</h4>'+(show?'<div class="collection-home-preview-grid">'+(cards||'<div class="collection-home-preview-empty">Select products above to see them here.</div>')+'</div>':'<div class="collection-home-preview-hidden">This collection is currently hidden from the homepage.</div>')+(show&&showButton?'<div class="collection-home-preview-button">'+esc(button)+' ↗</div>':'')+'</div></div><small class="collection-home-preview-note">'+(show?'Showing '+visible.length+' of '+chosen.length+' selected products · '+(framed?'Frame enabled':'Frame disabled'):'Turn on “Show this collection on homepage” to display it.')+'</small>';};
  $('#backCollections').onclick=()=>{tab='catalogs';render();};$('#cancelCollection').onclick=()=>{tab='catalogs';render();};
  document.querySelectorAll('[data-collection-product]').forEach(el=>el.onchange=updateCount);
  ['cShowOnHome','cHomeLimit','cHomeViewAll','cHomeButtonText'].forEach(id=>{const el=$('#'+id);el?.addEventListener('input',renderHomepagePreview);el?.addEventListener('change',renderHomepagePreview);});
  $('#cn').oninput=()=>{$('#collectionPreviewTitle').textContent=$('#cn').value||'Collection title';renderHomepagePreview();};$('#cd').oninput=()=>$('#collectionPreviewDesc').textContent=$('#cd').value||'Collection description';
  const applyCollectionImage=(field,path,preview)=>{if(field==='image')image=path;else if(field==='desktopImage'){desktopImage=path;c.desktopImageRemoved=false;$('#removeDesktopImage').disabled=false;}else{mobileImage=path;c.mobileImageRemoved=false;$('#removeMobileImage').disabled=false;}$(preview).innerHTML='<img src="'+esc('https://dewskincaree.com/'+path)+'" alt="">';};
  const uploadCollectionImage=async(input,field,preview)=>{const file=input.files?.[0];if(!file)return;try{const path=await uploadImage(await resize(file));applyCollectionImage(field,path,preview);}catch(err){toast(err.message,true);}};
  document.querySelectorAll('[data-media-collection]').forEach(b=>b.onclick=()=>chooseMedia(path=>applyCollectionImage(b.dataset.mediaCollection,path,b.dataset.preview)));
  $('#cf').onchange=e=>uploadCollectionImage(e.target,'image','#collectionPreview');
  $('#removeCollectionImage').onclick=()=>{image='';$('#collectionPreview').innerHTML='<span>DEW</span>';$('#removeCollectionImage').disabled=true;if(!desktopImage){c.desktopImageRemoved=true;$('#collectionDesktopPreview').innerHTML='<span>Desktop image removed</span>';$('#removeDesktopImage').disabled=true;}if(!mobileImage){c.mobileImageRemoved=true;$('#collectionMobilePreview').innerHTML='<span>Mobile image removed</span>';$('#removeMobileImage').disabled=true;}};
  $('#cfd').onchange=e=>uploadCollectionImage(e.target,'desktopImage','#collectionDesktopPreview');
  $('#cfm').onchange=e=>uploadCollectionImage(e.target,'mobileImage','#collectionMobilePreview');
  $('#removeDesktopImage').onclick=()=>{desktopImage='';c.desktopImageRemoved=true;$('#collectionDesktopPreview').innerHTML='<span>Desktop image removed</span>';$('#removeDesktopImage').disabled=true;};
  $('#removeMobileImage').onclick=()=>{mobileImage='';c.mobileImageRemoved=true;$('#collectionMobilePreview').innerHTML='<span>Mobile image removed</span>';$('#removeMobileImage').disabled=true;};
  renderHomepagePreview();
  $('#saveCollection').onclick=()=>{const name=$('#cn').value.trim();if(!name){toast('Collection title is required.',true);return;}const chosen=[...document.querySelectorAll('[data-collection-product]:checked')].map(x=>x.dataset.collectionProduct);const homepageSection={show:$('#cShowOnHome').checked,limit:Math.max(1,Math.min(24,Number($('#cHomeLimit').value)||5)),showViewAll:$('#cHomeViewAll').checked,viewAllText:$('#cHomeButtonText').value.trim()||('View all '+name)};if(id){c.name=name;c.description=$('#cd').value.trim();c.image=image;c.desktopImage=desktopImage;c.mobileImage=mobileImage;c.desktopImageRemoved=!!c.desktopImageRemoved;c.mobileImageRemoved=!!c.mobileImageRemoved;c.productIds=chosen;c.homepageSection=homepageSection;}else D.catalogs.push({id:uid(),name,description:$('#cd').value.trim(),image,desktopImage,mobileImage,desktopImageRemoved:false,mobileImageRemoved:false,productIds:chosen,homepageSection});const saveButton=$('#saveCollection');saveButton.disabled=true;saveButton.textContent='Saving...';save('Save collection '+name,true).then(()=>{tab='catalogs';render();}).catch(()=>{saveButton.disabled=false;saveButton.textContent='Save';});};
}


function dewWhatsAppNumber(value){let digits=String(value||"").replace(/[^0-9]/g,"");if(digits.startsWith("0020"))digits="20"+digits.slice(4);else if(digits.startsWith("0"))digits="20"+digits.slice(1);else if(/^1[0125][0-9]{8}$/.test(digits))digits="20"+digits;return /^201[0125][0-9]{8}$/.test(digits)?digits:"";}
function dewOpenWhatsApp(phone, message) {
    const digits = dewWhatsAppNumber(phone);
    if (!digits) {
        toast("No valid WhatsApp number is available for this customer.", true);
        return;
    }
    const url = new URL("https://api.whatsapp.com/send");
    url.searchParams.set("phone", digits);
    url.searchParams.set("text", message);
    window.open(url.toString(), "_blank", "noopener,noreferrer");
}

function dewOrderWhatsApp(o){const c=o.customer||{},name=[c.first,c.last].filter(Boolean).join(" ")||"عميلتنا العزيزة";const lines=(Array.isArray(o.lines)?o.lines:[]).map(x=>"• "+(x.name||"منتج")+" × "+Number(x.qty||0)).join("\n")||"تفاصيل المنتجات غير متاحة";const address=[c.address,o.area].filter(Boolean).join("، ");const message="أهلاً "+name+" 💚\n\nشكراً لطلبك من DEW Skincare! ✨\n\nدي تفاصيل طلبك:\n🧾 رقم الطلب: "+(o.number||"—")+"\n\n🛍️ المنتجات:\n"+lines+"\n\n💰 إجمالي الطلب: "+egp(Number(o.total||0))+"\n📍 عنوان التوصيل: "+(address||"غير مسجل")+"\n\nعلشان نبدأ تجهيز طلبك، ياريت تردّي بكلمة تأكيد 💚\nلو محتاجة تعدّلي أي تفاصيل، ابعتي لنا قبل التأكيد.\n\nشكراً لاختيارك DEW Skincare 🌿";dewOpenWhatsApp(c.whatsapp||c.phone,message);}
async function bindWhatsAppRetryButtons(o,refresh) {
 document.querySelectorAll('[data-whatsapp-retry]').forEach(button=>button.onclick=async()=>{
  const kind=button.dataset.whatsappRetry;
  if(kind==='order'&&String(o.whatsappOrderError||'').includes('IDEMPOTENCY_OUTCOME_UNKNOWN')){
   const approved=window.confirm('OpenWA could not confirm whether the order message was sent. Check this customer chat first. If the message is NOT there, click OK to send it again; otherwise click Cancel to avoid a duplicate.');
   if(!approved)return;
  }
  button.disabled=true;button.textContent='Retrying…';
  try{
   const response=await fetch(ADMIN_API+'/api/admin/whatsapp/retry',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+adminToken()},body:JSON.stringify({orderNumber:o.number,kind})});
   const result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw Error(result.error||'Could not queue WhatsApp retry.');
   const rr=await fetch(ADMIN_API+'/api/orders',{headers:{Authorization:'Bearer '+adminToken()},cache:'no-store'}),data=await rr.json().catch(()=>({}));
   if(!rr.ok||!data.ok)throw Error(data.error||'Retry queued, but status could not be refreshed.');
   ordersList=data.orders||[];toast('WhatsApp message queued for retry.');if(typeof refresh==='function')refresh();
  }catch(error){button.disabled=false;button.textContent='Retry WhatsApp message';toast(error.message||'Could not retry WhatsApp message.',true);}
 });
}

function printCustomerOrder(o){
 const c=o.customer||{},lines=Array.isArray(o.lines)?o.lines:[];
 const money=v=>egp(Number(v||0));
 const customer=[c.first,c.last].filter(Boolean).join(' ')||'Guest customer';
 const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const selectedArea=String(o.areaName||((D?.settings?.deliveryAreas||[]).find(x=>String(x.id)===String(o.area))||{}).name||(/alex/i.test(String(o.area||''))?'Alexandria':/cairo|giza/i.test(String(o.area||''))?'Cairo & Giza':'')).trim();
 const rows=lines.map(l=>'<tr><td class="product-name">'+safe(l.name||'Product')+(l.variant?'<small>'+safe(l.variant)+'</small>':'')+'</td><td class="qty">'+Math.max(0,Number(l.qty||0))+'</td><td class="price">'+money(l.unit)+'</td><td class="item-total">'+money(l.total)+'</td></tr>').join('');
 const discount=Number(o.discount||0)+Number(o.shippingDiscount||0);
 const subtotal=Number.isFinite(Number(o.itemsTotal))?Number(o.itemsTotal):lines.reduce((n,l)=>n+Number(l.total||0),0);
 document.getElementById('dewOrderPrintSheet')?.remove();document.getElementById('dewOrderPrintStyles')?.remove();
 const style=document.createElement('style');style.id='dewOrderPrintStyles';
 style.textContent='body.dew-order-printing{overflow:hidden!important}#dewOrderPrintSheet{position:fixed;inset:0;z-index:2147483000;overflow:auto;background:#e9eeea;padding:16px;font:14px Arial,sans-serif;color:#203b32}#dewOrderPrintSheet .dew-print-toolbar{position:sticky;top:0;z-index:2;display:flex;gap:10px;justify-content:flex-end;max-width:800px;margin:0 auto 12px;padding:10px;background:#fff;border:1px solid #dce5de;border-radius:10px}#dewOrderPrintSheet button{border:0;border-radius:7px;padding:11px 16px;font-weight:700;cursor:pointer}#dewOrderPrintSheet .dew-print-action{background:#1c524e;color:#fff}#dewOrderPrintSheet .dew-print-close{background:#edf1ed;color:#203b32}#dewOrderPrintSheet .dew-print-hint{max-width:800px;margin:0 auto 10px;color:#53665d;font-size:12px;line-height:1.45}#dewOrderPrintSheet .dew-print-paper{box-sizing:border-box;width:100%;max-width:800px;margin:0 auto;background:#fff;padding:34px 40px;border-top:5px solid #1c524e;box-shadow:0 2px 16px #203b321a;color:#202b26}#dewOrderPrintSheet .receipt-header{text-align:center;padding:2px 0 17px;margin-bottom:20px;border-bottom:1px solid #cbd8ce}#dewOrderPrintSheet .receipt-logo{display:block;width:145px;max-width:48%;height:auto;margin:0 auto 10px}#dewOrderPrintSheet .receipt-order-number{display:inline-block;margin-top:2px;padding:6px 13px;border:1px solid #d7e1d9;border-radius:20px;background:#f7f9f6;font-size:10px;font-weight:700;letter-spacing:.12em;color:#65746b}#dewOrderPrintSheet .receipt-order-number strong{font-size:17px;color:#1c524e;margin-left:5px}#dewOrderPrintSheet .receipt-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px}#dewOrderPrintSheet .receipt-panel{padding:13px 15px;border:1px solid #dce5de;border-radius:5px;background:#fbfcfa;min-width:0}#dewOrderPrintSheet h2{font-size:12px;letter-spacing:.07em;text-transform:uppercase;color:#1c524e;margin:0 0 9px}#dewOrderPrintSheet .receipt-panel p{font-size:12px;line-height:1.45;margin:4px 0;color:#202b26;overflow-wrap:anywhere}#dewOrderPrintSheet .receipt-panel strong{color:#1c524e}#dewOrderPrintSheet .receipt-items-title{margin:0 0 8px}#dewOrderPrintSheet table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 16px;color:#202b26}#dewOrderPrintSheet th,#dewOrderPrintSheet td{padding:9px 8px;border-bottom:1px solid #e4e9e5;vertical-align:top;text-align:left}#dewOrderPrintSheet th{background:#edf3ee;color:#1c524e;font-size:10px;text-transform:uppercase;letter-spacing:.05em}#dewOrderPrintSheet td{font-size:12px;line-height:1.35}#dewOrderPrintSheet th:first-child,#dewOrderPrintSheet td:first-child{width:48%}#dewOrderPrintSheet th:nth-child(2),#dewOrderPrintSheet td:nth-child(2){width:10%;text-align:center}#dewOrderPrintSheet th:nth-child(3),#dewOrderPrintSheet td:nth-child(3){width:21%;text-align:right;white-space:nowrap}#dewOrderPrintSheet th:nth-child(4),#dewOrderPrintSheet td:nth-child(4){width:21%;text-align:right;white-space:nowrap}#dewOrderPrintSheet .product-name{font-weight:700;color:#202b26;overflow-wrap:anywhere}#dewOrderPrintSheet td small{display:block;margin-top:3px;color:#68766e;font-size:10px;font-weight:400}#dewOrderPrintSheet .totals{width:280px;max-width:100%;margin:0 0 0 auto;padding:11px 14px;background:#f5f8f4;border:1px solid #e0e8e1;border-radius:5px}#dewOrderPrintSheet .totals div{display:flex;justify-content:space-between;gap:18px;padding:5px 0;font-size:12px;color:#35453c}#dewOrderPrintSheet .totals b{font-weight:700;color:#202b26;white-space:nowrap}#dewOrderPrintSheet .totals .grand{border-top:1.5px solid #1c524e;margin-top:6px;padding-top:10px;font-size:18px;font-weight:700;color:#1c524e}#dewOrderPrintSheet .totals .grand span:last-child{color:#1c524e}#dewOrderPrintSheet .thanks{text-align:center;margin:20px 0 0;padding-top:12px;border-top:1px solid #e4e9e5;color:#1c524e;font-size:12px;font-weight:700}@media screen and (max-width:600px){#dewOrderPrintSheet{padding:8px}#dewOrderPrintSheet .dew-print-paper{padding:23px 17px}#dewOrderPrintSheet .receipt-grid{grid-template-columns:1fr;gap:8px}#dewOrderPrintSheet th,#dewOrderPrintSheet td{padding:8px 4px}#dewOrderPrintSheet th:first-child,#dewOrderPrintSheet td:first-child{width:43%}#dewOrderPrintSheet th:nth-child(2),#dewOrderPrintSheet td:nth-child(2){width:10%}#dewOrderPrintSheet th:nth-child(3),#dewOrderPrintSheet td:nth-child(3){width:23%}#dewOrderPrintSheet th:nth-child(4),#dewOrderPrintSheet td:nth-child(4){width:24%}}@media print{@page{size:A4 portrait;margin:0}html,body{width:210mm!important;margin:0!important;padding:0!important;background:#fff!important}body.dew-order-printing{overflow:visible!important}body.dew-order-printing>*:not(#dewOrderPrintSheet){display:none!important}#dewOrderPrintSheet{display:block!important;position:static!important;inset:auto!important;overflow:visible!important;width:210mm!important;margin:0!important;padding:0!important;background:#fff!important;color:#202b26!important;font:11px Arial,sans-serif!important}#dewOrderPrintSheet .dew-print-toolbar,#dewOrderPrintSheet .dew-print-hint{display:none!important}#dewOrderPrintSheet .dew-print-paper{box-sizing:border-box;width:210mm!important;max-width:none!important;margin:0!important;padding:12mm 13mm!important;box-shadow:none!important;background:#fff!important}#dewOrderPrintSheet .receipt-header{padding-bottom:11px;margin-bottom:13px}#dewOrderPrintSheet .receipt-logo{width:125px;margin-bottom:7px}#dewOrderPrintSheet .receipt-order-number{font-size:10px}#dewOrderPrintSheet .receipt-order-number strong{font-size:14px}#dewOrderPrintSheet .receipt-grid{grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px}#dewOrderPrintSheet .receipt-panel{padding:9px 11px;break-inside:avoid;page-break-inside:avoid}#dewOrderPrintSheet h2{font-size:10px;margin-bottom:6px}#dewOrderPrintSheet .receipt-panel p{font-size:10px;line-height:1.35;margin:3px 0}#dewOrderPrintSheet table{margin-bottom:12px}#dewOrderPrintSheet th,#dewOrderPrintSheet td{padding:7px 6px}#dewOrderPrintSheet th{font-size:9px}#dewOrderPrintSheet td{font-size:10px;line-height:1.25}#dewOrderPrintSheet td small{font-size:9px}#dewOrderPrintSheet .totals{width:255px;padding:8px 11px;break-inside:avoid;page-break-inside:avoid}#dewOrderPrintSheet .totals div{font-size:10px;padding:4px 0}#dewOrderPrintSheet .totals .grand{font-size:15px;padding-top:7px}#dewOrderPrintSheet .thanks{margin-top:14px;padding-top:9px;font-size:10px}#dewOrderPrintSheet tr{break-inside:avoid;page-break-inside:avoid}#dewOrderPrintSheet *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}}';
 document.head.appendChild(style);
 const sheet=document.createElement('div');sheet.id='dewOrderPrintSheet';
 sheet.innerHTML='<div class="dew-print-toolbar"><button type="button" class="dew-print-close" id="dewCloseOrderPrint">Back to order</button><button type="button" class="dew-print-action" id="dewRunOrderPrint">Print / Save PDF</button></div><p class="dew-print-hint">Print preview · A4 page · Compact layout designed to avoid extra blank pages</p><main class="dew-print-paper"><header class="receipt-header"><img class="receipt-logo" src="dew-logo.svg" alt="Dew logo"><div class="receipt-order-number">ORDER NUMBER <strong>'+safe(o.number||'Order')+'</strong></div></header><div class="receipt-grid"><section class="receipt-panel"><h2>Customer & delivery</h2><p><strong>'+safe(customer)+'</strong></p><p>'+safe(c.phone||'Phone not provided')+'</p><p>'+safe(c.address||'Address not provided')+'</p>'+(selectedArea?'<p><strong>Delivery area:</strong> '+safe(selectedArea)+'</p>':'')+'</section><section class="receipt-panel"><h2>Order information</h2><p><strong>Payment:</strong> '+safe(o.paymentStatus||'Unpaid (COD)')+'</p><p><strong>Fulfilment:</strong> '+safe(o.fulfillmentStatus||'Pending')+'</p>'+(o.promoCode?'<p><strong>Promo code:</strong> '+safe(o.promoCode)+'</p>':'')+'</section></div><h2 class="receipt-items-title">Items ordered</h2><table><thead><tr><th>Product</th><th>Qty</th><th>Unit price</th><th>Line total</th></tr></thead><tbody>'+(rows||'<tr><td colspan="4">No items recorded</td></tr>')+'</tbody></table><section class="totals"><div><span>Subtotal</span><b>'+money(subtotal)+'</b></div><div><span>Delivery</span><b>'+(Number(o.delivery||0)>0?money(o.delivery):'Free')+'</b></div>'+(discount>0?'<div><span>Discount</span><b>−'+money(discount)+'</b></div>':'')+'<div class="grand"><span>Order total</span><span>'+money(o.total)+'</span></div></section><p class="thanks">Thank you for your order</p></main>';
 document.body.appendChild(sheet);document.body.classList.add('dew-order-printing');
 const cleanup=()=>{document.body.classList.remove('dew-order-printing');sheet.remove();style.remove();};
 document.getElementById('dewCloseOrderPrint').onclick=cleanup;
 document.getElementById('dewRunOrderPrint').onclick=()=>window.print();
 window.addEventListener('afterprint',cleanup,{once:true});
}
function nativeOrders(){
 const money=v=>egp(Number(v||0));
 const dateText=v=>{const d=new Date(v||Date.now());return isNaN(d.getTime())?'—':d.toLocaleDateString([],{day:'numeric',month:'short',year:'numeric'});};
 const timeText=v=>{const d=new Date(v||Date.now());return isNaN(d.getTime())?'':d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});};
 const customerName=o=>[o.customer?.first,o.customer?.last].filter(Boolean).join(' ')||'Guest customer';
 const fulfillment=o=>o.fulfillmentStatus||'Pending',payment=o=>o.paymentStatus||'Unpaid (COD)';
 const fulfilled=o=>['Shipped','Delivered'].includes(fulfillment(o));
 const filters=['All','Unfulfilled','Paid','COD'];
 let filter='All',term='',expandedOrder=null;
 const isCancelled=o=>fulfillment(o)==='Cancelled'||['Canceled','Cancelled'].includes(o.confirmationStatus);
 const statusChip=(label,cls)=>'<span class="dew-mobile-order-badge '+cls+'">'+esc(label)+'</span>';
 function expandedMarkup(o,i){
  const c=o.customer||{},lines=Array.isArray(o.lines)?o.lines:[];
  const method=String(o.paymentMethod||'cod').toLowerCase()==='instapay'?'InstaPay':'Cash on delivery';
  const area=o.area||o.areaName||o.areaId||'Not specified';
  const address=c.address||'No delivery address supplied';
  const phone=c.phone||c.whatsapp||'';
  const items=lines.length?lines.map(line=>{
   const qty=Math.max(0,Number(line.qty)||0),unit=Math.max(0,Number(line.unit)||0);
   const total=Number.isFinite(Number(line.total))?Number(line.total):unit*qty;
   const product=(D?.products||[]).find(p=>String(p.id)===String(line.id));
   const variant=product?.variants?.find(v=>String(v.id)===String(line.variantId));
   const optionText=line.options&&Object.keys(line.options).length?Object.entries(line.options).map(([k,v])=>esc(k)+': '+esc(v)).join(' · '):'';
   return '<div class="dew-mobile-order-item"><div><b>'+esc(line.name||product?.name||'Product')+'</b><small>'+esc(optionText||line.variant||'')+'</small><small>'+qty+' × '+money(unit)+'</small></div><strong>'+money(total)+'</strong></div>';
  }).join(''):'<p class="dew-mobile-order-no-items">No item details were saved for this order.</p>';
  return '<div class="dew-mobile-order-expanded">'+
   '<div class="dew-mobile-order-meta-grid">'+
    '<div><small>DELIVERY METHOD</small><b>'+esc(area)+'</b></div>'+
    '<div><small>DELIVERY STATUS</small><b>'+esc(fulfillment(o))+'</b></div>'+
    '<div><small>PAYMENT METHOD</small><b>'+esc(method)+'</b></div>'+
    '<div><small>NOTE</small><b>'+esc(o.note||c.note||'—')+'</b></div>'+
   '</div>'+
   '<div class="dew-mobile-order-items-block"><small>ITEMS</small>'+items+'</div>'+
   orderFinancialBreakdown(o,money)+
   '<div class="dew-mobile-order-address"><span>⌖</span><div>'+esc(address)+(phone?'<small>'+esc(phone)+'</small>':'')+'</div></div>'+
   '<div class="dew-mobile-order-actions">'+
    (payment(o)==='Paid'?'': '<button type="button" data-native-paid="'+i+'">Mark as paid</button>')+
    (isCancelled(o)?'<button type="button" class="secondary" data-native-restore="'+i+'">Restore order</button>':'<button type="button" class="secondary" data-native-manage="'+i+'">Manage order</button>')+
   '</div>'+
   '<p class="dew-mobile-order-updated">'+(isCancelled(o)?'Cancelled order':'')+'</p>'+
  '</div>';
 }
 function renderList(){
  const all=ordersList.map((o,i)=>({o,i}));
  const matches=({o})=>{
   if(term&&![o.number,customerName(o),o.customer?.phone,o.customer?.note,o.area,o.areaName].join(' ').toLowerCase().includes(term))return false;
   if(filter==='Unfulfilled')return !fulfilled(o)&&!isCancelled(o);
   if(filter==='Paid')return payment(o)==='Paid';
   if(filter==='Unpaid')return payment(o)!=='Paid';
   if(filter==='COD')return String(o.paymentMethod||'cod').toLowerCase()!=='instapay';
   return true;
  };
  const rows=all.filter(matches);
  const unfulfilledCount=all.filter(({o})=>!fulfilled(o)&&!isCancelled(o)).length;
  const unpaidCount=all.filter(({o})=>payment(o)!=='Paid').length;
  const openTotal=all.reduce((sum,{o})=>sum+(isCancelled(o)||payment(o)==='Paid'?0:Number(o.total)||0),0);
  $('#view').innerHTML=
   '<section class="dew-mobile-orders">'+
    '<header class="dew-mobile-orders-heading"><div><p class="dew-mobile-orders-eyebrow">STORE MANAGEMENT</p><h2>Orders</h2></div><div class="dew-mobile-orders-brand"><button type="button" class="dew-mobile-refresh" id="dewOrdersRefresh" aria-label="Refresh orders">↻</button><b>DEW</b><small>'+all.length+' total orders</small></div></header>'+
    '<div class="dew-mobile-order-stats">'+
     '<button class="dew-mobile-order-stat '+(filter==='All'?'active':'')+'" data-native-filter="All"><span>All orders</span><b>'+all.length+'</b></button>'+
     '<button class="dew-mobile-order-stat '+(filter==='Unfulfilled'?'active':'')+'" data-native-filter="Unfulfilled"><span>Unfulfilled</span><b>'+unfulfilledCount+'</b></button>'+
     '<button class="dew-mobile-order-stat '+(filter==='Unpaid'?'active':'')+'" data-native-filter="Unpaid"><span>Unpaid</span><b>'+unpaidCount+'</b></button>'+
    '</div>'+
    '<div class="dew-mobile-order-search"><span>⌕</span><input id="dewNativeOrderSearch" type="search" value="'+esc(term)+'" placeholder="Search orders or customers">'+(term?'<button id="dewNativeSearchClear" aria-label="Clear search">×</button>':'')+'</div>'+
    '<div class="dew-mobile-order-tool-row"><button type="button" class="dew-mobile-order-export" id="dewNativeExportOrders">⇩ <span>Export CSV</span></button><div class="dew-mobile-order-open-total"><small>OPEN TOTAL</small><b>'+money(openTotal)+'</b></div></div>'+
    '<div class="dew-mobile-order-filters">'+filters.map(f=>'<button class="'+(filter===f?'active':'')+'" data-native-filter="'+f+'">'+(f==='COD'?'Cash on delivery':f)+'</button>').join('')+'</div>'+
    '<div class="dew-mobile-order-list-head"><b>Showing '+rows.length+' of '+all.length+'</b></div>'+
    '<div class="dew-mobile-order-list">'+
     (rows.length?rows.map(({o,i})=>{
      const c=o.customer||{},qty=Array.isArray(o.lines)?o.lines.reduce((n,l)=>n+Number(l.qty||0),0):0;
      const name=customerName(o),initial=(name.trim()[0]||'G').toUpperCase(),cancelled=isCancelled(o),expanded=expandedOrder===i;
      return '<article class="dew-mobile-order-card'+(cancelled?' is-cancelled':'')+(expanded?' is-expanded':'')+'">'+
       '<button type="button" class="dew-mobile-order-card-toggle" data-native-toggle="'+i+'" aria-expanded="'+expanded+'">'+
        '<span class="dew-mobile-order-card-top"><span class="dew-mobile-order-identity"><b class="dew-mobile-order-number">'+esc(o.number||'Order')+'</b><small>'+dateText(o.date)+' · '+timeText(o.date)+'</small></span><span class="dew-mobile-order-total">'+money(o.total)+' <i>'+ (expanded?'⌃':'⌄') +'</i></span></span>'+
        '<span class="dew-mobile-order-customer"><span class="dew-mobile-order-avatar">'+esc(initial)+'</span><b>'+esc(name)+'</b><small>'+qty+' '+(qty===1?'item':'items')+'</small></span>'+
        '<span class="dew-mobile-order-badges">'+statusChip(payment(o),payment(o)==='Paid'?'paid':'unpaid')+statusChip(fulfillment(o),cancelled?'cancelled':fulfilled(o)?'fulfilled':'pending')+(o.confirmationStatus?statusChip(o.confirmationStatus,['Canceled','Cancelled'].includes(o.confirmationStatus)?'cancelled':o.confirmationStatus==='Confirmed'?'confirmed':'unconfirmed'):'')+'</span>'+
       '</button>'+
       (expanded?expandedMarkup(o,i):'')+
      '</article>';
     }).join(''):'<div class="dew-mobile-order-empty"><b>No orders found</b><span>Try another search or filter.</span></div>')+
    '</div>'+
   '</section>';
  document.querySelectorAll('[data-native-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.nativeFilter;renderList();});
  document.querySelectorAll('[data-native-toggle]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.nativeToggle);expandedOrder=expandedOrder===i?null:i;renderList();});
  $('#dewNativeOrderSearch').oninput=e=>{term=e.target.value.trim().toLowerCase();renderList();const x=$('#dewNativeOrderSearch');x?.focus();x?.setSelectionRange(term.length,term.length);};
  $('#dewNativeSearchClear')?.addEventListener('click',()=>{term='';renderList();});
  document.querySelectorAll('[data-native-manage]').forEach(b=>b.onclick=()=>renderDetail(Number(b.dataset.nativeManage)));
  document.querySelectorAll('[data-native-paid]').forEach(b=>b.onclick=()=>updateInlineOrder(Number(b.dataset.nativePaid),{paymentStatus:'Paid'},'Payment marked as paid.'));
  document.querySelectorAll('[data-native-restore]').forEach(b=>b.onclick=()=>updateInlineOrder(Number(b.dataset.nativeRestore),{fulfillmentStatus:'Pending',confirmationStatus:'Not Yet'},'Order restored.'));
  $('#dewNativeExportOrders').onclick=()=>{
   const cell=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
   const csvRows=[['Order','Date','Customer','Total','Payment status','Fulfillment status','Items','Delivery method','Confirmation']];
   rows.forEach(({o})=>csvRows.push([o.number||'',dateText(o.date)+' '+timeText(o.date),customerName(o),Number(o.total||0),payment(o),fulfillment(o),(o.lines||[]).reduce((n,l)=>n+Number(l.qty||0),0),o.paymentMethod||'cod',o.confirmationStatus||'Not Yet']));
   const csv='\uFEFF'+csvRows.map(row=>row.map(cell).join(',')).join('\r\n');
   const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
   const link=document.createElement('a');link.href=url;link.download='dew-orders-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   toast('Exported '+rows.length+' '+(rows.length===1?'order':'orders')+'.');
  };
  $('#dewOrdersRefresh').onclick=async()=>{
   const b=$('#dewOrdersRefresh');if(!b)return;b.classList.add('loading');
   try{const response=await fetch(ADMIN_API+'/api/orders',{headers:{Authorization:'Bearer '+adminToken()}});const result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw Error(result.error||'Could not load orders.');ordersList=result.orders||[];expandedOrder=null;renderList();toast('Orders refreshed.');}
   catch(e){toast(e.message||'Could not refresh orders.',true);}
   finally{$('#dewOrdersRefresh')?.classList.remove('loading');}
  };
 }
 async function updateInlineOrder(i,changes,message){
  const o=ordersList[i];if(!o)return;
  const previous={};for(const key of Object.keys(changes))previous[key]=o[key];
  Object.assign(o,changes);
  try{await saveOrders('Update '+o.number,o);toast(message);renderList();}
  catch(e){Object.assign(o,previous);toast(e.message||'Could not update order.',true);renderList();}
 }
 function renderDetail(i){
  const o=ordersList[i];if(!o)return;
  openOrderPage(o.number);return;
  const money=value=>egp(Number(value||0));
  $('#view').innerHTML='<section class="dew-native-order-detail"><div class="dew-native-detail-nav"><button id="dewNativeBackOrders">‹ Orders</button><span>Order details</span></div>'+adminOrderDetailMarkup(o,money,'native')+'</section>';
  $('#dewNativeBackOrders').onclick=renderList;$('#dewNativeCloseOrder').onclick=renderList;$('#dewNativePrintOrder').onclick=()=>printCustomerOrder(o);
  $('#dewEditOrderItems').onclick=()=>openOrderItemsEditor(o,()=>renderDetail(i));
  $('#dewEditOrderSummary').onclick=()=>openOrderItemsEditor(o,()=>renderDetail(i));
  const waButton=document.createElement('button');waButton.type='button';waButton.className='dew-admin-order-secondary';waButton.textContent='WhatsApp';$('#dewNativePrintOrder').after(waButton);waButton.onclick=()=>dewOrderWhatsApp(o);
  bindWhatsAppRetryButtons(o,()=>{const latestIndex=ordersList.findIndex(x=>String(x.number)===String(o.number));if(latestIndex>=0)renderDetail(latestIndex);});
  const saveNativeExtra=async(fields,buttonId,message)=>{const previous={};for(const key of Object.keys(fields)){previous[key]=o[key];o[key]=fields[key];}const button=$(buttonId);if(button){button.disabled=true;button.textContent='Saving…';}try{await saveOrders('Update '+o.number,o);toast(message);renderDetail(i);}catch(e){for(const key of Object.keys(fields)){if(previous[key]===undefined)delete o[key];else o[key]=previous[key];}if(button){button.disabled=false;button.textContent='Save';}toast(e.message||'Could not save order.',true);}};
  $('#dewSaveDelivery').onclick=()=>saveNativeExtra({customer:{...(o.customer||{}),address:$('#dewOrderAddress').value.trim()},area:$('#dewOrderArea').value.trim()},'#dewSaveDelivery','Delivery details saved.');
  $('#dewSaveNativeOrder').onclick=async()=>{const previous={paymentStatus:o.paymentStatus,fulfillmentStatus:o.fulfillmentStatus,trackingNumber:o.trackingNumber,confirmationStatus:o.confirmationStatus,amountPaid:o.amountPaid,trackingCarrier:o.trackingCarrier,cancelReason:o.cancelReason};o.paymentStatus=$('#dewOrderPayment').value;o.fulfillmentStatus=$('#dewOrderFulfillment').value;o.trackingNumber=$('#dewOrderTracking').value.trim();o.confirmationStatus=$('#dewOrderConfirmation').value;o.amountPaid=Math.max(0,Number($('#dewOrderAmountPaid').value)||0);o.trackingCarrier=$('#dewOrderCarrier').value.trim();const b=$('#dewSaveNativeOrder');b.disabled=true;b.textContent='Saving…';try{await saveOrders('Update '+o.number,o);toast('Order updated.');renderDetail(i);}catch(e){Object.assign(o,previous);b.disabled=false;b.textContent='Save changes';toast(e.message||'Could not save order.',true);}};
  $('#saveNativeOrderNote').onclick=async()=>{const previous=o.note;o.note=$('#orderNote').value.trim();const b=$('#saveNativeOrderNote');b.disabled=true;b.textContent='Saving…';try{await saveOrders('Save note for '+o.number,o);toast('Order note saved.');renderDetail(i);}catch(e){o.note=previous;b.disabled=false;b.textContent='Save note';toast(e.message||'Could not save note.',true);}};
  $('#dewDeleteNativeOrder').onclick=()=>{if(!confirm('Delete this order record?'))return;fetch(ADMIN_API+'/api/orders/'+encodeURIComponent(o.number),{method:'DELETE',headers:{Authorization:'Bearer '+adminToken()}}).then(async r=>{const v=await r.json().catch(()=>({}));if(!r.ok||!v.ok)throw Error(v.error||'Could not delete order');ordersList.splice(i,1);toast('Order deleted.');renderList();}).catch(e=>toast(e.message,true));};
 }
 renderList();
}
function orders() {
  if (isNativeApp || isMobileAdmin()) { nativeOrders(); return; }
  const money = value => egp(Number(value || 0));
  const dateText = value => {
    const d = new Date(value || Date.now());
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString([], {day:'numeric',month:'short',year:'numeric'});
  };
  const timeText = value => {
    const d = new Date(value || Date.now());
    return isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
  };
  const customerName = o => [o.customer?.first,o.customer?.last].filter(Boolean).join(' ') || 'Guest customer';
  const fulfillment = o => o.fulfillmentStatus || 'Pending';
  const payment = o => o.paymentStatus || 'Unpaid (COD)';
  const isFulfilled = o => ['Shipped','Delivered'].includes(fulfillment(o));
  const badge = (value, kind) => '<span class="dew-order-badge '+kind+'">'+esc(value)+'</span>';
  const confirmationStatus = o => {
    const raw=o.confirmationStatus||'Not Yet';
    return raw==='Not confirmed'?'Not Yet':raw==='Cancelled'?'Canceled':raw;
  };
  const orderIsCancelled = o => fulfillment(o)==='Cancelled' || confirmationStatus(o)==='Canceled';

  $('#view').innerHTML = `
    <section class="dew-orders-page">
      <div class="dew-orders-heading">
        <div><p class="dew-orders-eyebrow">STORE MANAGEMENT</p><h2>Orders</h2><p class="dew-orders-subtitle">${ordersList.length} total orders</p></div>
      </div>
      <div class="dew-orders-stats">
        <button class="dew-order-stat active" data-order-filter="All"><span>All orders</span><b>${ordersList.length}</b></button>
        <button class="dew-order-stat" data-order-filter="Unfulfilled"><span>Unfulfilled</span><b>${ordersList.filter(o=>!isFulfilled(o)&&fulfillment(o)!=='Cancelled').length}</b></button>
        <button class="dew-order-stat" data-order-filter="Unpaid"><span>Unpaid</span><b>${ordersList.filter(o=>payment(o)!=='Paid').length}</b></button>
      </div>
      <div class="dew-orders-toolbar">
        <div class="dew-orders-search"><span>⌕</span><input id="dewOrderSearch" type="search" placeholder="Search orders or customers"></div>
        <button class="btn" type="button" id="dewExportOrders">Export CSV</button><div class="dew-orders-filters">
          <button class="active" data-order-filter="All">All</button>
          <button data-order-filter="Unfulfilled">Unfulfilled</button>
          <button data-order-filter="Paid">Paid</button>
          <button data-order-filter="COD">Cash on delivery</button>
        </div>
      </div>
      <div class="dew-orders-list" id="dewOrdersList">
        ${ordersList.length ? '' : '<div class="dew-orders-empty"><b>No orders yet</b><span>New orders from your storefront will appear here.</span></div>'}
      </div>
    </section>`;

  let activeFilter = 'All';
  const list = $('#dewOrdersList');
  function drawOrderCards(){
    const term = ($('#dewOrderSearch')?.value || '').trim().toLowerCase();
    const filtered = ordersList.map((o,idx)=>({o,idx})).filter(({o})=>{
      const text = [o.number,customerName(o),o.customer?.phone,o.area,o.areaName].join(' ').toLowerCase();
      if(term && !text.includes(term)) return false;
      if(activeFilter==='Unfulfilled') return !isFulfilled(o)&&fulfillment(o)!=='Cancelled';
      if(activeFilter==='Paid') return payment(o)==='Paid';
      if(activeFilter==='COD') return o.paymentMethod!=='instapay';
      return true;
    });
    const tableHead = '<div class="dew-order-table-head"><span>Order</span><span>Date</span><span>Customer</span><span>Total</span><span>Payment status</span><span>Fulfillment status</span><span>Items</span><span>Delivery status</span><span>Delivery method</span><span>Tags</span></div>';
    if(!filtered.length){
      list.innerHTML=tableHead+'<div class="dew-orders-empty"><b>No matching orders</b><span>Try another search or filter.</span></div>';
      return;
    }
    list.innerHTML=tableHead+filtered.map(({o,idx})=>{
      const itemCount=(Array.isArray(o.lines)?o.lines:[]).reduce((sum,line)=>sum+Number(line.qty||0),0);
      const confirmation=confirmationStatus(o);
      const orderStatus=fulfillment(o);
      const orderStatusLabel=orderStatus==='Pending'?'Unfulfilled':orderStatus;
      const orderStatusClass=['Shipped','Delivered'].includes(orderStatus)?'fulfilled':orderStatus==='Cancelled'?'cancelled':'pending';
      return `
      <article class="dew-order-card${orderIsCancelled(o)?' is-cancelled':''}" data-open-order="${idx}">
        <div class="dew-order-cell dew-order-number-cell"><b class="dew-order-number">${esc(o.number || 'Order')}</b></div>
        <div class="dew-order-cell dew-order-date-cell"><b class="dew-order-date">${dateText(o.date)}</b><small class="dew-order-time">${timeText(o.date)}</small></div>
        <div class="dew-order-customer"><div><b>${esc(customerName(o))}</b></div></div>
        <div class="dew-order-cell dew-order-total-cell"><b class="dew-order-total">${money(o.total)}</b></div>
        <div class="dew-order-cell dew-order-payment-cell"><div class="dew-order-badges">${badge(payment(o),payment(o)==='Paid'?'paid':'unpaid')}</div></div>
        <div class="dew-order-cell dew-order-confirmation-cell"><div class="dew-order-badges">${badge(orderStatusLabel,orderStatusClass)}</div></div>
        <div class="dew-order-cell dew-order-items-cell"><b>${itemCount} item${itemCount===1?'':'s'}</b></div>
        <div class="dew-order-cell dew-order-delivery-status-cell">${o.trackingNumber?'<span class="dew-order-tracking-tag">Tracking added</span>':''}</div>
        <div class="dew-order-cell dew-order-delivery-cell"><span class="dew-order-compact-value">${esc(o.area || o.areaName || o.areaId || '—')}</span></div>
        <div class="dew-order-cell dew-order-tags-cell">${confirmation==='Confirmed'?'<span class="dew-order-tag confirmed">confirmed <b>✓</b></span>':(confirmation==='Canceled'||orderStatus==='Cancelled')?'<span class="dew-order-tag cancelled">cancelled <b>✕</b></span>':''}</div>
      </article>`;
    }).join('');
    list.querySelectorAll('[data-open-order]').forEach(card=>card.onclick=()=>openOrder(Number(card.dataset.openOrder)));
  }
  drawOrderCards();
  $('#dewExportOrders').onclick=()=>{
    const csvCell=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
    const rows=[['Order','Date','Customer','Total','Payment status','Fulfillment status','Items','Delivery status','Delivery method','WhatsApp poll tag']];
    ordersList.forEach(o=>{
      const itemCount=(Array.isArray(o.lines)?o.lines:[]).reduce((sum,line)=>sum+Number(line.qty||0),0);
      const pollTag=confirmationStatus(o)==='Confirmed'?'confirmed':(confirmationStatus(o)==='Canceled'||fulfillment(o)==='Cancelled')?'cancelled':'';
      rows.push([o.number||'',dateText(o.date),customerName(o),Number(o.total||0),payment(o),fulfillment(o),itemCount,o.trackingNumber?'Tracking added':'',o.area||o.areaName||o.areaId||'',pollTag]);
    });
    const csv='\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='dew-orders-'+new Date().toISOString().slice(0,10)+'.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  $('#dewOrderSearch').oninput=drawOrderCards;
  document.querySelectorAll('[data-order-filter]').forEach(btn=>btn.onclick=()=>{
    activeFilter=btn.dataset.orderFilter;
    document.querySelectorAll('[data-order-filter]').forEach(b=>b.classList.toggle('active',b.dataset.orderFilter===activeFilter));
    drawOrderCards();
  });

  function openOrder(idx){
    const o=ordersList[idx];if(!o)return;
    openOrderPage(o.number);return;
    modal(adminOrderDetailMarkup(o,money,'desktop'));
    $('#dewPrintOrder').onclick=()=>printCustomerOrder(o);
    $('#dewEditOrderItems').onclick=()=>openOrderItemsEditor(o,()=>openOrder(ordersList.findIndex(x=>String(x.number)===String(o.number))));
    $('#dewEditOrderSummary').onclick=()=>openOrderSummaryEditor(o,()=>openOrder(ordersList.findIndex(x=>String(x.number)===String(o.number))));
    const waButton=document.createElement('button');waButton.type='button';waButton.className='btn';waButton.textContent='WhatsApp confirmation';$('#dewPrintOrder').after(waButton);waButton.onclick=()=>dewOrderWhatsApp(o);
    bindWhatsAppRetryButtons(o,()=>{closeModal();orders();});
    $('#saveOrderNote').onclick=async()=>{const previous=o.note;o.note=$('#orderNote').value.trim();const b=$('#saveOrderNote');b.disabled=true;b.textContent='Saving…';try{await saveOrders('Save note for '+o.number,o);closeModal();toast('Order note saved.');}catch(e){o.note=previous;b.disabled=false;b.textContent='Save note';toast(e.message||'Could not save note.',true);}};
    const saveExtraOrderFields=async(fields,buttonId,successMessage)=>{const previous={};for(const key of Object.keys(fields)){previous[key]=o[key];o[key]=fields[key];}const b=$(buttonId);if(b){b.disabled=true;b.textContent='Saving…';}try{await saveOrders('Update '+o.number,o);modal(adminOrderDetailMarkup(o,money,'desktop'));openOrder(ordersList.findIndex(x=>String(x.number)===String(o.number)));toast(successMessage);}catch(e){for(const key of Object.keys(fields)){if(previous[key]===undefined)delete o[key];else o[key]=previous[key];}if(b){b.disabled=false;b.textContent='Save';}toast(e.message||'Could not save order.',true);}};
    $('#dewSaveDelivery').onclick=()=>{const next={...(o.customer||{}),address:$('#dewOrderAddress').value.trim()};saveExtraOrderFields({customer:next,area:$('#dewOrderArea').value.trim()},'#dewSaveDelivery','Delivery details saved.');};
    $('#dewSaveOrderStatus').onclick=async()=>{const previous={paymentStatus:o.paymentStatus,fulfillmentStatus:o.fulfillmentStatus,trackingNumber:o.trackingNumber,confirmationStatus:o.confirmationStatus,amountPaid:o.amountPaid,trackingCarrier:o.trackingCarrier,cancelReason:o.cancelReason};o.paymentStatus=$('#dewOrderPayment').value;o.fulfillmentStatus=$('#dewOrderFulfillment').value;o.trackingNumber=$('#dewOrderTracking').value.trim();o.confirmationStatus=$('#dewOrderConfirmation').value;o.amountPaid=Math.max(0,Number($('#dewOrderAmountPaid').value)||0);o.trackingCarrier=$('#dewOrderCarrier').value.trim();const b=$('#dewSaveOrderStatus');b.disabled=true;b.textContent='Saving…';try{await saveOrders('Update '+o.number,o);closeModal();orders();toast('Order updated.');}catch(e){Object.assign(o,previous);b.disabled=false;b.textContent='Save order updates';toast(e.message||'Could not save order.',true);}};
    $('#mCloseBtn').onclick=closeModal;
    $('#dewDeleteOrder').onclick=()=>{if(!confirm('Delete this order record?'))return;fetch(ADMIN_API+'/api/orders/'+encodeURIComponent(o.number),{method:'DELETE',headers:{Authorization:'Bearer '+adminToken()}}).then(async response=>{const result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw Error(result.error||'Could not delete order');ordersList.splice(idx,1);closeModal();orders();toast('Order deleted.');}).catch(err=>toast(err.message,true));};
  }
}

/* ---------- discounts ---------- */
function discounts() {
  if(!D.discounts)D.discounts=[];
  const native=isNativeApp || isMobileAdmin();
  const active=D.discounts.filter(d=>d.active).length;
  const amount=d=>d.discountKind==='buy_x_get_y'?'Buy X get Y':d.discountKind==='free_shipping'||d.type==='free_shipping'?'Free shipping':(d.valueType||d.type)==='fixed'?egp(d.value)+' off':d.value+'% off';
  // Count only orders actually saved by checkout; use the same identifiers as backend usage-limit checks.
  const usedCount=d=>ordersList.filter(o=>(!!d.id&&String(o.discountInfo?.id||'')===String(d.id))||(!!d.code&&String(o.promoCode||'').toUpperCase()===String(d.code).toUpperCase())).length;
  let filter='All',term='';
  const filtered=()=>D.discounts.filter(d=>(filter==='All'||(filter==='Active'?!!d.active:!d.active))&&(!term||((d.title||'')+' '+(d.code||'')+' '+amount(d)).toLowerCase().includes(term)));
  $('#view').innerHTML=`<div class="shopify-page-head"><div><span class="admin-eyebrow">PROMOTIONS</span><h2>Discounts</h2><p>Create and manage offers for your customers.</p></div><button class="admin-primary" id="newDisc">＋ Create discount</button></div>
    <div class="shopify-metrics"><div><span>All discounts</span><b>${D.discounts.length}</b></div><div><span>Active</span><b>${active}</b></div><div><span>Inactive</span><b>${D.discounts.length-active}</b></div></div>
    ${native?`<div class="shopify-toolbar"><div class="shopify-search"><span>⌕</span><input id="discountSearch" type="search" placeholder="Search discount codes"></div><span class="shopify-muted" id="discountCount">${D.discounts.length} discounts</span></div><div class="dew-mobile-filter-row" id="discountFilters">${['All','Active','Inactive'].map(x=>`<button class="dew-mobile-filter ${x==='All'?'active':''}" data-discount-filter="${x}">${x}</button>`).join('')}</div><div class="dew-discount-list" id="dewDiscountList"></div>`:`<p class="note">Create Shopify-style promo codes for percentage discounts, fixed amounts, or free shipping.</p><div class="admin-panel table-panel"><div class="admin-table-wrap"><table class="discounts-mobile-table"><tr><th>Code</th><th>Type</th><th>Value</th><th>Min Spend</th><th>Times used</th><th>Status</th><th></th></tr>${D.discounts.map(d=>`<tr><td><b>${esc(d.method==='automatic'?(d.title||'Automatic discount'):(d.code||d.title||'—'))}</b></td><td>${d.discountKind==='buy_x_get_y'?'Buy X get Y':d.discountKind==='amount_off_order'?'Amount off order':d.discountKind==='amount_off_products'?'Amount off products':d.type==='free_shipping'?'Free shipping':d.type==='percentage'?'Percentage (%)':'Fixed amount (EGP)'}</td><td>${amount(d)}</td><td>${d.minSpend?egp(d.minSpend):'None'}</td><td><b>${usedCount(d)}</b></td><td><button class="pill ${d.active?'g':''}" data-toggledisc="${d.id}">${d.active?'Active':'Inactive'}</button></td><td><button class="btn small" data-editdisc="${d.id}">Edit</button> <button class="btn small ghost" data-deldisc="${d.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="7">No promo codes created yet.</td></tr>'}</table></div></div>`}`;
  $('#newDisc').onclick=()=>discTypePicker();
  const draw=()=>{const list=filtered(),el=$('#dewDiscountList');const count=$('#discountCount');if(count)count.textContent=list.length+' discounts';if(el)el.innerHTML=list.map(d=>`<article class="dew-discount-card"><div class="dew-discount-icon">％</div><div class="dew-discount-info"><b>${esc(d.method==='automatic'?(d.title||'Automatic discount'):(d.code||d.title||'—'))}</b><strong>${amount(d)}</strong><small>${d.minSpend?'Minimum spend '+egp(d.minSpend):'No minimum spend'}</small><small><b>${usedCount(d)}</b> ${usedCount(d)===1?'use':'uses'}</small><span class="dew-product-status ${d.active?'active':'draft'}">${d.active?'Active':'Inactive'}</span></div><div class="dew-discount-actions"><button data-editdisc="${d.id}">Edit</button><button data-toggledisc="${d.id}">${d.active?'Deactivate':'Activate'}</button><button class="danger" data-deldisc="${d.id}">Delete</button></div></article>`).join('')||'<div class="dew-mobile-empty">No matching discounts. Create a discount or change your search.</div>';};
  if(native){draw();$('#discountSearch').oninput=()=>{term=$('#discountSearch').value.trim().toLowerCase();draw();};document.querySelectorAll('[data-discount-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.discountFilter;document.querySelectorAll('[data-discount-filter]').forEach(x=>x.classList.toggle('active',x===b));draw();});}
  document.querySelectorAll('[data-editdisc]').forEach(b=>b.onclick=()=>discForm(b.dataset.editdisc));
  document.querySelectorAll('[data-toggledisc]').forEach(b=>b.onclick=()=>{const d=D.discounts.find(x=>x.id===b.dataset.toggledisc);d.active=!d.active;render();save('Toggle discount '+(d.code||d.title||d.id));});
  document.querySelectorAll('[data-deldisc]').forEach(b=>b.onclick=()=>{const d=D.discounts.find(x=>x.id===b.dataset.deldisc);if(confirm('Delete discount "'+(d.code||d.title||d.id)+'"?')){D.discounts=D.discounts.filter(x=>x!==d);render();save('Delete discount '+(d.code||d.title||d.id));}});
}
function discTypePicker() {
  const types=[
    ['amount_off_products','Amount off products','Discount specific products or collections of products','tag'],
    ['buy_x_get_y','Buy X get Y','Reward customers when they buy qualifying items','gift'],
    ['amount_off_order','Amount off order','Discount the total order amount','shopping-bag'],
    ['free_shipping','Free shipping','Offer free shipping on an order','truck']
  ];
  modal('<div class="dew-discount-picker"><header><div><span class="admin-eyebrow">DISCOUNTS</span><h2>Select discount type</h2></div><button type="button" class="dew-discount-close" id="discPickerClose" aria-label="Close">×</button></header><div class="dew-discount-type-list">'+types.map(([key,title,desc,icon])=>'<button type="button" class="dew-discount-type" data-disc-type="'+key+'"><span class="dew-discount-type-icon">'+({tag:'◇',gift:'♧','shopping-bag':'▱',truck:'♧'}[icon])+'</span><span><b>'+title+'</b><small>'+desc+'</small></span><span class="dew-discount-chevron">›</span></button>').join('')+'</div></div>');
  $('#modal').classList.add('dew-discount-modal');
  $('#discPickerClose').onclick=()=>{$('#modal').classList.remove('dew-discount-modal');closeModal();};
  document.querySelectorAll('[data-disc-type]').forEach(b=>b.onclick=()=>{const type=b.dataset.discType;$('#modal').classList.remove('dew-discount-modal');discForm(null,type);});
}
function discForm(id,type) {
  const old=id?D.discounts.find(x=>x.id===id):null;
  const d=old||{id:uid(),code:'',type:'percentage',value:10,minSpend:0,active:true};
  type=type||d.discountKind||(d.type==='free_shipping'?'free_shipping':d.scope==='order'?'amount_off_order':'amount_off_products');
  const titles={amount_off_products:'Amount off products',buy_x_get_y:'Buy X get Y',amount_off_order:'Amount off order',free_shipping:'Free shipping'};
  const isBuy=type==='buy_x_get_y',isShip=type==='free_shipping',isOrder=type==='amount_off_order';
  const products=D.products||[],collections=D.catalogs||[];
  const selectedProducts=isBuy?(d.buyProductIds||[]):(d.productIds||[]),selectedCollections=isBuy?(d.buyCollectionIds||[]):(d.collectionIds||[]);
  const productChecks=products.filter(p=>p.visible!==false).map(p=>'<label class="dew-disc-check"><input type="checkbox" name="discProduct" value="'+esc(p.id)+'" '+(selectedProducts.includes(p.id)?'checked':'')+'><span>'+esc(p.name)+'</span></label>').join('');
  const getProductChecks=products.filter(p=>p.visible!==false).map(p=>'<label class="dew-disc-check"><input type="checkbox" name="discGetProduct" value="'+esc(p.id)+'" '+((d.getProductIds||[]).includes(p.id)?'checked':'')+'><span>'+esc(p.name)+'</span></label>').join('');
  const collectionChecks=collections.map(c=>'<label class="dew-disc-check"><input type="checkbox" name="discCollection" value="'+esc(c.id)+'" '+(selectedCollections.includes(c.id)?'checked':'')+'><span>'+esc(c.name)+'</span></label>').join('');
  const valType=d.valueType||(d.type==='fixed'?'fixed':'percentage');
  const method=d.method||'code';
  const input=(label,id,value,attrs='')=>'<label class="dew-disc-field"><span>'+label+'</span><input id="'+id+'" value="'+esc(value??'')+'" '+attrs+'></label>';
  const section=(title,desc,body)=>'<section class="dew-disc-section"><div class="dew-disc-section-head"><h3>'+title+'</h3>'+(desc?'<p>'+desc+'</p>':'')+'</div>'+body+'</section>';
  const productScope=()=>'<div class="dew-disc-choice-row"><label><input type="radio" name="discScope" value="all" '+(!selectedProducts.length&&!selectedCollections.length?'checked':'')+'> All products</label><label><input type="radio" name="discScope" value="specific" '+(selectedProducts.length||selectedCollections.length?'checked':'')+'> Specific products or collections</label></div><div id="discSpecificItems" class="dew-disc-specific '+(selectedProducts.length||selectedCollections.length?'show':'')+'"><details open><summary>Products</summary><div class="dew-disc-check-grid">'+(productChecks||'<p>No products available.</p>')+'</div></details><details><summary>Collections</summary><div class="dew-disc-check-grid">'+(collectionChecks||'<p>No collections available.</p>')+'</div></details></div>';
  const codeSection=section('Method','Choose how customers receive this discount.','<div class="dew-disc-choice-row"><label><input type="radio" name="discMethod" value="code" '+(method==='code'?'checked':'')+'> Discount code</label><label><input type="radio" name="discMethod" value="automatic" '+(method==='automatic'?'checked':'')+'> Automatic discount</label></div><div id="discCodeWrap" class="'+(method==='automatic'?'dew-disc-hidden':'')+'">'+input('Discount code','dc',d.code||'','placeholder="e.g. DEW20" autocomplete="off"')+'<button type="button" class="dew-disc-generate" id="discGenerate">Generate random code</button></div><div id="discTitleWrap" class="'+(method==='code'?'dew-disc-hidden':'')+'">'+input('Title','discTitle',d.title||'','placeholder="e.g. Weekend offer"')+'</div>');
  let valueSection='';
  if(!isBuy&&!isShip)valueSection=section('Discount value','Set the amount customers save.','<div class="dew-disc-choice-row"><label><input type="radio" name="discValueType" value="percentage" '+(valType==='percentage'?'checked':'')+'> Percentage</label><label><input type="radio" name="discValueType" value="fixed" '+(valType==='fixed'?'checked':'')+'> Fixed amount (EGP)</label></div>'+input('Value','dv',d.value??10,'type="number" min="0" step="0.01"'));
  let appliesSection='';
  if(type==='amount_off_products')appliesSection=section('Applies to','Choose which products receive the discount.',productScope());

  if(isBuy)appliesSection=section('Customer buys','Set what customers need to purchase to qualify.','<div class="dew-disc-choice-row"><label><input type="radio" name="discBuyMode" value="quantity" '+((d.buyMode||'quantity')==='quantity'?'checked':'')+'> Minimum quantity</label><label><input type="radio" name="discBuyMode" value="amount" '+(d.buyMode==='amount'?'checked':'')+'> Minimum purchase amount</label></div><div id="discBuyQtyWrap" class="'+(d.buyMode==='amount'?'dew-disc-hidden':'')+'">'+input('Minimum quantity','discBuyQty',d.buyQuantity||1,'type="number" min="1"')+'</div><div id="discBuyAmountWrap" class="'+(d.buyMode==='amount'?'':'dew-disc-hidden')+'">'+input('Minimum purchase amount (EGP)','discBuyAmount',d.buyAmount||'','type="number" min="0"')+'</div>'+productScope()+'<hr><h4>Customer gets</h4><div class="dew-disc-grid-two">'+input('Quantity of items','discGetQty',d.getQuantity||1,'type="number" min="1"')+'<label class="dew-disc-field"><span>Discounted value</span><select id="discGetValue"><option value="free" '+((d.getValue||'free')==='free'?'selected':'')+'>Free</option><option value="percentage" '+(d.getValue==='percentage'?'selected':'')+'>Percentage off</option><option value="fixed" '+(d.getValue==='fixed'?'selected':'')+'>Amount off each (EGP)</option></select></label></div>'+input('Discount value','discGetAmount',d.getAmount||0,'type="number" min="0"')+'<h4>Customer gets products</h4><div class="dew-disc-check-grid">'+getProductChecks+'</div>');
  if(isShip)appliesSection=section('Shipping countries','Choose where free shipping applies.','<label class="dew-disc-choice"><input type="radio" name="discCountries" value="all" '+((d.countries||'all')==='all'?'checked':'')+'> All countries</label><label class="dew-disc-choice"><input type="radio" name="discCountries" value="selected" '+(d.countries==='selected'?'checked':'')+'> Selected countries (Egypt)</label><label class="dew-disc-field"><span>Exclude shipping rates over (EGP)</span><input id="discShipLimit" type="number" min="0" value="'+esc(d.shippingLimit||'')+'" placeholder="No limit"></label>');
  const minimumSection=!isBuy?section('Minimum purchase requirements','Optional conditions customers must meet.','<div class="dew-disc-choice-row"><label><input type="radio" name="discMinimum" value="none" '+(!d.minSpend&&!d.minQuantity?'checked':'')+'> No minimum requirements</label><label><input type="radio" name="discMinimum" value="amount" '+(d.minSpend?'checked':'')+'> Minimum purchase amount</label><label><input type="radio" name="discMinimum" value="quantity" '+(d.minQuantity?'checked':'')+'> Minimum quantity of items</label></div><div class="dew-disc-grid-two">'+input('Minimum amount (EGP)','dm',d.minSpend||'','type="number" min="0"')+input('Minimum quantity','discMinQty',d.minQuantity||'','type="number" min="1"')+'</div>'):'';
  const requirementSection=section('Eligibility','Who can use this discount?','<label class="dew-disc-choice"><input type="radio" name="discEligibility" value="all" '+(d.eligibility!=='first_time'?'checked':'')+'> All customers</label><label class="dew-disc-choice"><input type="radio" name="discEligibility" value="first_time" '+(d.eligibility==='first_time'?'checked':'')+'> First-time customers</label>');
  const usageSection=section('Usage limits','Control how often this discount can be used.','<label class="dew-disc-choice"><input type="checkbox" id="discLimitTotal" '+(d.usageLimit?'checked':'')+'> Limit number of times this discount can be used in total</label>'+input('Maximum uses','discUsageLimit',d.usageLimit||'','type="number" min="1"')+'<label class="dew-disc-choice"><input type="checkbox" id="discOnePerCustomer" '+(d.onePerCustomer?'checked':'')+'> Limit to one use per customer</label>'+(isBuy?'<label class="dew-disc-choice"><input type="checkbox" id="discMaxPerOrder" '+(d.maxUsesPerOrder?'checked':'')+'> Set a maximum number of uses per order</label>'+input('Maximum uses per order','discMaxUses',d.maxUsesPerOrder||'','type="number" min="1"'):''));
  const comboSection=section('Combinations','Choose whether this discount can be combined with other discounts.','<label class="dew-disc-choice"><input type="checkbox" id="discCombineProduct" '+(d.combineProduct?'checked':'')+'> Product discounts</label><label class="dew-disc-choice"><input type="checkbox" id="discCombineOrder" '+(d.combineOrder?'checked':'')+'> Order discounts</label><label class="dew-disc-choice"><input type="checkbox" id="discCombineShipping" '+(d.combineShipping?'checked':'')+'> Shipping discounts</label>');
  const datesSection=section('Active dates','Set when this discount starts and ends.','<div class="dew-disc-grid-two">'+input('Start date','discStart',d.startsAt||new Date().toISOString().slice(0,10),'type="date"')+input('Start time','discStartTime',d.startTime||'00:00','type="time"')+'</div><label class="dew-disc-choice"><input type="checkbox" id="discHasEnd" '+(d.endsAt?'checked':'')+'> Set end date</label><div id="discEndWrap" class="'+(d.endsAt?'':'dew-disc-hidden')+'"><div class="dew-disc-grid-two">'+input('End date','discEnd',d.endsAt||'','type="date"')+input('End time','discEndTime',d.endTime||'23:59','type="time"')+'</div></div>');
  $('#modal').classList.add('dew-discount-builder-modal');
  modal('<div class="dew-discount-builder"><header class="dew-disc-builder-head"><button type="button" id="discBack" class="dew-disc-back">← Discounts</button><div><span class="admin-eyebrow">CREATE DISCOUNT</span><h2>'+titles[type]+'</h2></div><button type="button" class="dew-discount-close" id="discClose">×</button></header><div class="dew-disc-builder-body"><div class="dew-disc-builder-main">'+codeSection+valueSection+appliesSection+minimumSection+requirementSection+usageSection+datesSection+'</div><aside class="dew-disc-summary"><h3>Summary</h3><p id="discSummaryTitle">'+titles[type]+'</p><div id="discSummaryText">'+(method==='code'?'Customers enter a discount code at checkout.':'Discount applies automatically when eligible.')+'</div><small>Review your settings before saving.</small></aside></div><footer class="dew-disc-builder-footer"><button type="button" class="admin-view-store" id="discCancel">Cancel</button><button type="button" class="admin-primary" id="dSave">Save discount</button></footer></div>');
  $('#discBack').onclick=()=>{ $('#modal').classList.remove('dew-discount-builder-modal');discTypePicker(); };
  $('#discClose').onclick=$('#discCancel').onclick=()=>{$('#modal').classList.remove('dew-discount-builder-modal');closeModal();};
  $('#discGenerate').onclick=()=>{$('#dc').value='DEW'+Math.random().toString(36).slice(2,8).toUpperCase();};
  document.querySelectorAll('input[name="discMethod"]').forEach(x=>x.onchange=()=>{$('#discCodeWrap').classList.toggle('dew-disc-hidden',x.value!=='code');$('#discTitleWrap').classList.toggle('dew-disc-hidden',x.value!=='automatic');});
  document.querySelectorAll('input[name="discScope"]').forEach(x=>x.onchange=()=>$('#discSpecificItems').classList.toggle('show',x.value==='specific'&&x.checked));
  document.querySelectorAll('input[name="discBuyMode"]').forEach(x=>x.onchange=()=>{if(x.checked){$('#discBuyQtyWrap').classList.toggle('dew-disc-hidden',x.value!=='quantity');$('#discBuyAmountWrap').classList.toggle('dew-disc-hidden',x.value!=='amount');}});
  $('#discHasEnd').onchange=()=>$('#discEndWrap').classList.toggle('dew-disc-hidden',!$('#discHasEnd').checked);
  const updateSummary=()=>{$('#discSummaryText').textContent=$('input[name="discMethod"]:checked')?.value==='automatic'?'Discount applies automatically when eligible.':'Customers enter '+($('#dc')?.value||'your code')+' at checkout.';};
  $('#dc')?.addEventListener('input',updateSummary);
  $('#dSave').onclick=()=>{
    const methodValue=$('input[name="discMethod"]:checked')?.value||'code';
    const code=(methodValue==='code'?$('#dc').value:$('#discTitle').value).trim().toUpperCase();
    if(methodValue==='code'&&!code){$('#dc').focus();toast('Enter a discount code.',true);return;}
    if(methodValue==='automatic'&&!$('#discTitle').value.trim()){toast('Enter a title for the automatic discount.',true);return;}
    if(methodValue==='automatic'&&D.discounts.some(x=>x.id!==d.id&&x.active&&x.method==='automatic')){toast('Only one automatic discount can be active at a time. Deactivate the existing automatic discount first.',true);return;}
    if(methodValue==='code'&&D.discounts.some(x=>x.id!==d.id&&String(x.code||'').toUpperCase()===code)){toast('This discount code already exists. Choose a different code.',true);$('#dc').focus();return;}
    const valueType=$('input[name="discValueType"]:checked')?.value||'percentage';
    const val=Number($('#dv')?.value||0);
    if(!isBuy&&!isShip&&(!(val>0)||valueType==='percentage'&&val>100)){toast('Enter a valid discount value.',true);return;}
    if(isBuy){const buyMode=$('input[name="discBuyMode"]:checked')?.value||'quantity';const buyQty=Number($('#discBuyQty').value)||0;const buyAmount=Number($('#discBuyAmount').value)||0;const getQty=Number($('#discGetQty').value)||0;const getValue=$('#discGetValue').value;const getAmount=Number($('#discGetAmount').value)||0;const getIds=[...document.querySelectorAll('input[name="discGetProduct"]:checked')].map(x=>x.value);if((buyMode==='quantity'&&buyQty<1)||(buyMode==='amount'&&buyAmount<=0)||getQty<1||!getIds.length||(getValue==='percentage'&&(getAmount<=0||getAmount>100))||(getValue==='fixed'&&getAmount<=0)){toast('Complete the Buy X Get Y requirements and select eligible reward products with a valid discount value.',true);return;}}
    const scope=$('input[name="discScope"]:checked')?.value||'all';
    const productIds=scope==='specific'?[...document.querySelectorAll('input[name="discProduct"]:checked')].map(x=>x.value):[];
    const collectionIds=scope==='specific'?[...document.querySelectorAll('input[name="discCollection"]:checked')].map(x=>x.value):[];
    if(type==='amount_off_products'&&scope==='specific'&&!productIds.length&&!collectionIds.length){toast('Select at least one product or collection.',true);return;}
    const minimum=$('input[name="discMinimum"]:checked')?.value||'none';
    const startDate=$('#discStart').value;
    const endDate=$('#discHasEnd').checked?$('#discEnd').value:'';
    if(endDate&&startDate&&endDate<startDate){toast('End date must be on or after the start date.',true);return;}
    if(endDate&&startDate===endDate&&($('#discEndTime').value||'23:59')<($('#discStartTime').value||'00:00')){toast('End time must be after the start time.',true);return;}
    if(minimum==='amount'&&Number($('#dm').value)<=0){toast('Enter a minimum purchase amount greater than zero.',true);return;}
    if(minimum==='quantity'&&Number($('#discMinQty').value)<1){toast('Enter a minimum quantity of at least 1.',true);return;}
    if($('#discLimitTotal').checked&&Number($('#discUsageLimit').value)<1){toast('Enter a total usage limit of at least 1.',true);return;}
    if(isBuy&&$('#discMaxPerOrder').checked&&Number($('#discMaxUses').value)<1){toast('Enter a maximum uses per order of at least 1.',true);return;}
    Object.assign(d,{discountKind:type,method:methodValue,code:methodValue==='code'?code:'',title:methodValue==='automatic'?$('#discTitle').value.trim():code,
      type:isShip?'free_shipping':valueType, value:isBuy?0:val, valueType, scope:isOrder?'order':type==='amount_off_products'?'products':type,
      productIds,collectionIds,buyProductIds:isBuy&&scope==='specific'?productIds:[],buyCollectionIds:isBuy&&scope==='specific'?collectionIds:[],minSpend:!isBuy&&minimum==='amount'?Number($('#dm').value)||0:0,minQuantity:!isBuy&&minimum==='quantity'?Number($('#discMinQty').value)||0:0,
      buyMode:isBuy?($('input[name="discBuyMode"]:checked')?.value||'quantity'):'quantity',buyQuantity:isBuy?Math.max(1,Number($('#discBuyQty').value)||1):0,buyAmount:isBuy?Number($('#discBuyAmount').value)||0:0,
      getQuantity:isBuy?Math.max(1,Number($('#discGetQty').value)||1):0,getValue:isBuy?$('#discGetValue').value:'',getAmount:isBuy?Number($('#discGetAmount').value)||0:0,getProductIds:isBuy?[...document.querySelectorAll('input[name="discGetProduct"]:checked')].map(x=>x.value):[],
      countries:isShip?($('input[name="discCountries"]:checked')?.value||'all'):'all',shippingLimit:isShip?Number($('#discShipLimit').value)||0:0,
      eligibility:$('input[name="discEligibility"]:checked')?.value||'all',usageLimit:$('#discLimitTotal').checked?Math.max(1,Number($('#discUsageLimit').value)||1):0,
      onePerCustomer:$('#discOnePerCustomer').checked,maxUsesPerOrder:isBuy&&$('#discMaxPerOrder').checked?Math.max(1,Number($('#discMaxUses').value)||1):0,
      combineProduct:false,combineOrder:false,combineShipping:false,
      startsAt:startDate,startTime:$('#discStartTime').value,endsAt:endDate,endTime:endDate?$('#discEndTime').value:'',active:true,updatedAt:new Date().toISOString()});
    if(!id){d.createdAt=new Date().toISOString();D.discounts.push(d);}
    $('#modal').classList.remove('dew-discount-builder-modal');closeModal();render();save((id?'Update':'Create')+' discount '+(d.code||d.title));
  };
}
/* ---------- store settings ---------- */

/* ---------- customer Offer popup settings ---------- */
function offer(){
 const s=D.settings||(D.settings={});
 const o=s.offer||(s.offer={show:false,active:false,startDate:'',endDate:'',title:'A little treat from Dew',message:'Enjoy a special offer on your next order.',type:'promo_code',promoCode:'',automaticDiscountId:''});
 const autoDiscounts=(D.discounts||[]).filter(d=>d.method==='automatic'&&d.discountKind==='buy_x_get_y');
 const codeDiscounts=(D.discounts||[]).filter(d=>d.method==='code'&&String(d.code||'').trim());
 const field=(label,id,value,type='text',hint='')=>'<label class="dew-offer-admin-field"><span>'+label+'</span><input id="'+id+'" type="'+type+'" value="'+esc(value||'')+'">'+(hint?'<small>'+hint+'</small>':'')+'</label>';
 $('#view').innerHTML='<div class="shopify-page-head"><div><span class="admin-eyebrow">CUSTOMER EXPERIENCE</span><h2>Offer</h2><p>Choose when customers see your offer and what they receive.</p></div><span class="dew-offer-admin-logo"><img src="dew-logo.svg" alt="Dew Skincare"></span></div>'+
 '<div class="dew-offer-admin-layout"><section class="editor-panel dew-offer-admin-panel"><div class="dew-offer-admin-heading"><span class="dew-offer-admin-icon">✦</span><div><h3>Offer visibility</h3><p>Control whether the popup appears on the storefront.</p></div></div>'+
 '<label class="dew-offer-admin-toggle"><input id="offerShow" type="checkbox" '+(o.show?'checked':'')+'><span><b>Show offer to customers</b><small>Turn this off to hide the popup without deleting its settings.</small></span></label>'+
 '<label class="dew-offer-admin-toggle"><input id="offerActive" type="checkbox" '+(o.active?'checked':'')+'><span><b>Offer is active</b><small>The offer must be active and visible to appear.</small></span></label>'+
 '<div class="dew-offer-admin-date-grid">'+field('Start date','offerStart',o.startDate,'date','Leave empty to start immediately.')+field('End date','offerEnd',o.endDate,'date','Leave empty for no end date.')+'</div></section>'+
 '<section class="editor-panel dew-offer-admin-panel"><div class="dew-offer-admin-heading"><span class="dew-offer-admin-icon">✎</span><div><h3>Offer content</h3><p>Keep your message short and inviting.</p></div></div>'+
 field('Popup title','offerTitle',o.title)+
 '<label class="dew-offer-admin-field"><span>Message shown to customers</span><textarea id="offerMessage" rows="3">'+esc(o.message||'')+'</textarea></label>'+
 '<label class="dew-offer-admin-field"><span>Offer type</span><select id="offerType"><option value="promo_code" '+((o.type||'promo_code')==='promo_code'?'selected':'')+'>Promo code (customer copies it)</option><option value="automatic" '+(o.type==='automatic'?'selected':'')+'>Automatic discount</option></select></label>'+
 '<div id="offerPromoFields" '+(o.type==='automatic'?'hidden':'')+'><label class="dew-offer-admin-field"><span>Choose an existing discount code</span><select id="offerCodeDiscount"><option value="">Select a discount code</option>'+codeDiscounts.map(d=>'<option value="'+esc(d.id)+'" '+(String(d.id)===String(o.promoDiscountId)?'selected':'')+'>'+esc(d.code)+' · '+(d.active?'Active':'Inactive')+'</option>').join('')+'</select><small>Create and manage discount codes in Discounts. Only saved discount codes appear here.</small></label></div>'+
 '<div id="offerAutomaticFields" '+(o.type!=='automatic'?'hidden':'')+'><label class="dew-offer-admin-field"><span>Choose an automatic discount</span><select id="offerDiscount"><option value="">Select an automatic discount</option>'+autoDiscounts.map(d=>'<option value="'+esc(d.id)+'" '+(String(d.id)===String(o.automaticDiscountId)?'selected':'')+'>'+esc(d.title||d.code||'Automatic discount')+' · '+(d.active?'Active':'Inactive')+'</option>').join('')+'</select><small>Manage discount rules and dates in Discounts. This selected automatic discount is used while the Offer is active.</small></label></div></section>'+
 '<section class="editor-panel dew-offer-admin-preview"><span class="admin-eyebrow">CUSTOMER PREVIEW</span><div class="dew-offer-preview-card"><img src="dew-logo.svg" alt="Dew Skincare"><span>A LITTLE DEW FOR YOU</span><h3 id="offerPreviewTitle">'+esc(o.title||'A little treat from Dew')+'</h3><p id="offerPreviewMessage">'+esc(o.message||'Enjoy a special offer on your next order.')+'</p><div class="dew-offer-preview-note" id="offerPreviewType">'+(o.type==='automatic'?'✓ Applied automatically at checkout':'Promo code: '+esc((codeDiscounts.find(d=>String(d.id)===String(o.promoDiscountId))||{}).code||o.promoCode||'Select a code'))+'</div><small>Popup appears once per customer per day.</small></div><p class="note">Customers can always close the popup or choose Skip.</p></section></div>'+
 '<div class="dew-offer-admin-savebar"><button class="admin-primary" id="saveOffer">Save Offer</button><span class="note">Changes are published to your storefront when saved.</span></div>';
 const sync=()=>{const automatic=$('#offerType').value==='automatic';$('#offerPromoFields').hidden=automatic;$('#offerAutomaticFields').hidden=!automatic;$('#offerPreviewTitle').textContent=$('#offerTitle').value||'A little treat from Dew';$('#offerPreviewMessage').textContent=$('#offerMessage').value||'';$('#offerPreviewType').textContent=automatic?'✓ Applied automatically at checkout':'Promo code: '+((codeDiscounts.find(d=>String(d.id)===$('#offerCodeDiscount').value)||{}).code||'Select a code');};
 $('#offerType').onchange=sync;$('#offerCodeDiscount').onchange=sync;$('#offerTitle').oninput=sync;$('#offerMessage').oninput=sync;
 $('#saveOffer').onclick=async()=>{
  const start=$('#offerStart').value,end=$('#offerEnd').value;if(start&&end&&end<start){toast('The end date must be on or after the start date.',true);return;}
  const type=$('#offerType').value,discountId=$('#offerDiscount')?.value||'',promoDiscountId=$('#offerCodeDiscount')?.value||'';
  if(type==='promo_code'&&!promoDiscountId){toast('Choose an existing discount code first.',true);return;}
  if(type==='promo_code'&&!codeDiscounts.some(d=>String(d.id)===String(promoDiscountId))){toast('The selected discount code is no longer available.',true);return;}
  if(type==='automatic'&&!discountId){toast('Choose an automatic discount first.',true);return;}
  if(type==='automatic'&&!autoDiscounts.some(d=>String(d.id)===String(discountId))){toast('The selected automatic discount is no longer available.',true);return;}
  const selectedCode=codeDiscounts.find(d=>String(d.id)===String(promoDiscountId));
  s.offer={show:$('#offerShow').checked,active:$('#offerActive').checked,startDate:start,endDate:end,title:$('#offerTitle').value.trim(),message:$('#offerMessage').value.trim(),type,promoCode:type==='promo_code'?String(selectedCode?.code||'').trim().toUpperCase():'',promoDiscountId:type==='promo_code'?promoDiscountId:'',automaticDiscountId:type==='automatic'?discountId:''};
  try{await save('Update customer Offer settings',true);toast('Offer settings saved.');}catch{}
 };
}

function store() {
  const s = D.settings;
  if (s.instapayEnabled === undefined) s.instapayEnabled = true;
  if (s.codEnabled === undefined) s.codEnabled = true;
  if (s.instapayNumber === undefined) s.instapayNumber = '';
  if (s.instapayName === undefined) s.instapayName = '';
  if (s.instapayInstructions === undefined) s.instapayInstructions = '';
  if (!Array.isArray(s.deliveryAreas)) s.deliveryAreas = [
    {id:'cairo-giza',name:'Cairo & Giza',fee:Number(s.deliveryCairo ?? 85),enabled:true},
    {id:'alexandria',name:'Alexandria',fee:Number(s.deliveryAlex ?? 90),enabled:true}
  ];
  if (s.instagramUrl === undefined) s.instagramUrl = '';
  if (s.facebookUrl === undefined) s.facebookUrl = '';
  if (!s.socialSharingImage) s.socialSharingImage = s.homepage?.hero?.image || 'images/1794398816986-2fc3d035.webp';
  const f = (k, label, type = 'text') => `<div><label>${label}</label><input id="s_${k}" type="${type}" value="${esc(s[k])}"></div>`;
  $('#view').innerHTML = `<h2>Store settings</h2><div class="box"><div class="form-grid">
    ${f('storeName', 'Store name')}${f('tagline', 'Tagline')}
    <div class="full"><h3>Social sharing image</h3><p class="muted">This is the large photo shown when someone shares dewskincaree.com on WhatsApp, Facebook, or other apps. Use a landscape image exactly 1200 × 630 px (Shopify standard).</p><div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><img id="socialSharingPreview" src="${esc(new URL(s.socialSharingImage,location.origin+'/').href)}" alt="Social sharing preview" style="width:min(100%,360px);aspect-ratio:1200/630;object-fit:cover;border:1px solid #ddd;border-radius:8px"><div><input id="s_socialSharingImage" type="hidden" value="${esc(s.socialSharingImage)}"><button type="button" class="btn small" id="chooseSocialSharingImage">Choose / upload image</button><p class="muted">Choose an image from Media Library. You can upload a new one there first.</p></div></div></div>
    ${f('heroTitle', 'Hero headline')}${f('heroText', 'Hero paragraph')}
    ${f('welcomeLine', 'Welcome screen headline')}${f('welcomeNote', 'Welcome screen note')}
    ${f('whatsapp', 'WhatsApp number (with country code)')}${f('phone', 'Phone')}
    ${f('email', 'Email')}${f('instagramUrl', 'Instagram profile URL')}${f('facebookUrl', 'Facebook page URL')}
    ${f('minOrder', 'Minimum order (EGP)', 'number')}${f('deliveryNote', 'Delivery note')}
    <div class="full"><h3>Delivery areas and fees</h3><p class="muted">Add each governorate or area and its delivery fee. Disabled areas won't appear at checkout.</p>
      <div id="deliveryAreaEditor">${s.deliveryAreas.map(x=>`<div class="delivery-area-row" data-area-row data-id="${esc(x.id||'')}"><input class="da-name" aria-label="Governorate name" placeholder="Governorate name" value="${esc(x.name||'')}"><input class="da-fee" aria-label="Delivery fee" type="number" min="0" value="${Math.max(0,Number(x.fee)||0)}"><label class="da-enabled"><input type="checkbox" class="da-active" ${x.enabled!==false?'checked':''}> Active</label><button type="button" class="btn small da-remove">Remove</button></div>`).join('')}</div>
      <button type="button" class="btn small" id="addDeliveryArea">+ Add governorate</button>
    </div>
    <div class="full"><h3>Checkout payment methods</h3></div>
    <div class="full"><label><input type="checkbox" id="s_instapayEnabled" ${s.instapayEnabled ? 'checked' : ''} style="width:auto"> Enable InstaPay</label></div>
    ${f('instapayNumber', 'InstaPay number / payment address')}
    ${f('instapayName', 'InstaPay account name')}
    <div class="full"><label>Instructions shown to customers after choosing InstaPay</label><textarea id="s_instapayInstructions" rows="3">${esc(s.instapayInstructions||'')}</textarea></div>
    <div class="full"><label><input type="checkbox" id="s_codEnabled" ${s.codEnabled ? 'checked' : ''} style="width:auto"> Enable Cash on Delivery (COD)</label></div>
    <div class="full">${f('telegramProxyUrl', 'Telegram proxy URL (legacy notification endpoint)')}</div>
    <div class="full"><label><input type="checkbox" id="s_telegramEnabled" ${s.telegramEnabled ? 'checked' : ''} style="width:auto"> Enable legacy Telegram order notifications</label></div>
    <div class="full"><label>Orders API URL (Cloudflare Worker)</label><input id="s_ordersApiUrl" value="${esc(s.ordersApiUrl||'')}" placeholder="https://dew-orders-api.your-account.workers.dev"></div>
    <div class="full"><label>Orders API</label><input value="Secure Dew admin service" disabled></div>
    </div><div id="storeSaveStatus" role="status" aria-live="polite" style="margin-top:12px;min-height:20px;font-size:13px;color:var(--muted)">Changes are not saved until you click Save settings.</div><button class="btn red" id="ss" style="margin-top:10px">Save settings</button></div>`;
  const addAreaRow = (id='',name='',fee=0,enabled=true) => {
    $('#deliveryAreaEditor').insertAdjacentHTML('beforeend', `<div class="delivery-area-row" data-area-row data-id="${esc(id)}"><input class="da-name" aria-label="Governorate name" placeholder="Governorate name" value="${esc(name)}"><input class="da-fee" aria-label="Delivery fee" type="number" min="0" value="${Math.max(0,Number(fee)||0)}"><label class="da-enabled"><input type="checkbox" class="da-active" ${enabled?'checked':''}> Active</label><button type="button" class="btn small da-remove">Remove</button></div>`);
  };
  $('#chooseSocialSharingImage').onclick=()=>chooseMedia((path,item)=>{s.socialSharingImage=path;$('#s_socialSharingImage').value=path;$('#socialSharingPreview').src=item.url;});
  $('#addDeliveryArea').onclick=()=>addAreaRow();
  $('#deliveryAreaEditor').onclick=e=>{if(e.target.closest('.da-remove'))e.target.closest('[data-area-row]').remove();};
  const saveButton=$('#ss'),saveStatus=$('#storeSaveStatus');
  const setStoreSaveStatus=(message,ok=false)=>{saveStatus.textContent=message;saveStatus.style.color=ok?'#18794e':'#b42318';};
  $('#ss').onclick = async () => {
    if(saveButton.disabled)return;
    saveButton.disabled=true;saveButton.textContent='Saving…';setStoreSaveStatus('Saving store settings and verifying them…');
    try{
      for(const k of Object.keys(s)){
        const el=$('#s_'+k);
        if(el){if(el.type==='checkbox')s[k]=el.checked;else s[k]=el.type==='number'?Math.max(0,Number(el.value)||0):el.value.trim();}
      }
      s.deliveryAreas=[...document.querySelectorAll('[data-area-row]')].map((row,i)=>{
        const name=row.querySelector('.da-name').value.trim();
        const fee=Math.max(0,Number(row.querySelector('.da-fee').value)||0);
        const id=row.dataset.id||name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'area-'+(i+1);
        return {id,name,fee,enabled:row.querySelector('.da-active').checked};
      }).filter(x=>x.name);
      s.ordersApiUrl=$('#s_ordersApiUrl').value.trim().replace(/\/$/,'');
      s.socialSharingImage=$('#s_socialSharingImage').value.trim();
      await save('Update store settings',true);
      const verify=await gh('GET','contents/products.json?t='+Date.now());
      const savedData=JSON.parse(dec(verify.content));
      if(JSON.stringify(savedData.settings)!==JSON.stringify(D.settings))throw Error('The store settings could not be verified after saving. Please try again.');
      SHA=verify.sha;
      const htmlFile=await gh('GET','contents/index.html');
      let html=dec(htmlFile.content);
      const title=String(s.storeName||'Dew Skincare')+' | '+String(s.tagline||'Natural skincare, made in Egypt');
      const description=String(s.tagline||'Natural skincare, made in Egypt').replace(/\s+/g,' ').trim();
      const image=new URL(s.socialSharingImage||'images/1794398816986-2fc3d035.webp',location.origin+'/').href;
      const attrs={'og:title':title,'og:description':description,'og:url':'https://dewskincaree.com/','og:image':image,'og:image:width':'1200','og:image:height':'630','og:image:alt':title,'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description,'twitter:image':image};
      for(const [key,value] of Object.entries(attrs)){
        const escaped=value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
        const attr=key.startsWith('twitter:')?'name':'property';
        const needle='<meta '+attr+'="'+key+'"';
        const pos=html.indexOf(needle);
        const tag='<meta '+attr+'="'+key+'" content="'+escaped+'">';
        if(pos>=0){const end=html.indexOf('>',pos);html=html.slice(0,pos)+tag+html.slice(end+1);}
        else html=html.replace('</head>',tag+'</head>');
      }
      await putGithubFileLatest('index.html',{message:'Update homepage social sharing preview',content:enc(html)});
      setStoreSaveStatus('✓ Saved and verified. Your settings will remain after refresh.',true);
      saveButton.textContent='Saved ✓';toast('Store settings saved and verified.');
    }catch(error){
      setStoreSaveStatus('Not confirmed saved: '+(error.message||'Please try again.'));
      saveButton.textContent='Save settings';toast('Could not confirm settings were saved: '+error.message,true);
    }finally{saveButton.disabled=false;}
  };
}

/* ---------- mobile app menu ---------- */
function more() {
  const items = [
    ['homepage','Theme & appearance','Edit homepage sections, banners, colours, logo and product-page layout','◈'],
    ['pages','Pages','Create and edit store pages','▧'],
    ['catalogs','Collections','Organize products into collections','◇'],
    ['media','Media library','Manage uploaded store images','▣'],
    ['customers','Customers','View customer details and order history','♙'],
    ['discounts','Discounts','Create and manage promo codes','%'],
    ['offer','Offer','Control the customer popup, dates and message','✦'],
    ['store','Store settings','Payments, delivery areas, contact details and notifications','⚙'],
    ['help','Help & information','How your Dew store works','?']
  ];
  $('#view').innerHTML = `<div class="app-menu-intro"><span class="admin-eyebrow">DEW STORE MANAGEMENT</span><h2>Everything in one place</h2><p>Manage your storefront and business from your phone.</p></div>
    <div class="app-menu-grid">${items.map(([key,title,desc,icon])=>`<button class="app-menu-item" data-t="${key}"><span class="app-menu-icon">${icon}</span><span class="app-menu-copy"><b>${title}</b><small>${desc}</small></span><span class="app-menu-arrow">›</span></button>`).join('')}</div>
    <a class="app-storefront-link" href="https://dewskincaree.com/" target="_blank" rel="noopener noreferrer">View customer storefront ↗</a>
    <button class="app-signout-link" id="appOut">Sign out of Dew Admin</button>`;
  document.querySelectorAll('.app-menu-item[data-t]').forEach(b => b.onclick = () => navigateAdmin(b.dataset.t));
  $('#appOut').onclick=$('#out').onclick;
}

/* ---------- help ---------- */
function help() {
  $('#view').innerHTML = `<h2>How this works</h2><div class="box">
    <p>The storefront is hosted on GitHub Pages. Customer orders are saved to the private Cloudflare D1 database after the Orders API is connected in Store Settings. Telegram notifications can be sent through your existing proxy URL or directly through your bot credentials stored as Cloudflare secrets.</p>
    <p><b>Orders</b> appear here after checkout receives confirmation that the backend saved them. You can update payment status, fulfillment status, and tracking numbers from this page.</p>
    <p><b>Promo Codes</b> can be created in the Discounts tab and applied by customers at checkout.</p></div>`;
}

/* ---------- native app pull-to-refresh ---------- */
if (isNativeApp) {
  let pullStartY=0, pullStartX=0, pullActive=false, refreshing=false;
  const pullThreshold=115;
  document.addEventListener('touchstart',e=>{
    if(refreshing||!adminToken()||!e.touches?.length)return;
    const scroller=document.scrollingElement||document.documentElement;
    if(scroller.scrollTop>0)return;
    pullStartY=e.touches[0].clientY;pullStartX=e.touches[0].clientX;pullActive=true;
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!pullActive||refreshing||!e.touches?.length)return;
    const dy=e.touches[0].clientY-pullStartY,dx=e.touches[0].clientX-pullStartX;
    if(Math.abs(dx)>Math.abs(dy)||dy<0){pullActive=false;return;}
    if(dy>pullThreshold){
      pullActive=false;refreshing=true;
      toast('Refreshing Dew Admin…');
      loadData().then(()=>{render();toast('Admin refreshed.');})
        .catch(err=>toast(err.message||'Could not refresh Admin.',true))
        .finally(()=>{refreshing=false;});
    }
  },{passive:true});
  document.addEventListener('touchend',()=>{pullActive=false;},{passive:true});
  document.addEventListener('touchcancel',()=>{pullActive=false;},{passive:true});
}

if(!isDewIosWebApp)start();
