const $ = s => document.querySelector(s);
const minimumOrder=()=>Math.max(250,Number(S?.settings?.minOrder)||0);
let S, area = null, appliedDiscount = null, paymentMethod = 'cod', deliveryAreas = [], recoveryToken = '', recoveryNotice = '';
const metaTrack=(event,params)=>{if(typeof window.dewMetaTrack==='function')window.dewMetaTrack(event,params);else(window.dewMetaPendingEvents||(window.dewMetaPendingEvents=[])).push({event,params:params||{}});};
const catalogItemIdForLine=line=>{const id=String(line.id||line.productId||''),p=(S?.products||[]).find(x=>String(x.id)===id);if(!p)return id;const defs=(p.options||[]).filter(o=>o.name&&Array.isArray(o.values)&&o.values.length),valid=(p.variants||[]).filter(v=>defs.every(o=>o.values.includes(String(v.options?.[o.name]??''))));return valid.length>1&&line.variantId?id+'_'+String(line.variantId):id;};

(async function () {
  try { S = await (await fetch('products.json',{cache:'no-cache'})).json(); }
  catch { $('#sumBody').innerHTML = '<p class="note">Could not load the shop. Please refresh.</p>'; return; }
  try{const r=await fetch('https://dew-orders-api.aalshari.workers.dev/api/inventory',{cache:'no-store'}),j=await r.json();if(r.ok&&j.ok){const m=new Map(j.items.map(x=>[String(x.productId)+'::'+String(x.variantId||''),Number(x.stock)||0]));for(const p of S.products||[]){if(p.variants?.length){for(const v of p.variants){const k=String(p.id)+'::'+String(v.id);if(m.has(k))v.stock=m.get(k);}p.stock=p.variants.reduce((n,v)=>n+Math.max(0,Number(v.stock)||0),0);}else{const k=String(p.id)+'::';if(m.has(k))p.stock=m.get(k);}}}}catch(e){console.warn('Live inventory could not be refreshed; checkout will verify stock.',e)}
  S.products = S.products.filter(p => p.visible);
  if (!S.discounts) S.discounts = [];
  const s = S.settings;
  deliveryAreas = Array.isArray(s.deliveryAreas) ? s.deliveryAreas.filter(x=>x.enabled!==false&&x.name) : [
    {id:'cairo',name:'Cairo & Giza',fee:Number(s.deliveryCairo||0),enabled:true},
    {id:'alex',name:'Alexandria',fee:Number(s.deliveryAlex||0),enabled:true}
  ];
  $('#deliveryArea').innerHTML='<option value="">Choose your delivery area</option>'+deliveryAreas.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');
  const syncDeliveryArea=()=>{const value=String($('#deliveryArea').value||'').trim();area=value||null;render();};
  $('#deliveryArea').addEventListener('change',syncDeliveryArea);
  $('#deliveryArea').addEventListener('input',syncDeliveryArea);
  if (s.codEnabled === false) paymentMethod = 'instapay';
  document.querySelectorAll('input[name="paymentMethod"]').forEach(r => {
    const enabled = r.value === 'cod' ? s.codEnabled !== false : s.instapayEnabled !== false && !!String(s.instapayNumber||'').trim();
    r.closest('label').hidden = !enabled; r.disabled = !enabled;
    if (r.value === paymentMethod) r.checked = true;
    r.onchange = () => { paymentMethod = r.value; updatePaymentDetails(); };
  });
  updatePaymentDetails();
  try {
    const c = JSON.parse(localStorage.getItem('dew_customer') || 'null');
    if (c) { const parts=String(c.name||'').trim().split(/\s+/).filter(Boolean); $('#firstName').value=parts.shift()||''; $('#lastName').value=parts.join(' '); $('#phone').value=c.phone||''; $('#whatsapp').value=c.whatsapp||c.phone||''; }
  } catch {}
  const recoveryParams=new URLSearchParams(location.search);recoveryToken=recoveryParams.get("recover")||"";
  if(recoveryToken){
   try{const recoveryResponse=await fetch("https://dew-orders-api.aalshari.workers.dev/api/cart/recover?token="+encodeURIComponent(recoveryToken),{cache:"no-store"});const recovery=await recoveryResponse.json().catch(()=>({}));if(!recoveryResponse.ok||!recovery.ok)throw Error(recovery.error||"This recovery link is no longer available.");
    const restored={};for(const item of recovery.items||[]){const key=String(item.id)+"::"+String(item.variantId||"");restored[key]=Math.min(99,(restored[key]||0)+Number(item.qty||0));}Cart.set(restored);
    if(recovery.discountCode){const discount=S.discounts.find(d=>d.active&&d.method!=="automatic"&&String(d.code||"").toUpperCase()===String(recovery.discountCode).toUpperCase());if(discount&&discountIsLive(discount))appliedDiscount=discount;else recoveryNotice="Your saved cart has been restored, but its discount code is no longer active.";}
    if(!recoveryNotice)recoveryNotice="Your saved DEW cart has been restored.";
   }catch(error){recoveryToken="";recoveryNotice=error.message||"Could not restore your saved cart.";}
  }
  render();
  const whatsappInput=$('#whatsapp'),samePhone=$('#whatsappSameAsPhone'),phoneInput=$('#phone');
  const syncWhatsApp=()=>{if(samePhone.checked){whatsappInput.value=phoneInput.value;whatsappInput.disabled=true;}else{whatsappInput.disabled=false;}};
  samePhone.addEventListener('change',syncWhatsApp);
  phoneInput.addEventListener('input',()=>{if(samePhone.checked)whatsappInput.value=phoneInput.value;});
  syncWhatsApp();
  if(recoveryNotice){const note=document.createElement("p");note.className="note";note.style.color=recoveryToken?"var(--green)":"var(--red)";note.textContent=recoveryNotice;$("#sumBody").prepend(note);}
  if(window.dewMarkCheckoutStarted)window.dewMarkCheckoutStarted();
  ['firstName','lastName','phone'].forEach(id=>{const el=$('#'+id);if(el){const sendDetails=()=>window.dewUpdateCheckoutDetails?.($('#firstName').value.trim()+' '+$('#lastName').value.trim(),$('#phone').value);el.addEventListener('change',sendDetails);el.addEventListener('blur',sendDetails);}});
  const checkoutTotals=totals();
  if(checkoutTotals.ls.length){metaTrack('InitiateCheckout',{content_ids:[...new Set(checkoutTotals.ls.map(catalogItemIdForLine))],content_type:'product',contents:checkoutTotals.ls.map(line=>({id:catalogItemIdForLine(line),quantity:line.qty,item_price:Number(line.unit)||0})),num_items:checkoutTotals.ls.reduce((n,line)=>n+line.qty,0),value:Number(checkoutTotals.items)||0,currency:'EGP'});}
})();

