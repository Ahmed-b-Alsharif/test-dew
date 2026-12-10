/* Shared helpers are scoped so they don't collide with page-specific scripts. */
(function () {
/* Shared cart: { productId: qty } stored in localStorage */
const Cart = {
  key: 'dew_cart',
  get() { try { return JSON.parse(localStorage.getItem(this.key)) || {}; } catch { return {}; } },
  set(c) {
    try { localStorage.setItem(this.key, JSON.stringify(c)); } catch {}
    if (window.dewTrackCart) window.dewTrackCart();
    // Refresh the shared drawer synchronously. This avoids relying only on a
    // CustomEvent listener being attached at the exact moment of a mobile tap.
    try { window.DewCartUI?.refresh?.(); } catch {}
    // Keep the event for other storefront listeners and cross-page integrations.
    try { window.dispatchEvent(new CustomEvent('dew:cart-change', { detail: { cart: c } })); } catch {}
  },
  count() { return Object.values(this.get()).reduce((a, b) => a + b, 0); },
  setQty(id, qty) { const c = this.get(); if (qty > 0) c[id] = qty; else delete c[id]; this.set(c); },
  add(id, qty, max) { const c = this.get(); c[id] = Math.min((c[id] || 0) + qty, max); if (c[id] < 1) delete c[id]; this.set(c); },
  clear() { this.set({}); }
};
/* DEW first-party visitor and cart analytics. Admin pages are excluded. */
const DEW_ANALYTICS_API='https://dew-orders-api.aalshari.workers.dev';
function dewGetVisitorId(){
  try{
    let id=localStorage.getItem('dew_visitor_id');
    if(!/^[a-zA-Z0-9_-]{16,64}$/.test(id||'')){
      id=(crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''));
      localStorage.setItem('dew_visitor_id',id);
    }
    return id;
  }catch{return 'v'+Date.now().toString(36)+Math.random().toString(36).slice(2,12);}
}
const dewIsAdmin=()=>/\/admin\.html$/i.test(location.pathname);
window.dewVisitorId=dewGetVisitorId();
let dewCartSendTimer=null;
function dewSendAnalytics(payload){
  if(dewIsAdmin())return;
  try{fetch(DEW_ANALYTICS_API+'/api/analytics/track',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,visitorId:window.dewVisitorId,path:location.pathname+location.search,referrer:document.referrer||''}),keepalive:true,cache:'no-store'}).catch(()=>{});}catch{}
}
function dewSendCart(cart){
  clearTimeout(dewCartSendTimer);
  dewCartSendTimer=setTimeout(()=>dewSendAnalytics({event:'cart',cart:cart||{}}),700);
}
window.dewTrackCart=()=>dewSendCart(Cart.get());
window.dewMarkCheckoutStarted=()=>dewSendAnalytics({event:'checkout',cart:Cart.get()});
window.dewUpdateCheckoutDetails=(name,phone)=>{
  const digits=String(phone||'').replace(/\D/g,'');
  if(digits.length>=11)dewSendAnalytics({event:'checkout',cart:Cart.get(),customerName:String(name||'').slice(0,80),customerPhone:digits.slice(0,15)});
};
if(!dewIsAdmin()){
  dewSendAnalytics({event:'pageview'});
  const dewHeartbeat=()=>{if(document.visibilityState==='visible')dewSendAnalytics({event:'heartbeat'});};
  setInterval(dewHeartbeat,60000);
  document.addEventListener('visibilitychange',dewHeartbeat);
  window.addEventListener('pageshow',dewHeartbeat);
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eff = p => (p.salePrice > 0 && p.salePrice < p.price ? p.salePrice : p.price);
const egp = n => 'EGP ' + Number(n).toLocaleString('en-US');

window.Cart = Cart;
window.esc = esc;
window.eff = eff;
window.egp = egp;
})();