function updatePaymentDetails() {
  const box = $('#paymentDetails'); if (!box || !S) return;
  if (paymentMethod !== 'instapay') { box.hidden = true; box.innerHTML = ''; return; }
  const s = S.settings || {}; box.hidden = false;
  box.innerHTML = '<b>Pay via InstaPay</b><p>'+esc(s.instapayInstructions || 'Please transfer the order total to the account below.')+'</p><p><b>Account:</b> <span>'+esc(s.instapayNumber||'')+'</span> <button type="button" class="btn small" id="copyInstapay">Copy number</button></p><p><b>Name:</b> '+esc(s.instapayName||'')+'</p><small>After payment, Dew will verify your transfer and confirm your order.</small><div id="instapayCopyStatus" class="note" aria-live="polite"></div>';
  const copy=$('#copyInstapay');
  if(copy) copy.onclick=async()=>{try{await navigator.clipboard.writeText(String(s.instapayNumber||''));$('#instapayCopyStatus').textContent='InstaPay number copied.';}catch{$('#instapayCopyStatus').textContent='Copy is unavailable. Please select and copy the number above.';}};
}
function lines() {
  const cart = Cart.get();
  const originalKeys=Object.keys(cart);
  const result=Object.keys(cart).map(key => {
    const bits=String(key).split('::'),id=bits[0],variantId=bits[1]||'';
    const p = S.products.find(x => x.id === id),v=p?.variants?.find(x=>x.id===variantId);
    if (!p || (variantId && !v)) { delete cart[key]; return null; }
    const stock=v?Number(v.stock||0):Number(p.stock||0),qty=Math.min(cart[key],stock);
    if(stock<1||qty<1)return null;
    const originalUnit=v?Number(v.price||0):Number(p.price||0),unit=v?(Number(v.salePrice)>0&&Number(v.salePrice)<Number(v.price)?Number(v.salePrice):Number(v.price)):eff(p);
    return { id, variantId:variantId||null, name:p.name+(v?' · '+Object.values(v.options||{}).join(' / '):''), qty, unit, originalUnit, total:unit*qty };
  }).filter(Boolean).filter(line=>line.qty>0);
  if(Object.keys(cart).length!==originalKeys.length)Cart.set(cart);
  return result;
}

function cairoNowString(){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
  const p=Object.fromEntries(parts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
}
function discountIsLive(d){
  const now=cairoNowString(),start=d.startsAt?d.startsAt+'T'+(d.startTime||'00:00'):'',end=d.endsAt?d.endsAt+'T'+(d.endTime||'23:59'):'';
  return d.active!==false&&(!start||now>=start)&&(!end||now<=end);
}
function discountNeedsServerValidation(d){
  return d?.eligibility==='first_time'||Number(d?.usageLimit||0)>0||d?.onePerCustomer===true;
}
function discountProductMatch(d,line){
  if(d.scope!=='products'||(!d.productIds?.length&&!d.collectionIds?.length))return true;
  const p=S.products.find(x=>String(x.id)===String(line.id));
  if(!p)return false;
  const productMatch=(d.productIds||[]).map(String).includes(String(line.id));
  const collectionMatch=(d.collectionIds||[]).some(cid=>String(p.catalog)===String(cid)||(S.catalogs||[]).some(c=>String(c.id)===String(cid)&&(c.productIds||[]).map(String).includes(String(line.id))));
  return productMatch||collectionMatch;
}
function previewDiscount(d,ls,items,delivery){
  if(!d||!discountIsLive(d))return {ok:false,error:'This discount is not active.'};
  if(Number(d.minSpend||0)>items)return {ok:false,error:'Minimum spend is '+egp(d.minSpend)+'.'};
  if(Number(d.minQuantity||0)>ls.reduce((n,l)=>n+l.qty,0))return {ok:false,error:'Add more items to use this discount.'};
  let amount=0,shipping=0,label=d.title||d.code||'Discount',lineDiscounts={},offerGroups=[];
  if(d.discountKind==='free_shipping'||d.type==='free_shipping'){
    if(Number(d.shippingLimit||0)>0&&delivery>Number(d.shippingLimit))return {ok:false,error:'This discount does not apply to this shipping rate.'};
    shipping=delivery;
  }else if(d.discountKind==='buy_x_get_y'){
    const buyRule={...d,scope:(d.buyProductIds?.length||d.buyCollectionIds?.length)?'products':'all',productIds:d.buyProductIds||[],collectionIds:d.buyCollectionIds||[]};
    const ids=(d.getProductIds||[]).map(String),getQty=Math.max(1,Number(d.getQuantity||1));
    const isBuyEligible=line=>discountProductMatch(buyRule,line);
    const buys=ls.map((line,index)=>({line,index})).filter(x=>isBuyEligible(x.line)).sort((a,b)=>Number(ids.includes(String(a.line.id)))-Number(ids.includes(String(b.line.id))));
    const buyMode=d.buyMode||'quantity',buyQty=buys.reduce((n,x)=>n+x.line.qty,0),buyAmount=buys.reduce((n,x)=>n+x.line.total,0),requiredQty=Math.max(1,Number(d.buyQuantity||1)),requiredAmount=Number(d.buyAmount||0);
    const rewardBuyQty=buys.reduce((n,x)=>n+(!ids.length||ids.includes(String(x.line.id))?x.line.qty:0),0);
    const rewardOutsideBuyQty=ls.reduce((n,line)=>n+((!ids.length||ids.includes(String(line.id)))&&!isBuyEligible(line)?line.qty:0),0);
    const rewardQty=rewardBuyQty+rewardOutsideBuyQty,overlap=rewardBuyQty>0,groupPool=overlap?buyQty+rewardOutsideBuyQty:buyQty;
    const groups=buyMode==='amount'?Math.min(Math.floor(buyAmount/Math.max(1,requiredAmount)),Math.floor(rewardQty/getQty)):Math.min(Math.floor(groupPool/(requiredQty+getQty)),Math.floor(rewardQty/getQty));
    if(groups<1)return {ok:false,error:'Your cart does not meet the Buy X requirements or has no eligible reward product.'};
    const buyUnitsToConsume=buyMode==='amount'?null:groups*requiredQty,buyAmountToConsume=buyMode==='amount'?groups*requiredAmount:0;
    const consumed=new Map();let qtySlots=buyUnitsToConsume,amountCounted=0;
    for(const item of buys){let take=0;for(let i=0;i<item.line.qty;i++){if(buyMode==='amount'?amountCounted>=buyAmountToConsume:qtySlots<=0)break;take++;amountCounted+=Number(item.line.unit||item.line.total/Math.max(1,item.line.qty));if(buyMode!=='amount')qtySlots--;}if(take)consumed.set(item.index,take);if(buyMode==='amount'?amountCounted>=buyAmountToConsume:qtySlots<=0)break;}
    const rewards=ls.flatMap((l,index)=>{const remainingQty=Math.max(0,l.qty-(consumed.get(index)||0));return (!ids.length||ids.includes(String(l.id)))?Array.from({length:remainingQty},(_,unitIndex)=>({unit:l.unit,lineIndex:index,key:String(l.id)+':'+String(l.variantId||'')+':'+unitIndex})):[];}).sort((a,b)=>a.unit-b.unit);
    const maxUses=Number(d.maxUsesPerOrder||0),targetRewards=groups*getQty;
    let remaining=maxUses>0?Math.min(targetRewards,maxUses):targetRewards,rewardCount=0;
    for(const item of rewards){if(remaining<=0)break;amount+=d.getValue==='free'?item.unit:d.getValue==='percentage'?item.unit*Math.min(100,Number(d.getAmount||0))/100:Math.min(item.unit,Number(d.getAmount||0));remaining--;lineDiscounts[item.lineIndex]=(lineDiscounts[item.lineIndex]||0)+(d.getValue==='free'?item.unit:d.getValue==='percentage'?item.unit*Math.min(100,Number(d.getAmount||0))/100:Math.min(item.unit,Number(d.getAmount||0)));rewardCount++;}
    if(!rewardCount)return {ok:false,error:'Add an eligible reward product to your cart.'};
    // Keep a presentation-only record of the exact units grouped by the offer.
    // The discount calculation above remains the source of truth.
    if(buyMode==='quantity'&&rewardCount>=getQty){
      const buySlots=[];
      for(const item of buys){const take=consumed.get(item.index)||0;for(let n=0;n<take;n++)buySlots.push({lineIndex:item.index});}
      const rewardSlots=rewards.slice(0,rewardCount).map(item=>({lineIndex:item.lineIndex,discount:d.getValue==='free'?item.unit:d.getValue==='percentage'?item.unit*Math.min(100,Number(d.getAmount||0))/100:Math.min(item.unit,Number(d.getAmount||0))}));
      const completeGroups=Math.min(Math.floor(buySlots.length/requiredQty),Math.floor(rewardSlots.length/getQty));
      let buyCursor=0,rewardCursor=0;
      for(let groupIndex=0;groupIndex<completeGroups;groupIndex++){
        const units=[];
        for(let n=0;n<requiredQty;n++)units.push(buySlots[buyCursor++]);
        for(let n=0;n<getQty;n++)units.push(rewardSlots[rewardCursor++]);
        offerGroups.push({units});
      }
    }
  }else{
    const eligible=d.discountKind==='amount_off_products'?ls.filter(l=>discountProductMatch(d,l)):ls;
    const base=eligible.reduce((n,l)=>n+l.total,0);
    if(d.discountKind==='amount_off_products'&&d.scope==='products'&&!base)return {ok:false,error:'Your cart has no eligible products.'};
    const kind=d.valueType||(d.type==='fixed'?'fixed':'percentage'),value=Math.max(0,Number(d.value||0));
    amount=kind==='fixed'?Math.min(base,value):Math.round(base*Math.min(100,value)/100);
    if(base>0){for(const line of eligible){const index=ls.indexOf(line);lineDiscounts[index]=amount*(line.total/base);}}
  }
  return {ok:true,amount:Math.min(items,Math.round(amount*100)/100),shipping:Math.min(delivery,shipping),label,kind:d.discountKind||d.type,lineDiscounts,offerGroups};
}
function automaticDiscount(){return (S.discounts||[]).find(d=>d.active!==false&&d.method==='automatic'&&!d.code&&discountIsLive(d))||null;}
function totals(){
  const ls=lines(),items=ls.reduce((a,l)=>a+l.total,0),originalItems=ls.reduce((a,l)=>a+(Number(l.originalUnit||l.unit)*l.qty),0),selectedArea=deliveryAreas.find(x=>x.id===area);
  const deliveryBeforeDiscount=selectedArea?Number(selectedArea.fee)||0:0;
  let delivery=deliveryBeforeDiscount,lineDiscounts={},offerGroups=[];
  const chosen=appliedDiscount||automaticDiscount();let discount=0,discountShipping=0,discountLabel='',validationRequired=false;
  if(chosen){
    validationRequired=discountNeedsServerValidation(chosen);
    // Preview server-validated discounts for the minimum-order estimate.
    // The Worker still performs the authoritative eligibility and total checks.
    const result=previewDiscount(chosen,ls,items,delivery);
    if(result.ok){discount=result.amount;discountShipping=result.shipping;delivery=Math.max(0,delivery-discountShipping);discountLabel=result.label;lineDiscounts=result.lineDiscounts||{};offerGroups=result.offerGroups||[];}
  }
  const total=Math.max(0,Math.round((items+delivery-discount)*100)/100),originalOrderTotal=originalItems+deliveryBeforeDiscount,totalSavings=Math.max(0,Math.round((originalOrderTotal-total)*100)/100);
  const itemsAfterDiscount=Math.max(0,Math.round((items-discount)*100)/100);
  return {ls,items,itemsAfterDiscount,originalItems,deliveryBeforeDiscount,delivery,discount,discountShipping,total,originalOrderTotal,totalSavings,discountLabel,chosen,validationRequired,lineDiscounts,offerGroups};
}
function render() {
  const t = totals();
  if (!t.ls.length) {
    $('#sumBody').innerHTML = '<p class="note">Your cart is empty.</p><a class="btn" href="./">Go shopping</a>';
    $('#submit').disabled = true; return;
  }

  const productDiscount = t.chosen && (t.chosen.discountKind==='amount_off_products'||t.chosen.discountKind==='buy_x_get_y');
  const productSavings=Math.max(0,Math.round((t.originalItems-t.itemsAfterDiscount)*100)/100);
  const deliverySavings=Math.max(0,Math.round((t.deliveryBeforeDiscount-t.delivery)*100)/100);
  const discountNotice = t.validationRequired ? '<p class="note">Discount eligibility and usage limits will be verified when you place the order. The discount shown is an estimate.</p>' : '';


  const displayRows=[];
  const groupedQty=t.ls.map(()=>0);
  const unitPriceLabel=(original,price)=>{
    const before=Number(original||price||0),after=Number(price||0);
    return before>after?`<del>${egp(before)} each</del> <strong class="is-discounted">${egp(after)} each</strong>`:`<strong>${egp(after)} each</strong>`;
  };
  const moneyRow=(name,qty,originalTotal,net,subLabel='',unitDetails='')=>{
    const saving=Math.max(0,originalTotal-net),hasPriceCut=saving>0;
    return `<div class="checkout-product-line"><div class="checkout-product-info"><div class="checkout-product-name">${esc(name)} ${qty?`<span class="checkout-product-qty">× ${qty}</span>`:'' }</div>${unitDetails?`<div class="checkout-product-unit">${unitDetails}</div>`:''}${subLabel?`<div class="checkout-product-unit">${esc(subLabel)}</div>`:''}${hasPriceCut?`<div class="checkout-item-discount">You save ${egp(saving)}</div>`:''}</div><div class="checkout-product-amount">${hasPriceCut?`<del>${egp(originalTotal)}</del>`:''}<strong class="${hasPriceCut?'is-discounted':''}">${egp(net)}</strong></div></div>`;
  };
  if(t.offerGroups?.length&&t.chosen?.discountKind==='buy_x_get_y'){
    const offer=t.chosen,buyQty=Math.max(1,Number(offer.buyQuantity||1)),getQty=Math.max(1,Number(offer.getQuantity||1));
    const offerLabel=`Buy ${buyQty} Get ${getQty}${offer.getValue==='free'?' Free':' Offer'}`;
    for(const group of t.offerGroups){
      const counts=new Map();let original=0,net=0;
      for(const unit of group.units){
        const line=t.ls[unit.lineIndex];if(!line)continue;
        groupedQty[unit.lineIndex]++;
        const entry=counts.get(line.name)||{qty:0,originalUnit:Number(line.originalUnit||line.unit),unit:Number(line.unit||0)};
        entry.qty++;counts.set(line.name,entry);
        original+=Number(line.originalUnit||line.unit);
        net+=Math.max(0,Number(line.unit||0)-Number(unit.discount||0));
      }
      const entries=[...counts],totalQty=group.units.length;
      const name=entries.length===1?entries[0][0]:entries.map(([product,data])=>product+' × '+data.qty).join(' + ');
      const unitDetails=entries.map(([product,data])=>entries.length===1?unitPriceLabel(data.originalUnit,data.unit):`<span>${esc(product)}: ${unitPriceLabel(data.originalUnit,data.unit)}</span>`).join(entries.length===1?'':' · ');
      displayRows.push(moneyRow(name,entries.length===1?totalQty:0,original,net,`${offerLabel} · ${totalQty} products`,unitDetails));
    }
  }
  t.ls.forEach((line,index)=>{
    const remaining=Math.max(0,line.qty-(groupedQty[index]||0));
    if(!remaining)return;
    const original=Number(line.originalUnit||line.unit)*remaining;
    const net=Number(line.unit||0)*remaining;
    displayRows.push(moneyRow(line.name,remaining,original,net,'',unitPriceLabel(line.originalUnit||line.unit,line.unit)));
  });
  $('#sumBody').innerHTML =
    '<div class="checkout-summary-products">' + displayRows.join('') +
    '</div><div class="checkout-summary-breakdown">' +
    `<div class="sum-line original"><span>Subtotal <small>(${t.ls.reduce((n,line)=>n+line.qty,0)} items)</small></span><b>${egp(t.originalItems)}</b></div>
     <div class="sum-line saved"><span>Discounts &amp; offers</span><b>−${egp(productSavings)}</b></div>
     <div class="sum-line"><span>Delivery</span><b>${!area?'Choose area':deliverySavings>0&&t.delivery===0?'<del>'+egp(t.deliveryBeforeDiscount)+'</del> Free':deliverySavings>0?'<del>'+egp(t.deliveryBeforeDiscount)+'</del> '+egp(t.delivery):t.delivery>0?egp(t.delivery):'Free'}</b></div>
     ${discountNotice}
     <div class="sum-line total"><span>Total</span><strong>${egp(t.total)}</strong></div></div>` +
    `<div class="checkout-promo">
       <input id="promoInput" placeholder="Promo code" aria-label="Promo code" value="${appliedDiscount ? esc(appliedDiscount.code) : ''}">
       <button type="button" class="btn small" id="applyPromo">${appliedDiscount ? 'Remove' : 'Apply'}</button>
     </div>
     <div id="promoErr" class="note checkout-promo-error" style="margin-bottom:8px"></div>` +
    (t.itemsAfterDiscount < minimumOrder() ? `<div class="warn">Minimum order is ${egp(minimumOrder())} after discounts (delivery excluded). Add ${egp(minimumOrder()-t.itemsAfterDiscount)} more.</div>` : '');

  $('#applyPromo').onclick = () => {
    const codeInput = $('#promoInput').value.trim().toUpperCase();
    if (appliedDiscount) {
      appliedDiscount = null;
      render();
      return;
    }
    if (!codeInput) return;
    const disc = (S.discounts || []).find(d => d.method!=='automatic' && String(d.code||'').toUpperCase() === codeInput && d.active);
    if (!disc) {
      $('#promoErr').textContent = 'Invalid or inactive promo code.';
      $('#promoErr').style.color = 'var(--red)';
      return;
    }
    const needsServerValidation=discountNeedsServerValidation(disc);
    if(!needsServerValidation){const baseDelivery=Number(deliveryAreas.find(x=>x.id===area)?.fee||0);const check=previewDiscount(disc,t.ls,t.items,baseDelivery);
      if(!check.ok){$('#promoErr').textContent=check.error;$('#promoErr').style.color='var(--red)';return;}}
    appliedDiscount = disc;
    render();
    $('#promoErr').textContent = needsServerValidation
      ? 'Code saved. Eligibility and usage limits will be checked when you place the order; the cart total does not include it yet.'
      : 'Promo code applied successfully!';
    $('#promoErr').style.color = 'var(--green)';
  };

  $('#submit').disabled = t.itemsAfterDiscount < minimumOrder();
}

const ref = () => { const d = new Date(); return 'DEW-' + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + Math.floor(1000 + Math.random() * 9000); };

$('#form').onsubmit = async e => {
  e.preventDefault();
  $('#err').textContent = '';
  const t = totals();
  const first = $('#firstName').value.trim().replace(/\s+/g,' ');
  const last = $('#lastName').value.trim().replace(/\s+/g,' ');
  const phone = $('#phone').value.trim();
  const whatsapp = $('#whatsappSameAsPhone').checked ? phone : $('#whatsapp').value.trim();
  const normalizedWhatsApp = whatsapp.replace(/\\D/g,'').replace(/^0020/,'20').replace(/^20/,'0');
  const normalizedPhone = phone.replace(/\D/g,'').replace(/^0020/,'20').replace(/^20/,'0');
  const city = $('#city').value.trim(), street = $('#street').value.trim(), building = $('#building').value.trim();
  const address = [street,building,city].filter(Boolean).join(', ');
  const selectedAreaId=String($('#deliveryArea').value||'').trim();
  const selectedArea=deliveryAreas.find(x=>String(x.id??'').trim()===selectedAreaId);
  if (!selectedArea) { area=null; $('#err').textContent = 'Please select a delivery area from the list.'; $('#deliveryArea').focus(); return; }
  area=String(selectedArea.id);
  if (!first) { $('#err').textContent = 'Please enter your first name.'; $('#firstName').focus(); return; }
  if (!last) { $('#err').textContent = 'Please enter your last name.'; $('#lastName').focus(); return; }
  if (!/^01[0125]\d{8}$/.test(normalizedPhone)) { $('#err').textContent = 'Enter a valid Egyptian mobile number, for example 01012345678.'; $('#phone').focus(); return; }
  if (!/^01[0125]\d{8}$/.test(normalizedWhatsApp)) { $('#err').textContent = 'Enter a valid Egyptian WhatsApp number, or choose “Same as phone number”.'; $('#whatsapp').focus(); return; }
  if (street.length < 3 || city.length < 2) { $('#err').textContent = 'Please enter your city or area and street address.'; return; }
  if (!t.ls.length) { $('#err').textContent = 'Your cart is empty.'; return; }
  if (t.itemsAfterDiscount < minimumOrder()) { $('#err').textContent = `Your product total after discounts must be at least ${egp(minimumOrder())} (delivery excluded). Add ${egp(minimumOrder()-t.itemsAfterDiscount)} more.`; return; }
  const api=(S.settings.ordersApiUrl||'').trim().replace(/\/$/,'');
  if (!api) { $('#err').textContent = 'Online ordering is being set up. Please contact Dew Skincare to place your order.'; return; }
  const button=$('#submit'), oldLabel=button.textContent;
  button.disabled=true; button.textContent='Placing your order…';
  try {
    const response=await fetch(api+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      visitorId:window.dewVisitorId||'',recoveryToken,lines:t.ls.map(l=>({id:l.id,variantId:l.variantId,qty:l.qty})),area:String(selectedArea.id),areaName:selectedArea.name,paymentMethod,promoCode:appliedDiscount?.code||'',customer:{first,last,phone:normalizedPhone,whatsapp:normalizedWhatsApp,address,note:$('#customerNote').value.trim()}
    })});
    const result=await response.json().catch(()=>({}));
    if(!response.ok||!result.ok||!result.order) throw new Error(result.error||'We could not save your order. Please try again.');
    try { localStorage.setItem('dew_customer',JSON.stringify({name:first+' '+last,phone:normalizedPhone,whatsapp:normalizedWhatsApp})); } catch {}
    Cart.clear(); done(result.order);
  } catch(err) {
    $('#err').textContent=err.message||'We could not save your order. Please try again.';
    button.disabled=false; button.textContent=oldLabel;
  }
};

function done(o) {
  const customer=o.customer||{}, lines=Array.isArray(o.lines)?o.lines:[];
  const subtotal=Number.isFinite(Number(o.itemsTotal))?Number(o.itemsTotal):lines.reduce((n,line)=>n+Number(line.total||0),0);
  const delivery=Math.max(0,Number(o.delivery)||0),discount=Math.max(0,Number(o.discount)||0),shippingDiscount=Math.max(0,Number(o.shippingDiscount)||0),totalDiscount=discount+shippingDiscount;
  const total=Math.max(0,Number(o.total)||0),isCod=String(o.paymentMethod||paymentMethod).toLowerCase()==='cod';
  metaTrack('Purchase',{content_ids:[...new Set(lines.filter(line=>line.id||line.productId).map(catalogItemIdForLine))],content_type:'product',contents:lines.filter(line=>line.id||line.productId).map(line=>({id:catalogItemIdForLine(line),quantity:Math.max(0,Number(line.qty)||0),item_price:Number(line.unit)||0})),num_items:lines.reduce((n,line)=>n+Math.max(0,Number(line.qty)||0),0),value:total,currency:'EGP',transaction_id:String(o.number||'')});
  const itemsHtml=lines.map(line=>`<div class="dew-receipt-item"><div><b>${esc(line.name||'Dew product')}</b><small>${Math.max(0,Number(line.qty)||0)} × ${egp(line.unit)}</small></div><strong>${egp(line.total)}</strong></div>`).join('');
  $('#page').className='page dew-success-page';
  document.title='Order confirmed | Dew Skincare';
  $('#page').innerHTML=`<div class="dew-success-grid">
    <section class="dew-success-hero">
      <div>
        <span class="dew-success-badge"><span aria-hidden="true">✓</span> Order received</span>
        <p class="dew-success-greeting">Hi ${esc(customer.first||'there')},</p>
        <h1>Glow,<br><em>on the way.</em></h1>
        <p class="dew-success-copy">We’ve received your order. Our team will contact you to confirm your delivery details.</p>
      </div>
      <div class="dew-success-order">
        <span>Order number</span>
        <strong>${esc(o.number||'')}</strong>
        <button type="button" id="copyOrderNumber" class="dew-copy-order">Copy</button>
      </div>
    </section>
    <section class="dew-success-receipt" aria-label="Order receipt">
      <img class="dew-receipt-logo" src="dew-logo.svg" alt="Dew Skincare Egypt" width="569" height="207">
      <h2>Your order</h2>
      <div class="dew-receipt-items">${itemsHtml}</div>
      <dl class="dew-receipt-totals">
        <div><dt>Subtotal</dt><dd>${egp(subtotal)}</dd></div>
        ${totalDiscount>0?`<div class="dew-receipt-discount"><dt>Discount${o.promoCode?` · ${esc(o.promoCode)}`:''}</dt><dd>−${egp(totalDiscount)}</dd></div>`:''}
        <div><dt>Delivery</dt><dd>${delivery>0?egp(delivery):'Free'}</dd></div>
        <div class="dew-receipt-total"><dt>${isCod?'Due on delivery':'Order total'}</dt><dd>${egp(total)}</dd></div>
      </dl>
      <div class="dew-success-payment">
        <strong>${isCod?'Cash on Delivery':'InstaPay'}</strong>
        <p>${isCod?`Please pay ${egp(total)} when your order arrives.`:'We’ll contact you to confirm your InstaPay transfer.'}</p>
      </div>
      <div class="dew-success-address">
        <strong>Delivery details</strong>
        <p>${esc([customer.first,customer.last].filter(Boolean).join(' '))}<br>${esc(customer.address||'')}<br>${esc(o.area||'')}</p>
      </div>
      <div class="dew-success-actions">
        <button type="button" id="printOrderReceipt" class="btn ghost">Print receipt</button>
        <a class="btn red" href="./">Continue shopping</a>
      </div>
      <p class="dew-success-thanks">Thank you for choosing Dew.</p>
    </section>
  </div>`;
  $('#copyOrderNumber').onclick=async()=>{
    try{await navigator.clipboard.writeText(String(o.number||''));$('#copyOrderNumber').textContent='Copied';}
    catch{$('#copyOrderNumber').textContent=String(o.number||'');}
  };
  $('#printOrderReceipt').onclick=()=>window.print();
}
