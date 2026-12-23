const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization"
};
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
};
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{...cors,...SECURITY_HEADERS,"Content-Type":"application/json","Cache-Control":"no-store"}});
const clean = v => String(v ?? "").trim();
const money = n => "EGP " + Number(n || 0).toLocaleString("en-US");
const ADMIN_ORIGINS=new Set(["https://ahmed-b-alsharif.github.io","https://dewskincaree.com","https://www.dewskincaree.com","capacitor://localhost"]);
const adminCors=request=>{const origin=request.headers.get("Origin")||"";return {...cors,...SECURITY_HEADERS,"Access-Control-Allow-Origin":ADMIN_ORIGINS.has(origin)?origin:"https://ahmed-b-alsharif.github.io","Access-Control-Allow-Headers":"Content-Type,Authorization","Vary":"Origin"}};
const adminJson=(request,data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...adminCors(request),"Content-Type":"application/json","Cache-Control":"no-store"}});
const ADMIN_SESSION_MS=30*24*60*60*1000, ADMIN_REPO="Ahmed-b-alsharif/test-dew";
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
async function digest(value){return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))))}
async function consumeRateLimit(request,env,scope,limit,windowMs){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS api_rate_limits (scope TEXT NOT NULL, ip_hash TEXT NOT NULL, window_start INTEGER NOT NULL, hits INTEGER NOT NULL, PRIMARY KEY(scope,ip_hash,window_start))").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_api_rate_limits_window ON api_rate_limits(window_start)").run();
 const ip=request.headers.get("CF-Connecting-IP")||"unknown",ipHash=await digest(ip),now=Date.now(),windowStart=Math.floor(now/windowMs)*windowMs;
 const row=await env.DB.prepare("INSERT INTO api_rate_limits (scope,ip_hash,window_start,hits) VALUES (?,?,?,1) ON CONFLICT(scope,ip_hash,window_start) DO UPDATE SET hits=hits+1 WHERE hits < ? RETURNING hits").bind(scope,ipHash,windowStart,limit).first();
 await env.DB.prepare("DELETE FROM api_rate_limits WHERE window_start < ?").bind(now-86400000).run();
 return !!row;
}
function randomToken(){const b=new Uint8Array(32);crypto.getRandomValues(b);return hex(b)}
function bearer(request){const h=request.headers.get("Authorization")||"";return h.startsWith("Bearer ")?h.slice(7):""}
async function ensureAdminTables(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS admin_login_attempts (ip TEXT NOT NULL, attempted_at INTEGER NOT NULL)").run();
}
async function validAdminSession(request,env){
 const token=bearer(request);if(!token)return false;await ensureAdminTables(env);
 const tokenHash=await digest(token),now=Date.now();
 const row=await env.DB.prepare("SELECT token_hash FROM admin_sessions WHERE token_hash=? AND expires_at>?").bind(tokenHash,now).first();
 if(!row)return false;
 // Rolling 30-day session: keep the Admin session alive while the owner continues using it.
 await env.DB.prepare("UPDATE admin_sessions SET expires_at=? WHERE token_hash=?").bind(now+ADMIN_SESSION_MS,tokenHash).run();
 return true;
}
async function authorized(request,env){
 return await validAdminSession(request,env);
}
async function adminLogin(request,env){
 if(!env.ADMIN_USERNAME||!env.ADMIN_PASSWORD)return adminJson(request,{ok:false,error:"Admin login is not configured yet."},503);
 await ensureAdminTables(env);const ip=request.headers.get("CF-Connecting-IP")||"unknown",now=Date.now(),start=now-900000;
 await env.DB.prepare("DELETE FROM admin_login_attempts WHERE attempted_at<?").bind(start).run();
 const attempts=await env.DB.prepare("SELECT COUNT(*) AS count FROM admin_login_attempts WHERE ip=? AND attempted_at>?").bind(ip,start).first();
 if(Number(attempts?.count||0)>=8)return adminJson(request,{ok:false,error:"Too many sign-in attempts. Wait 15 minutes and try again."},429);
 const rawBody=await request.text();if(rawBody.length>4096)return adminJson(request,{ok:false,error:"Invalid sign-in request."},413);
 /** @type {Record<string, any>} */ let body={};try{body=JSON.parse(rawBody)}catch{}
 if(!body||typeof body!=="object"||Array.isArray(body)||String(body.username||"")!==env.ADMIN_USERNAME||String(body.password||"")!==env.ADMIN_PASSWORD){
  await env.DB.prepare("INSERT INTO admin_login_attempts (ip,attempted_at) VALUES (?,?)").bind(ip,now).run();
  return adminJson(request,{ok:false,error:"Incorrect username or password."},401);
 }
 await env.DB.prepare("DELETE FROM admin_login_attempts WHERE ip=?").bind(ip).run();
 const token=randomToken(),expires=now+ADMIN_SESSION_MS;
 await env.DB.prepare("INSERT INTO admin_sessions (token_hash,expires_at) VALUES (?,?)").bind(await digest(token),expires).run();
 return adminJson(request,{ok:true,token,expiresAt:expires});
}
async function adminLogout(request,env){
 const token=bearer(request);if(token){await ensureAdminTables(env);await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(await digest(token)).run()}
 return adminJson(request,{ok:true});
}
async function adminGithub(request,env){
 if(!await validAdminSession(request,env))return adminJson(request,{ok:false,error:"Unauthorized"},401);
 if(!env.GITHUB_TOKEN)return adminJson(request,{message:"GitHub access is not configured on the secure admin service."},503);
 const url=new URL(request.url),path=(url.searchParams.get("path")||"").split("?")[0];
 const imageFolder=path==="contents/images",imageFile=/^contents\/images\/[A-Za-z0-9._-]+$/.test(path),allowedPath=path==="contents/products.json"||path==="contents/sitemap.xml"||imageFolder||imageFile||/^contents\/[a-z0-9][a-z0-9-]{0,100}\/index\.html$/.test(path);if(!allowedPath||!(["GET","PUT"].includes(request.method)||(request.method==="DELETE"&&imageFile)))return adminJson(request,{message:"This admin operation is not allowed."},403);
 const headers={Authorization:"Bearer "+env.GITHUB_TOKEN,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"DewSkincareAdmin/1.0"};
 const apiUrl="https://api.github.com/repos/"+ADMIN_REPO+"/"+path;
 let response;
 if(imageFolder&&request.method==="GET"){
  response=await fetch(apiUrl,{headers:{...headers,"Cache-Control":"no-cache, no-store","Pragma":"no-cache"}});
  if(response.ok){const items=await response.json();const photos=Array.isArray(items)?items.filter(x=>x.type==="file"&&/\.(webp|png|jpe?g|gif|avif)$/i.test(x.name||"")).map(x=>({name:x.name,path:x.path,type:x.type,sha:x.sha})):[];return adminJson(request,photos);}
 }
 if(request.method==="PUT"&&(path==="contents/sitemap.xml"||/^contents\/[a-z0-9][a-z0-9-]{0,100}\/index\.html$/.test(path))){
  let payload;
  try{payload=JSON.parse(await request.text())}catch{return adminJson(request,{message:"Invalid sitemap update payload."},400)}
  for(let attempt=0;attempt<6;attempt++){
   const latest=await fetch(apiUrl,{headers:{...headers,"Cache-Control":"no-cache, no-store","Pragma":"no-cache"}});
   let latestData={};
   if(latest.ok)latestData=await latest.json();
   else if(latest.status!==404)return new Response(await latest.text(),{status:latest.status,headers:{...adminCors(request),"Content-Type":"application/json","Cache-Control":"no-store"}});
   const putBody={...payload};
   if(latestData.sha)putBody.sha=latestData.sha;else delete putBody.sha;
   response=await fetch(apiUrl,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(putBody)});
   if(response.ok)return new Response(await response.text(),{status:response.status,headers:{...adminCors(request),"Content-Type":"application/json","Cache-Control":"no-store"}});
   if(![409,422].includes(response.status)||attempt===5)break;
   await new Promise(resolve=>setTimeout(resolve,200*(attempt+1)));
  }
 }else{
  const init = {method:request.method,headers,body:undefined};
  if(request.method==="GET"){headers["Cache-Control"]="no-cache, no-store";headers["Pragma"]="no-cache"}
  if(request.method==="PUT"){headers["Content-Type"]="application/json";init.body=await request.text()}
  if(request.method==="DELETE"){let payload;try{payload=await request.json()}catch{return adminJson(request,{message:"Image deletion requires its current file SHA."},400)}if(!payload.sha)return adminJson(request,{message:"Image deletion requires its current file SHA."},400);headers["Content-Type"]="application/json";init.body=JSON.stringify(payload)}
  response=await fetch(apiUrl,init);
 }
 return new Response(await response.text(),{status:response.status,headers:{...adminCors(request),"Content-Type":"application/json","Cache-Control":"no-store"}});
}
async function getProducts(env) {
  const url = new URL(env.STORE_PRODUCTS_URL || "https://ahmed-b-alsharif.github.io/test-dew/products.json");
  url.searchParams.set("_dew_refresh", String(Date.now()));
  const r = await fetch(url.toString(), {headers:{"Cache-Control":"no-cache, no-store","Pragma":"no-cache"}});
  if (!r.ok) throw new Error("Could not load the store catalogue");
  return r.json();
}
async function notifyTelegram(order, env, settings) {
  // Staging must never send real Telegram notifications, even when the live catalogue enables them.
  if (env.STAGING_MODE === "true") return;
  if (settings?.telegramEnabled && settings?.telegramProxyUrl) {
    if(!env.TELEGRAM_PROXY_SECRET)throw new Error("Telegram proxy secret is not configured");
    const response=await fetch(settings.telegramProxyUrl,{method:"POST",headers:{"Content-Type":"application/json","X-Dew-Proxy-Secret":env.TELEGRAM_PROXY_SECRET},body:JSON.stringify(order)});
    if(!response.ok) throw new Error("Telegram proxy returned an error");
    return;
  }
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  const lines = order.lines.map(x => "• " + x.name + " × " + x.qty + " — " + money(x.total)).join("\n");
  const text = [
    "🛍️ New Dew Skincare order",
    "Order: " + order.number,
    "Customer: " + order.customer.first + " " + order.customer.last,
    "Phone: " + order.customer.phone,
    "Area: " + (order.area || order.areaName || order.areaId || "Not specified"),
    "Address: " + order.customer.address,
    ...(order.customer.note ? ["Customer note: " + order.customer.note] : []),
    "",
    lines,
    "",
    "Items: " + money(order.itemsTotal),
    "Delivery: " + money(order.delivery),
    "Discount: " + money(Number(order.discount||0)+Number(order.shippingDiscount||0)),
    "TOTAL: " + money(order.total),
    "Payment: " + (String(order.paymentMethod||"cod").toLowerCase()==="instapay" ? "InstaPay (awaiting payment)" : "Cash on delivery")
  ].join("\n");
  await fetch("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text})
  });
}
function cairoNowParts(date=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(date);
 return Object.fromEntries(parts.filter(x=>x.type!=="literal").map(x=>[x.type,x.value]));
}
function normalizeEgyptPhone(value){let digits=String(value||"").replace(/\D/g,"");if(digits.startsWith("0020"))digits=digits.slice(2);if(digits.startsWith("0")&&digits.length===11)digits="20"+digits.slice(1);return digits;}
function discountDateState(d,now=new Date()){
 const p=cairoNowParts(now),current=p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute;
 const start=d.startsAt?d.startsAt+"T"+(d.startTime||"00:00"):"";
 const end=d.endsAt?d.endsAt+"T"+(d.endTime||"23:59"):"";
 return (!start||current>=start)&&(!end||current<=end);
}
function discountProductEligible(d,line,catalogue){
 const ids=Array.isArray(d.productIds)?d.productIds.map(String):[];
 const cids=Array.isArray(d.collectionIds)?d.collectionIds.map(String):[];
 if(d.scope!=="products"||(!ids.length&&!cids.length))return true;
 const product=(catalogue.products||[]).find(p=>String(p.id)===String(line.id));
 if(!product)return false;
 const productMatch=ids.includes(String(line.id));
 const collectionMatch=cids.some(cid=>String(product.catalog)===cid||(catalogue.catalogs||[]).some(c=>String(c.id)===cid&&(c.productIds||[]).map(String).includes(String(line.id))));
 return productMatch||collectionMatch;
}
function calculateDiscount(d,lines,itemsTotal,delivery,catalogue,customer,priorOrders,discountUses,customerDiscountUses){
 const fail=message=>({ok:false,error:message});
 if(!d||d.active===false)return fail("This discount is not active.");
 if(!discountDateState(d))return fail("This discount is not currently active.");
 if(d.method==="automatic"&&d.code)return fail("Invalid automatic discount configuration.");
 if(d.method!=="automatic"&&!clean(d.code))return fail("This discount code is not valid.");
 if(Number(d.minSpend||0)>itemsTotal)return fail("Minimum spend for this discount is "+money(d.minSpend)+".");
 if(Number(d.minQuantity||0)>lines.reduce((n,l)=>n+l.qty,0))return fail("Add more items to use this discount.");
 if(d.eligibility==="first_time"&&priorOrders>0)return fail("This offer is available to first-time customers only.");
 if(Number(d.usageLimit||0)>0&&discountUses>=Number(d.usageLimit))return fail("This discount has reached its usage limit.");
 if(d.onePerCustomer&&customerDiscountUses>0)return fail("This discount can only be used once per customer.");
 let amount=0,shipping=0,discountedLines=[];
 if(d.discountKind==="free_shipping"||d.type==="free_shipping"){
  if(Number(d.shippingLimit||0)>0&&delivery>Number(d.shippingLimit))return fail("This discount does not apply to this shipping rate.");
  shipping=delivery;
 } else if(d.discountKind==="buy_x_get_y"){
  const buyRule={...d,scope:(d.buyProductIds?.length||d.buyCollectionIds?.length)?"products":"all",productIds:d.buyProductIds||[],collectionIds:d.buyCollectionIds||[]};
  const getIds=Array.isArray(d.getProductIds)?d.getProductIds.map(String):[],getQty=Math.max(1,Number(d.getQuantity||1));
  const isBuyEligible=line=>discountProductEligible(buyRule,line,catalogue);
  const buys=lines.map((line,index)=>({line,index})).filter(x=>isBuyEligible(x.line)).sort((a,b)=>Number(getIds.includes(String(a.line.id)))-Number(getIds.includes(String(b.line.id))));
  const buyQty=buys.reduce((n,x)=>n+x.line.qty,0),buyAmount=buys.reduce((n,x)=>n+x.line.total,0),buyMode=d.buyMode||"quantity",requiredQty=Math.max(1,Number(d.buyQuantity||1)),requiredAmount=Number(d.buyAmount||0);
  const rewardBuyQty=buys.reduce((n,x)=>n+(!getIds.length||getIds.includes(String(x.line.id))?x.line.qty:0),0);
  const rewardOutsideBuyQty=lines.reduce((n,line)=>n+((!getIds.length||getIds.includes(String(line.id)))&&!isBuyEligible(line)?line.qty:0),0);
  const rewardQty=rewardBuyQty+rewardOutsideBuyQty,overlap=rewardBuyQty>0,groupPool=overlap?buyQty+rewardOutsideBuyQty:buyQty;
  const groups=buyMode==="amount"?Math.min(Math.floor(buyAmount/Math.max(1,requiredAmount)),Math.floor(rewardQty/getQty)):Math.min(Math.floor(groupPool/(requiredQty+getQty)),Math.floor(rewardQty/getQty));
  if(groups<1)return fail("Your cart does not meet the Buy X requirements or has no eligible reward product.");
  const buyUnitsToConsume=buyMode==="amount"?null:groups*requiredQty,buyAmountToConsume=buyMode==="amount"?groups*requiredAmount:0;
  const consumed=new Map();let qtySlots=buyUnitsToConsume,amountCounted=0;
  for(const item of buys){let take=0;for(let i=0;i<item.line.qty;i++){if(buyMode==="amount"?amountCounted>=buyAmountToConsume:qtySlots<=0)break;take++;amountCounted+=Number(item.line.unit||item.line.total/Math.max(1,item.line.qty));if(buyMode!=="amount")qtySlots--;}if(take)consumed.set(item.index,take);if(buyMode==="amount"?amountCounted>=buyAmountToConsume:qtySlots<=0)break;}
  const rewards=lines.flatMap((line,index)=>{const qty=Math.max(0,line.qty-(consumed.get(index)||0));return (!getIds.length||getIds.includes(String(line.id)))?Array.from({length:qty},(_,i)=>({id:line.id,unit:line.unit,key:line.id+":"+String(line.variantId||"")+":"+i})):[];}).sort((a,b)=>a.unit-b.unit);
  const maxUses=Number(d.maxUsesPerOrder||0),targetRewards=groups*getQty;
  let remaining=maxUses>0?Math.min(targetRewards,maxUses):targetRewards,rewardCount=0;
  for(const item of rewards){if(remaining<=0)break;const cut=d.getValue==="free"?item.unit:d.getValue==="percentage"?item.unit*Math.min(100,Number(d.getAmount||0))/100:Math.min(item.unit,Number(d.getAmount||0));amount+=cut;discountedLines.push(item.key);remaining--;rewardCount++;}
  if(!rewardCount)return fail("Add an eligible reward product to your cart.");
 } else {
  const eligible=d.discountKind==="amount_off_products"?lines.filter(l=>discountProductEligible(d,l,catalogue)):lines;
  const base=eligible.reduce((n,l)=>n+l.total,0);
  if(d.discountKind==="amount_off_products"&&d.scope==="products"&&!base)return fail("Your cart does not contain products eligible for this discount.");
  const kind=d.valueType||((d.type==="fixed")?"fixed":"percentage"),value=Math.max(0,Number(d.value||0));
  amount=kind==="fixed"?Math.min(base,value):Math.round(base*Math.min(100,value)/100);
 }
 return {ok:true,amount:Math.min(itemsTotal,Math.round(amount*100)/100),shipping:Math.min(delivery,shipping),discountedLines,kind:d.discountKind||d.type,title:d.title||d.code||"Discount"};
}


function inventoryCatalogItems(catalogue){
 const items=[];
 for(const p of catalogue.products||[]){
  if(Array.isArray(p.variants)&&p.variants.length){for(const v of p.variants)items.push({productId:String(p.id),variantId:String(v.id),stock:Math.max(0,Math.floor(Number(v.stock)||0))});}
  else items.push({productId:String(p.id),variantId:"",stock:Math.max(0,Math.floor(Number(p.stock)||0))});
 }
 return items;
}
async function ensureInventory(env,catalogue){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS inventory (product_id TEXT NOT NULL, variant_id TEXT NOT NULL DEFAULT '', stock INTEGER NOT NULL CHECK(stock>=0), updated_at TEXT NOT NULL, PRIMARY KEY(product_id,variant_id))").run();
 const items=inventoryCatalogItems(catalogue);
 for(let i=0;i<items.length;i+=80){const batch=items.slice(i,i+80);await env.DB.batch(batch.map(x=>env.DB.prepare("INSERT OR IGNORE INTO inventory (product_id,variant_id,stock,updated_at) VALUES (?,?,?,?)").bind(x.productId,x.variantId,x.stock,new Date().toISOString())));}
}
async function readInventory(env,catalogue){
 await ensureInventory(env,catalogue);
 const result=await env.DB.prepare("SELECT product_id,variant_id,stock FROM inventory").all();
 return (result.results||[]).map(x=>({productId:x.product_id,variantId:x.variant_id,stock:Number(x.stock)}));
}
async function adminInventory(request,env){
 if(!await validAdminSession(request,env))return adminJson(request,{ok:false,error:"Unauthorized"},401);
 const catalogue=await getProducts(env);await ensureInventory(env,catalogue);
 if(request.method==="GET")return adminJson(request,{ok:true,items:await readInventory(env,catalogue)});
 const raw=await request.text();if(raw.length>32768)return adminJson(request,{ok:false,error:"Inventory update is too large."},413);
 let body={};try{body=JSON.parse(raw)}catch{return adminJson(request,{ok:false,error:"Invalid inventory update."},400)}
 if(!Array.isArray(body.items)||body.items.length>500)return adminJson(request,{ok:false,error:"Invalid inventory items."},400);
 const seen=new Set(),statements=[];
 for(const item of body.items){
  const productId=clean(item?.productId),variantId=clean(item?.variantId),stock=Number(item?.stock),key=productId+"::"+variantId;
  if(!productId||productId.length>128||variantId.length>128||seen.has(key)||!Number.isSafeInteger(stock)||stock<0||stock>1000000)return adminJson(request,{ok:false,error:"One or more inventory values are invalid. Refresh the admin page and try again."},400);
  seen.add(key);statements.push(env.DB.prepare("INSERT INTO inventory (product_id,variant_id,stock,updated_at) VALUES (?,?,?,?) ON CONFLICT(product_id,variant_id) DO UPDATE SET stock=excluded.stock,updated_at=excluded.updated_at").bind(productId,variantId,stock,new Date().toISOString()));
 }
 for(let i=0;i<statements.length;i+=80)await env.DB.batch(statements.slice(i,i+80));
 return adminJson(request,{ok:true,items:await readInventory(env,catalogue)});
}
async function adminProductCosts(request,env){
 if(!await validAdminSession(request,env))return adminJson(request,{ok:false,error:"Unauthorized"},401);
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS product_costs (product_id TEXT PRIMARY KEY, costs_json TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
 if(request.method==="GET"){
  const rows=await env.DB.prepare("SELECT product_id,costs_json FROM product_costs ORDER BY product_id").all();
  const items=(rows.results||[]).map(row=>{let costs=[];try{costs=JSON.parse(row.costs_json)}catch{}return {productId:row.product_id,items:Array.isArray(costs)?costs:[]};});
  return adminJson(request,{ok:true,items});
 }
 const raw=await request.text();
 if(raw.length>32768)return adminJson(request,{ok:false,error:"Production cost update is too large."},413);
 let body={};try{body=JSON.parse(raw)}catch{return adminJson(request,{ok:false,error:"Invalid production cost update."},400)}
 const productId=clean(body.productId);
 if(!productId||productId.length>128)return adminJson(request,{ok:false,error:"A valid product ID is required."},400);
 if(request.method==="DELETE"){
  await env.DB.prepare("DELETE FROM product_costs WHERE product_id=?").bind(productId).run();
  return adminJson(request,{ok:true,items:[]});
 }
 if(request.method!=="PUT")return adminJson(request,{ok:false,error:"Method not allowed."},405);
 if(!Array.isArray(body.items)||body.items.length>100)return adminJson(request,{ok:false,error:"Add no more than 100 cost items per product."},400);
 const items=[];
 for(const entry of body.items){
  const name=clean(entry?.name),cost=Number(entry?.cost);
  if(!name||name.length>80||!Number.isFinite(cost)||cost<0||cost>1000000000)return adminJson(request,{ok:false,error:"Each cost needs a name (up to 80 characters) and a valid non-negative amount."},400);
  items.push({name,cost:Math.round(cost*100)/100});
 }
 const now=new Date().toISOString();
 await env.DB.prepare("INSERT INTO product_costs (product_id,costs_json,updated_at) VALUES (?,?,?) ON CONFLICT(product_id) DO UPDATE SET costs_json=excluded.costs_json,updated_at=excluded.updated_at").bind(productId,JSON.stringify(items),now).run();
 return adminJson(request,{ok:true,items});
}
async function publicInventory(env){
 const catalogue=await getProducts(env);return json({ok:true,items:await readInventory(env,catalogue)});
}


async function ensureAnalyticsTables(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS dew_visitors (visitor_id TEXT PRIMARY KEY, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, last_path TEXT NOT NULL DEFAULT '')").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS dew_visitor_days (visitor_id TEXT NOT NULL, day TEXT NOT NULL, first_seen INTEGER NOT NULL, PRIMARY KEY(visitor_id,day))").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_dew_visitor_days_day ON dew_visitor_days(day)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS dew_page_views (id INTEGER PRIMARY KEY AUTOINCREMENT, visitor_id TEXT NOT NULL, path TEXT NOT NULL, day TEXT NOT NULL, created_at INTEGER NOT NULL)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_dew_page_views_created ON dew_page_views(created_at)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS dew_carts (cart_id TEXT PRIMARY KEY, visitor_id TEXT NOT NULL, items_json TEXT NOT NULL, cart_value REAL NOT NULL DEFAULT 0, customer_name TEXT NOT NULL DEFAULT '', customer_phone TEXT NOT NULL DEFAULT '', checkout_started INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', first_seen INTEGER NOT NULL, last_activity INTEGER NOT NULL, recovered_order TEXT NOT NULL DEFAULT '')").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_dew_carts_activity ON dew_carts(last_activity)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS dew_cart_recovery (token_hash TEXT PRIMARY KEY, cart_id TEXT NOT NULL, discount_code TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL, used_at INTEGER NOT NULL DEFAULT 0)").run();
}
function validAnalyticsId(value){return /^[a-zA-Z0-9_-]{16,64}$/.test(String(value||''));}
async function trackAnalytics(request,env){
 const origin=request.headers.get("Origin")||"";
 if(origin&&!ADMIN_ORIGINS.has(origin))return json({ok:false,error:"Origin not allowed."},403);
 if(!await consumeRateLimit(request,env,"analytics-track",180,15*60*1000))return json({ok:false,error:"Tracking rate limit reached."},429);
 const raw=await request.text();if(raw.length>12000)return json({ok:false,error:"Tracking request too large."},413);
 let body={};try{body=JSON.parse(raw)}catch{return json({ok:false,error:"Invalid tracking request."},400)}
 const visitorId=String(body.visitorId||"");
 if(!validAnalyticsId(visitorId))return json({ok:false,error:"Invalid visitor identifier."},400);
 const event=String(body.event||""),now=Date.now(),dayParts=cairoNowParts(),day=dayParts.year+"-"+dayParts.month+"-"+dayParts.day;
 const path=String(body.path||"/").slice(0,300);
 await ensureAnalyticsTables(env);
 await env.DB.prepare("INSERT INTO dew_visitors (visitor_id,first_seen,last_seen,last_path) VALUES (?,?,?,?) ON CONFLICT(visitor_id) DO UPDATE SET last_seen=excluded.last_seen,last_path=excluded.last_path").bind(visitorId,now,now,path).run();
 await env.DB.prepare("INSERT OR IGNORE INTO dew_visitor_days (visitor_id,day,first_seen) VALUES (?,?,?)").bind(visitorId,day,now).run();
 if(event==="pageview"){
  await env.DB.prepare("INSERT INTO dew_page_views (visitor_id,path,day,created_at) VALUES (?,?,?,?)").bind(visitorId,path,day,now).run();
  await env.DB.prepare("DELETE FROM dew_page_views WHERE created_at<?").bind(now-90*86400000).run();
  return json({ok:true});
 }
 if(event==="heartbeat")return json({ok:true});
 if(!["cart","checkout"].includes(event))return json({ok:false,error:"Unsupported tracking event."},400);
 if(event==="cart")return json({ok:true});
 const rawCart=body.cart&&typeof body.cart==="object"&&!Array.isArray(body.cart)?body.cart:{};
 const entries=Object.entries(rawCart).slice(0,40);
 const catalogue=await getProducts(env),products=(catalogue.products||[]).filter(p=>p.visible);
 const items=[];let cartValue=0;
 for(const [key,quantity] of entries){
  const bits=String(key).split("::"),productId=bits[0],variantId=bits[1]||"",qty=Math.floor(Number(quantity));
  if(!productId||!Number.isSafeInteger(qty)||qty<1||qty>99)continue;
  const p=products.find(x=>String(x.id)===productId),v=p?.variants?.find(x=>String(x.id)===variantId);
  if(!p||(variantId&&!v))continue;
  const base=Number(v?v.price:p.price)||0,sale=Number(v?v.salePrice:p.salePrice)||0,unit=sale>0&&sale<base?sale:base;
  const name=String(p.name||"Product")+(v?" · "+Object.values(v.options||{}).join(" / "):"");
  items.push({id:productId,variantId:variantId||null,name,qty,unit,total:unit*qty});cartValue+=unit*qty;
 }
 const cartId=visitorId;
 if(!items.length){
  await env.DB.prepare("UPDATE dew_carts SET items_json='[]',cart_value=0,status=CASE WHEN status='recovered' THEN status ELSE 'empty' END,last_activity=? WHERE cart_id=?").bind(now,cartId).run();
  return json({ok:true});
 }
 const name=event==="checkout"?String(body.customerName||"").trim().slice(0,80):"";
 const phone=event==="checkout"?String(body.customerPhone||"").replace(/\D/g,"").slice(0,15):"";
 if(!name||! /^(?:0|20)?1[0125][0-9]{8}$/.test(phone))return json({ok:true});
 await env.DB.prepare("INSERT INTO dew_carts (cart_id,visitor_id,items_json,cart_value,customer_name,customer_phone,checkout_started,status,first_seen,last_activity) VALUES (?,?,?,?,?,?,?, 'active',?,?) ON CONFLICT(cart_id) DO UPDATE SET items_json=excluded.items_json,cart_value=excluded.cart_value,customer_name=CASE WHEN excluded.customer_name<>'' THEN excluded.customer_name ELSE dew_carts.customer_name END,customer_phone=CASE WHEN excluded.customer_phone<>'' THEN excluded.customer_phone ELSE dew_carts.customer_phone END,checkout_started=MAX(dew_carts.checkout_started,excluded.checkout_started),status='active',last_activity=excluded.last_activity").bind(cartId,visitorId,JSON.stringify(items),cartValue,name,phone,event==="checkout"?1:0,now,now).run();
 return json({ok:true});
}
async function getAdminAnalytics(request,env){
 if(!await validAdminSession(request,env))return adminJson(request,{ok:false,error:"Unauthorized"},401);
 await ensureAnalyticsTables(env);
 const now=Date.now(),todayParts=cairoNowParts(),today=todayParts.year+"-"+todayParts.month+"-"+todayParts.day;
 const stale=now-30*60*1000,liveCutoff=now-5*60*1000,seriesStart=now-13*86400000;
 await env.DB.prepare("DELETE FROM dew_cart_recovery WHERE cart_id IN (SELECT cart_id FROM dew_carts WHERE customer_name='' OR customer_phone='')").run();
 await env.DB.prepare("DELETE FROM dew_carts WHERE customer_name='' OR customer_phone=''").run();
 await env.DB.prepare("UPDATE dew_carts SET status='abandoned' WHERE status='active' AND last_activity<?").bind(stale).run();
 const seriesStartDay=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(seriesStart));
 const [todayVisitors,liveVisitors,todayViews,series,carts]=await Promise.all([
  env.DB.prepare("SELECT COUNT(*) AS count FROM dew_visitor_days WHERE day=?").bind(today).first(),
  env.DB.prepare("SELECT COUNT(*) AS count FROM dew_visitors WHERE last_seen>=?").bind(liveCutoff).first(),
  env.DB.prepare("SELECT COUNT(*) AS count FROM dew_page_views WHERE day=?").bind(today).first(),
  env.DB.prepare("SELECT day,COUNT(*) AS visitors FROM dew_visitor_days WHERE day>=? GROUP BY day ORDER BY day").bind(seriesStartDay).all(),
  env.DB.prepare("SELECT cart_id,items_json,cart_value,customer_name,customer_phone,checkout_started,status,first_seen,last_activity FROM dew_carts WHERE status IN ('active','abandoned') AND customer_name<>'' AND customer_phone<>'' AND last_activity>=? ORDER BY last_activity DESC LIMIT 100").bind(now-30*86400000).all()
 ]);
 const rows=(carts.results||[]).map(x=>({id:x.cart_id,items:(()=>{try{return JSON.parse(x.items_json)}catch{return []}})(),value:Number(x.cart_value)||0,customerName:x.customer_name||"",customerPhone:x.customer_phone||"",checkoutStarted:!!x.checkout_started,status:x.last_activity<stale?"abandoned":"active",firstSeen:x.first_seen,lastActivity:x.last_activity}));
 const active=rows.filter(x=>x.status==="active"),abandoned=rows.filter(x=>x.status==="abandoned");
 return adminJson(request,{ok:true,asOf:now,today:{visitors:Number(todayVisitors?.count||0),live:Number(liveVisitors?.count||0),pageViews:Number(todayViews?.count||0)},series:(series.results||[]).map(x=>({day:x.day,visitors:Number(x.visitors||0)})),carts:rows,summary:{activeCarts:active.length,abandonedCarts:abandoned.length,checkoutStarted:rows.filter(x=>x.checkoutStarted).length,abandonedValue:abandoned.reduce((n,x)=>n+x.value,0)}});
}

async function deleteAbandonedCart(request,env){
 if(!await validAdminSession(request,env))return adminJson(request,{ok:false,error:"Unauthorized"},401);
 let body={};try{body=await request.json()}catch{return adminJson(request,{ok:false,error:"Invalid cart deletion request."},400)}
 const cartId=String(body.cartId||"").trim();
 if(!validAnalyticsId(cartId))return adminJson(request,{ok:false,error:"Invalid cart."},400);
 await ensureAnalyticsTables(env);
 const cart=await env.DB.prepare("SELECT status FROM dew_carts WHERE cart_id=?").bind(cartId).first();
 if(!cart||cart.status!=="abandoned")return adminJson(request,{ok:false,error:"This abandoned cart is no longer available."},404);
 await env.DB.prepare("DELETE FROM dew_cart_recovery WHERE cart_id=?").bind(cartId).run();
 await env.DB.prepare("DELETE FROM dew_carts WHERE cart_id=? AND status='abandoned'").bind(cartId).run();
 return adminJson(request,{ok:true});
}

async function createCartRecovery(request,env){
 if(!await validAdminSession(request,env))return adminJson(request,{ok:false,error:"Unauthorized"},401);
 let body={};try{body=await request.json()}catch{return adminJson(request,{ok:false,error:"Invalid recovery request."},400)}
 const cartId=String(body.cartId||"").trim(),discountCode=String(body.discountCode||"").trim().toUpperCase();
 if(!validAnalyticsId(cartId))return adminJson(request,{ok:false,error:"Invalid cart."},400);
 await ensureAnalyticsTables(env);
 const cart=await env.DB.prepare("SELECT status,customer_phone,items_json FROM dew_carts WHERE cart_id=?").bind(cartId).first();
 if(!cart||cart.status!=="abandoned")return adminJson(request,{ok:false,error:"This cart is no longer available for recovery."},404);
 const phone=String(cart.customer_phone||"").replace(/[^0-9]/g,"");
 if(!/^(?:0|20)?1[0125][0-9]{8}$/.test(phone))return adminJson(request,{ok:false,error:"The customer has not entered a valid phone number at checkout yet."},400);
 let saved=[];try{saved=JSON.parse(cart.items_json||"[]")}catch{}
 if(!Array.isArray(saved)||!saved.length)return adminJson(request,{ok:false,error:"This cart has no recoverable items."},400);
 if(discountCode){const catalogue=await getProducts(env),discounts=Array.isArray(catalogue.discounts)?catalogue.discounts:[];if(!discounts.some(d=>d.active&&d.method!=="automatic"&&discountDateState(d)&&String(d.code||"").toUpperCase()===discountCode))return adminJson(request,{ok:false,error:"That discount code is not currently active. Choose another code or continue without a discount."},400);}
 const token=randomToken(),expires=Date.now()+7*86400000;
 await env.DB.prepare("INSERT INTO dew_cart_recovery (token_hash,cart_id,discount_code,expires_at,used_at) VALUES (?,?,?,?,0)").bind(await digest(token),cartId,discountCode,expires).run();
 return adminJson(request,{ok:true,token,phone,expiresAt:expires});
}
async function getCartRecovery(request,env){
 const token=new URL(request.url).searchParams.get("token")||"";
 if(!/^[a-f0-9]{48,128}$/i.test(token))return json({ok:false,error:"This recovery link is invalid or expired."},400);
 await ensureAnalyticsTables(env);
 const row=await env.DB.prepare("SELECT r.cart_id,r.discount_code,r.expires_at,r.used_at,c.items_json,c.status FROM dew_cart_recovery r JOIN dew_carts c ON c.cart_id=r.cart_id WHERE r.token_hash=?").bind(await digest(token)).first();
 if(!row||Number(row.expires_at)<=Date.now()||Number(row.used_at)!==0||!["abandoned","active"].includes(row.status))return json({ok:false,error:"This recovery link is invalid, expired, or already used."},404);
 let saved=[];try{saved=JSON.parse(row.items_json||"[]")}catch{}
 const items=saved.filter(x=>x&&typeof x.id==="string"&&Number.isSafeInteger(Number(x.qty))&&Number(x.qty)>0&&Number(x.qty)<=99).map(x=>({id:x.id,variantId:x.variantId||"",qty:Number(x.qty)}));
 if(!items.length)return json({ok:false,error:"The saved cart is no longer available."},404);
 return json({ok:true,items,discountCode:row.discount_code||""});
}


const WHATSAPP_POLL_NAME = "تأكيد طلبك من DEW Skincare 💚";
const WHATSAPP_POLL_OPTIONS = ["تأكيد الطلب 💚", "إلغاء الطلب"];

async function ensureWhatsAppOutbox(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS dew_whatsapp_outbox (order_number TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL, lease_until INTEGER NOT NULL DEFAULT 0, text_message_id TEXT, poll_message_id TEXT UNIQUE, last_error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
  const outboxColumns = await db.prepare("PRAGMA table_info(dew_whatsapp_outbox)").all();
  if (!(outboxColumns.results || []).some(column => column.name === "idempotency_generation")) {
    await db.prepare("ALTER TABLE dew_whatsapp_outbox ADD COLUMN idempotency_generation INTEGER NOT NULL DEFAULT 0").run();
  }
  await db.prepare("CREATE TABLE IF NOT EXISTS dew_whatsapp_followups (id TEXT PRIMARY KEY, order_number TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER NOT NULL, lease_until INTEGER NOT NULL DEFAULT 0, message_id TEXT, last_error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(order_number,kind))").run();
}

function whatsappChatId(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("0020")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = "20" + digits.slice(1);
  if (/^1[0125]\d{8}$/.test(digits)) digits = "20" + digits;
  return /^201[0125]\d{8}$/.test(digits) ? digits + "@c.us" : "";
}

function buildWhatsAppOrderMessage(order) {
  const customer = order.customer || {};
  const name = [customer.first, customer.last].filter(Boolean).join(" ") || "عميلتنا العزيزة";
  const lines = (Array.isArray(order.lines) ? order.lines : [])
    .map(line => "• " + (line.name || "منتج") + " × " + Number(line.qty || 0))
    .join("\n") || "تفاصيل المنتجات غير متاحة";
  const address = [customer.address, order.area].filter(Boolean).join("، ");
  return "أهلاً " + name + " 💚\n\n" +
    "شكراً لطلبك من DEW Skincare! ✨\n\n" +
    "دي تفاصيل طلبك:\n" +
    "🧾 رقم الطلب: " + (order.number || "—") + "\n\n" +
    "🛍️ المنتجات:\n" + lines + "\n\n" +
    "💰 إجمالي الطلب: " + money(Number(order.total || 0)) + "\n" +
    "📍 عنوان التوصيل: " + (address || "غير مسجل") + "\n\n" +
    "علشان نبدأ تجهيز طلبك، اختاري «تأكيد الطلب 💚» من الاستفتاء التالي.\n" +
    "لو محتاجة تعدّلي أي تفاصيل، ابعتي لنا قبل التأكيد.\n\n" +
    "شكراً لاختيارك DEW Skincare 🌿";
}

async function sendOpenWaMessage(env, sessionId, endpoint, payload, idempotencyKey) {
  if (!env.VPC_SERVICE || !env.OPENWA_API_KEY || !sessionId) {
    throw new Error("OpenWA is not configured on the orders Worker.");
  }
  const response = await env.VPC_SERVICE.fetch(
    "http://localhost:2785/api/sessions/" + encodeURIComponent(sessionId) + "/messages/" + endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-API-Key": env.OPENWA_API_KEY,
        "X-Requested-With": "OpenWA-Dashboard",
        "Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify(payload)
    }
  );
  let result = {};
  try { result = await response.json(); } catch {}
  if (!response.ok || !result.messageId) {
    const error = new Error("OpenWA " + endpoint + " failed (" + response.status + ")" +
      (result.code ? " [" + String(result.code).slice(0, 64) + "]" : "") + ": " +
      String(result.message || result.error || "No message ID returned").slice(0, 300));
    error.code = typeof result.code === "string" ? result.code : "";
    error.status = response.status;
    throw error;
  }
  return result;
}

async function processWhatsAppOutboxJob(env, job) {
  const db = env.DB;
  const now = Date.now();
  const leaseUntil = now + 2 * 60 * 1000;
  const claim = await db.prepare(
    "UPDATE dew_whatsapp_outbox SET status='sending', attempts=attempts+1, lease_until=?, updated_at=? WHERE order_number=? AND ((status IN ('pending','retry') AND next_attempt_at<=?) OR (status='sending' AND lease_until<?))"
  ).bind(leaseUntil, new Date(now).toISOString(), job.order_number, now, now).run();
  if (!claim.meta || Number(claim.meta.changes || 0) !== 1) return;

  let outbox = await db.prepare("SELECT * FROM dew_whatsapp_outbox WHERE order_number=?")
    .bind(job.order_number).first();
  try {
    const orderRow = await db.prepare("SELECT order_json FROM orders WHERE order_number=?")
      .bind(job.order_number).first();
    if (!orderRow) throw new Error("Order row was not found.");
    const order = JSON.parse(orderRow.order_json);
    const chatId = whatsappChatId(order.customer && (order.customer.whatsapp || order.customer.phone));
    if (!chatId) throw new Error("Customer phone is not a valid Egyptian WhatsApp number.");

    const idempotencyBase = "dew-" + String(job.order_number).replace(/[^a-z0-9]/gi, "").toLowerCase();
    const idempotencyGeneration = Number(outbox.idempotency_generation || 0);
    const idempotencySuffix = idempotencyGeneration ? "-g" + idempotencyGeneration : "";
    if (!outbox.text_message_id) {
      const textResult = await sendOpenWaMessage(
        env,
        env.OPENWA_SESSION_ID,
        "send-text",
        { chatId, text: buildWhatsAppOrderMessage(order) },
        idempotencyBase + "-text" + idempotencySuffix
      );
      await db.prepare("UPDATE dew_whatsapp_outbox SET text_message_id=?, updated_at=? WHERE order_number=?")
        .bind(String(textResult.messageId), new Date().toISOString(), job.order_number).run();
      outbox.text_message_id = String(textResult.messageId);
    }

    if (!outbox.poll_message_id) {
      const pollResult = await sendOpenWaMessage(
        env,
        env.OPENWA_SESSION_ID,
        "send-poll",
        {
          chatId,
          name: WHATSAPP_POLL_NAME,
          options: WHATSAPP_POLL_OPTIONS,
          allowMultipleAnswers: false
        },
        idempotencyBase + "-poll" + idempotencySuffix
      );
      await db.prepare("UPDATE dew_whatsapp_outbox SET poll_message_id=?, status='sent', lease_until=0, last_error=NULL, updated_at=? WHERE order_number=?")
        .bind(String(pollResult.messageId), new Date().toISOString(), job.order_number).run();
    } else {
      await db.prepare("UPDATE dew_whatsapp_outbox SET status='sent', lease_until=0, last_error=NULL, updated_at=? WHERE order_number=?")
        .bind(new Date().toISOString(), job.order_number).run();
    }
  } catch (error) {
    const latest = await db.prepare("SELECT attempts FROM dew_whatsapp_outbox WHERE order_number=?")
      .bind(job.order_number).first();
    const attempts = Number(latest && latest.attempts || 1);
    const outcomeUnknown = error && error.code === "IDEMPOTENCY_OUTCOME_UNKNOWN";
    const failed = outcomeUnknown || attempts >= 8;
    const delay = Math.min(30 * 60 * 1000, 15 * 1000 * Math.pow(2, Math.min(7, Math.max(0, attempts - 1))));
    const failureMessage = String(error && error.message || error).slice(0, 500);
    await db.prepare("UPDATE dew_whatsapp_outbox SET status=?, next_attempt_at=?, lease_until=0, last_error=?, updated_at=? WHERE order_number=?")
      .bind(failed ? "failed" : "retry", outcomeUnknown ? Date.now() : Date.now() + delay,
        failureMessage, new Date().toISOString(), job.order_number).run();
    if (outcomeUnknown) console.error("DEW WhatsApp send outcome is unknown; manual chat verification is required before retry", job.order_number);
    console.error("DEW WhatsApp order notification failed", job.order_number, error);
  }
}

function buildWhatsAppFollowupMessage(order, kind) {
  const customer = order.customer || {};
  const name = [customer.first, customer.last].filter(Boolean).join(" ") || "عميلتنا العزيزة";
  if (kind === "confirmed") {
    return "أهلاً " + name + " 💚\n\n" +
      "شكراً لتأكيد طلبك من DEW Skincare! ✨\n\n" +
      "تم تأكيد طلبك بنجاح، وهنبدأ نجهزه بعناية علشان يصلك لحد باب بيتك في أسرع وقت.\n\n" +
      "بنشكرِك على ثقتك في DEW 🌿";
  }
  return "أهلاً " + name + " 💚\n\n" +
    "وصلنا إلغاء طلبك من DEW Skincare.\n\n" +
    "بنعتذر إننا مش هنكون معاكي في الطلب ده المرة دي، ونتمنى نشوفك قريب تاني 💚\n\n" +
    "لو كان الإلغاء بالخطأ أو حابة تطلبي في أي وقت، إحنا دايماً هنا لمساعدتك.\n\n" +
    "شكراً لاهتمامك بـ DEW Skincare 🌿";
}
async function processWhatsAppFollowupJob(env, job) {
  const db=env.DB,now=Date.now(),leaseUntil=now+2*60*1000;
  const claim=await db.prepare("UPDATE dew_whatsapp_followups SET status='sending',attempts=attempts+1,lease_until=?,updated_at=? WHERE id=? AND ((status IN ('pending','retry') AND next_attempt_at<=?) OR (status='sending' AND lease_until<?))").bind(leaseUntil,new Date(now).toISOString(),job.id,now,now).run();
  if(!claim.meta||Number(claim.meta.changes||0)!==1)return;
  const row=await db.prepare("SELECT * FROM dew_whatsapp_followups WHERE id=?").bind(job.id).first();
  try {
    const orderRow=await db.prepare("SELECT order_json FROM orders WHERE order_number=?").bind(job.order_number).first();
    if(!orderRow)throw new Error("Order row was not found.");
    const order=JSON.parse(orderRow.order_json),chatId=whatsappChatId(order.customer&&(order.customer.whatsapp||order.customer.phone));
    if(!chatId)throw new Error("Customer phone is not a valid Egyptian WhatsApp number.");
    const base="dew-"+String(job.order_number).replace(/[^a-z0-9]/gi,"").toLowerCase();
    const result=await sendOpenWaMessage(env,env.OPENWA_SESSION_ID,"send-text",{chatId,text:buildWhatsAppFollowupMessage(order,row.kind)},base+"-"+row.kind);
    await db.prepare("UPDATE dew_whatsapp_followups SET status='sent',message_id=?,lease_until=0,last_error=NULL,updated_at=? WHERE id=?").bind(String(result.messageId),new Date().toISOString(),job.id).run();
  } catch(error) {
    const latest=await db.prepare("SELECT attempts FROM dew_whatsapp_followups WHERE id=?").bind(job.id).first();
    const attempts=Number(latest&&latest.attempts||1),failed=attempts>=8;
    const delay=Math.min(30*60*1000,15*1000*Math.pow(2,Math.min(7,Math.max(0,attempts-1))));
    await db.prepare("UPDATE dew_whatsapp_followups SET status=?,next_attempt_at=?,lease_until=0,last_error=?,updated_at=? WHERE id=?").bind(failed?"failed":"retry",Date.now()+delay,String(error&&error.message||error).slice(0,500),new Date().toISOString(),job.id).run();
    console.error("DEW WhatsApp follow-up failed",job.order_number,row&&row.kind,error);
  }
}
async function drainWhatsAppOutbox(env) {
  if(!env.DB)return;
  await ensureWhatsAppOutbox(env.DB);
  const now=Date.now();
  const jobs=await env.DB.prepare("SELECT order_number FROM dew_whatsapp_outbox WHERE ((status IN ('pending','retry') AND next_attempt_at<=?) OR (status='sending' AND lease_until<?)) ORDER BY created_at LIMIT 10").bind(now,now).all();
  for(const job of jobs.results||[])await processWhatsAppOutboxJob(env,job);
  const followups=await env.DB.prepare("SELECT id,order_number FROM dew_whatsapp_followups WHERE ((status IN ('pending','retry') AND next_attempt_at<=?) OR (status='sending' AND lease_until<?)) ORDER BY created_at LIMIT 10").bind(now,now).all();
  for(const job of followups.results||[])await processWhatsAppFollowupJob(env,job);
}

async function createOrder(request, env, ctx) {
  const rawBody=await request.text();
  if(rawBody.length>32768)return json({ok:false,error:"Your order is too large. Please remove some items and try again."},413);
  /** @type {Record<string, any>} */ let body={};try{body=JSON.parse(rawBody)}catch{return json({ok:false,error:"Invalid order request. Please refresh and try again."},400)}

  if(!body||typeof body!=="object"||Array.isArray(body))return json({ok:false,error:"Invalid order request. Please refresh and try again."},400);
  // Validate a supplied recovery link before doing any order work. It is claimed again
  // conditionally inside the atomic order batch to prevent concurrent reuse.
  const recoveryToken=typeof body.recoveryToken==="string"?body.recoveryToken:"";
  let recoveryTokenHash="";
  if(body.recoveryToken){
    if(!/^[a-f0-9]{48,128}$/i.test(recoveryToken))return json({ok:false,error:"This recovery link is invalid, expired, or already used."},400);
    await ensureAnalyticsTables(env);
    recoveryTokenHash=await digest(recoveryToken);
    const recovery=await env.DB.prepare("SELECT r.cart_id,r.expires_at,r.used_at,c.status FROM dew_cart_recovery r JOIN dew_carts c ON c.cart_id=r.cart_id WHERE r.token_hash=?").bind(recoveryTokenHash).first();
    if(!recovery||Number(recovery.expires_at)<=Date.now()||Number(recovery.used_at)!==0||!["abandoned","active"].includes(recovery.status))return json({ok:false,error:"This recovery link is invalid, expired, or already used."},409);
  }
  const customer = body.customer || {};
  const first=clean(customer.first), last=clean(customer.last), phone=clean(customer.phone), whatsapp=clean(customer.whatsapp||customer.phone), address=clean(customer.address), note=clean(customer.note).slice(0,500);
  if (!first || !last || phone.replace(/\D/g,"").length < 8 || address.length < 6) return json({ok:false,error:"Please check your delivery details."},400);
  if (!whatsappChatId(whatsapp)) return json({ok:false,error:"Please enter a valid Egyptian WhatsApp number."},400);
  const catalogue=await getProducts(env);
  await ensureInventory(env,catalogue);
  const settings=catalogue.settings||{};
  const deliveryAreas=Array.isArray(settings.deliveryAreas)?settings.deliveryAreas:[
    {id:"cairo",name:"Cairo & Giza",fee:Number(settings.deliveryCairo||0),enabled:true},
    {id:"alex",name:"Alexandria",fee:Number(settings.deliveryAlex||0),enabled:true}
  ];
  const requestedAreaId=clean(body.area);
  const requestedAreaName=clean(body.areaName).toLocaleLowerCase();
  const selectedArea=deliveryAreas.find(x=>x.enabled!==false&&String(x.id??"").trim()===requestedAreaId)
    || deliveryAreas.find(x=>x.enabled!==false&&requestedAreaName&&clean(x.name).toLocaleLowerCase()===requestedAreaName);
  if (!selectedArea) return json({ok:false,error:"Choose a valid delivery area."},400);
  const paymentMethod=String(body.paymentMethod||"cod").toLowerCase();
  const paymentSettings=settings;
  if (!["cod","instapay"].includes(paymentMethod)) return json({ok:false,error:"Choose a valid payment method."},400);
  if (paymentMethod==="cod" && paymentSettings.codEnabled===false) return json({ok:false,error:"Cash on Delivery is currently unavailable."},400);
  if (paymentMethod==="instapay" && (paymentSettings.instapayEnabled===false || !clean(paymentSettings.instapayNumber))) return json({ok:false,error:"InstaPay is currently unavailable."},400);
  if (!Array.isArray(body.lines) || !body.lines.length) return json({ok:false,error:"Your cart is empty."},400);
  if (body.lines.length>40) return json({ok:false,error:"Your cart has too many separate items. Please review it and try again."},400);
  const products=(catalogue.products||[]).filter(p=>p.visible);
  const aggregatedItems=new Map();
  for(const item of body.lines){
    if(!item||typeof item!=="object")return json({ok:false,error:"One of the products is invalid. Please refresh your cart."},409);
    const id=clean(item.id),variantId=clean(item.variantId),qty=Number(item.qty);
    if(!id||!Number.isSafeInteger(qty)||qty<1||qty>99)return json({ok:false,error:"One of the product quantities is invalid. Please update your cart."},409);
    const key=JSON.stringify([id,variantId]);
    const existing=aggregatedItems.get(key)||{id,variantId,qty:0};
    existing.qty+=qty;
    if(existing.qty>99)return json({ok:false,error:"The quantity for one product is too high. Please update your cart."},409);
    aggregatedItems.set(key,existing);
  }
  const lines=[];
  for(const item of aggregatedItems.values()){
    const p=products.find(x=>String(x.id)===item.id);
    const variant=p?.variants?.find(v=>String(v.id)===item.variantId);
    const hasVariants=Array.isArray(p?.variants)&&p.variants.length>0;
    const qty=item.qty;
    if(!p||(hasVariants&&!variant)||(!hasVariants&&item.variantId))return json({ok:false,error:"One of the products or selected options is unavailable. Please refresh your cart."},409);
    const stockRow=await env.DB.prepare("SELECT stock FROM inventory WHERE product_id=? AND variant_id=?").bind(String(p.id),variant?String(variant.id):"").first();
    const stock=Number(stockRow?.stock);
    if(!Number.isSafeInteger(stock)||qty>stock)return json({ok:false,error:"The selected option does not have enough stock. Please update your cart."},409);
    const basePrice=variant?Number(variant.price||0):Number(p.price||0);
    const salePrice=variant?Number(variant.salePrice||0):Number(p.salePrice||0);
    const unit=salePrice>0&&salePrice<basePrice?salePrice:basePrice;
    const variantLabel=variant?" · "+Object.values(variant.options||{}).join(" / "):"";
    lines.push({id:p.id,variantId:variant?.id||null,options:variant?.options||{},name:p.name+variantLabel,qty,unit,originalUnit:basePrice,total:unit*qty});
  }
  const itemsTotal=lines.reduce((n,l)=>n+l.total,0);
  const originalItemsTotal=lines.reduce((n,l)=>n+(Number(l.originalUnit??l.unit)||0)*l.qty,0);
  const productSaleDiscount=Math.max(0,Math.round((originalItemsTotal-itemsTotal)*100)/100);
  const minimumOrder=Math.max(250,Number(settings.minOrder)||0);
  let delivery=Math.max(0,Number(selectedArea.fee)||0);
  const code=clean(body.promoCode).toUpperCase();
  const customerPhone=normalizeEgyptPhone(phone);
  const priorRows=await env.DB.prepare("SELECT order_json FROM orders").all();
  const priorOrderList=(priorRows.results||[]).map(row=>{try{return JSON.parse(row.order_json)}catch{return null}}).filter(Boolean);
  const priorOrders=priorOrderList.filter(o=>normalizeEgyptPhone(o.customer?.phone)===customerPhone).length;
  const discounts=Array.isArray(catalogue.discounts)?catalogue.discounts:[];
  let promo=code?discounts.find(d=>d.active&&d.method!=="automatic"&&String(d.code||"").toUpperCase()===code):null;
  if(code&&!promo)return json({ok:false,error:"That discount code is invalid or inactive."},400);
  if(!promo){const offer=settings.offer||{};const cairoDay=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());const offerLive=offer.show!==false&&offer.active!==false&&(!offer.startDate||cairoDay>=offer.startDate)&&(!offer.endDate||cairoDay<=offer.endDate);const selected=offerLive&&offer.type==="automatic"?discounts.find(d=>String(d.id)===String(offer.automaticDiscountId)&&d.active&&d.method==="automatic"&&discountDateState(d)):null;promo=selected||discounts.find(d=>d.active&&d.method==="automatic"&&discountDateState(d));}
  let discount=0,shippingDiscount=0,promoCode=null,discountInfo=null;
  if(promo){
    const usedThisDiscount=o=>(!!promo.id&&String(o.discountInfo?.id||"")===String(promo.id))||(!!promo.code&&String(o.promoCode||"").toUpperCase()===String(promo.code).toUpperCase());
    const discountUses=priorOrderList.filter(usedThisDiscount).length;
    const customerDiscountUses=priorOrderList.filter(o=>normalizeEgyptPhone(o.customer?.phone)===customerPhone&&usedThisDiscount(o)).length;
    const result=calculateDiscount(promo,lines,itemsTotal,delivery,catalogue,{first,last,phone},priorOrders,discountUses,customerDiscountUses);
    if(!result.ok){
      if(promo.method==="automatic")promo=null;
      else return json({ok:false,error:result.error},400);
    }else{
      discount=result.amount;
      shippingDiscount=result.shipping;
      delivery=Math.max(0,delivery-shippingDiscount);
      promoCode=promo.method==="automatic"?"":promo.code;
      discountInfo={id:promo.id||"",title:result.title,kind:result.kind,method:promo.method||"code",amount:result.amount,shipping:result.shipping,discountedLines:result.discountedLines||[]};
    }
  }
  const itemsAfterDiscount=Math.max(0,Math.round((itemsTotal-discount)*100)/100);
  if(itemsAfterDiscount<minimumOrder)return json({ok:false,error:"Minimum order is "+money(minimumOrder)+" after discounts (delivery excluded). Your products total is "+money(itemsAfterDiscount)+"."},400);
  const total=Math.max(0,Math.round((itemsTotal+delivery-discount)*100)/100);
  const now=new Date();
  // Stock deduction, order numbering and order creation are one atomic D1 batch.
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS order_counter (id INTEGER PRIMARY KEY CHECK (id = 1), last_number INTEGER NOT NULL)").run();
  await env.DB.prepare("INSERT OR IGNORE INTO order_counter (id, last_number) VALUES (1, 999)").run();
  // A CHECK constraint deliberately aborts the whole D1 batch if any stock update fails.
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS inventory_abort (id INTEGER PRIMARY KEY CHECK (id = 0))").run();
  const order={
    number:"__DEW_ORDER_NUMBER__",date:now.toISOString(),status:"Pending",confirmationStatus:"Not Yet",paymentMethod,paymentStatus:paymentMethod==="instapay"?"Awaiting InstaPay payment":"Unpaid (COD)",fulfillmentStatus:"Pending",trackingNumber:"",
    lines,itemsTotal,originalItemsTotal,productSaleDiscount,delivery,discount,shippingDiscount,promoCode,discountInfo,total,area:selectedArea.name,areaId:selectedArea.id,
    customer:{first,last,phone,whatsapp,address,note}
  };
  await ensureWhatsAppOutbox(env.DB);
  const statements=[];
  if(recoveryTokenHash){
    // Claim exactly once inside the same D1 batch as stock deduction and order creation.
    // The following CHECK-constraint guard aborts the whole batch if another request won.
    statements.push(env.DB.prepare("UPDATE dew_cart_recovery SET used_at=? WHERE token_hash=? AND expires_at>? AND used_at=0 AND EXISTS (SELECT 1 FROM dew_carts WHERE dew_carts.cart_id=dew_cart_recovery.cart_id AND dew_carts.status IN ('abandoned','active'))")
      .bind(Date.now(),recoveryTokenHash,Date.now()));
    statements.push(env.DB.prepare("INSERT INTO inventory_abort (id) SELECT 1 WHERE changes()=0"));
  }
  for(const line of lines){
    statements.push(env.DB.prepare("UPDATE inventory SET stock=stock-?,updated_at=? WHERE product_id=? AND variant_id=? AND stock>=?")
      .bind(line.qty,now.toISOString(),String(line.id),String(line.variantId||""),line.qty));
    statements.push(env.DB.prepare("INSERT INTO inventory_abort (id) SELECT 1 WHERE changes()=0"));
  }
  statements.push(env.DB.prepare("UPDATE order_counter SET last_number=last_number+1 WHERE id=1"));
  const orderInsertIndex=statements.length;
  statements.push(env.DB.prepare("INSERT INTO orders (order_number,created_at,total,order_json) SELECT 'DEW#'||last_number,?,?,json_set(?, '$.number', 'DEW#'||last_number) FROM order_counter WHERE id=1 RETURNING order_number,order_json")
    .bind(order.date,total,JSON.stringify(order)));
  // Give the customer two minutes after checkout before the first WhatsApp message.
  const whatsappFirstMessageAt = now.getTime() + 2 * 60 * 1000;
  statements.push(env.DB.prepare("INSERT OR IGNORE INTO dew_whatsapp_outbox (order_number,status,attempts,next_attempt_at,lease_until,created_at,updated_at) SELECT 'DEW#'||last_number,'pending',0,?,0,?,? FROM order_counter WHERE id=1")
    .bind(whatsappFirstMessageAt,now.toISOString(),now.toISOString()));
  if(recoveryTokenHash){
    statements.push(env.DB.prepare("UPDATE dew_carts SET status='recovered',recovered_order=(SELECT order_number FROM orders WHERE order_number=(SELECT 'DEW#'||last_number FROM order_counter WHERE id=1)),last_activity=? WHERE cart_id=(SELECT cart_id FROM dew_cart_recovery WHERE token_hash=?)")
      .bind(Date.now(),recoveryTokenHash));
  }
  let transactionResults;try{transactionResults=await env.DB.batch(statements);}catch(e){
    console.error("Atomic stock/order transaction failed",e);
    if(recoveryTokenHash){
      try{
        const state=await env.DB.prepare("SELECT r.expires_at,r.used_at,c.status FROM dew_cart_recovery r JOIN dew_carts c ON c.cart_id=r.cart_id WHERE r.token_hash=?").bind(recoveryTokenHash).first();
        if(!state||Number(state.expires_at)<=Date.now()||Number(state.used_at)!==0||!["abandoned","active"].includes(state.status))
          return json({ok:false,error:"This recovery link is invalid, expired, or already used. Please contact Dew if you still need help with your cart."},409);
      }catch(checkError){console.error("Recovery token status check failed",checkError);}
    }
    return json({ok:false,error:"One or more items were just purchased or no longer have enough stock. Please refresh your cart and try again."},409);
  }
  const inserted=transactionResults?.[orderInsertIndex]?.results?.[0];
  if(!inserted?.order_number)return json({ok:false,error:"The order could not be confirmed. Please contact Dew before placing it again."},500);
  const number=inserted.order_number;order.number=number;
  if(validAnalyticsId(body.visitorId)){try{await ensureAnalyticsTables(env);await env.DB.prepare("UPDATE dew_carts SET status='recovered',recovered_order=?,last_activity=? WHERE cart_id=?").bind(number,Date.now(),String(body.visitorId)).run();}catch(e){console.error("Cart recovery tracking failed",e);}}
  try { await notifyTelegram(order,env,settings); } catch(e) { console.error("Telegram notification failed",e); }
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(drainWhatsAppOutbox(env).catch(e => console.error("WhatsApp outbox drain failed", e)));
  }
  return json({ok:true,order},201);
}


async function createWelcomeLead(request,env){
 const origin=request.headers.get("Origin")||"";if(origin&&!ADMIN_ORIGINS.has(origin))return json({ok:false,error:"Origin not allowed."},403);
 const rawBody=await request.text();if(rawBody.length>4096)return json({ok:false,error:"Please enter your name and phone number."},413);
 /** @type {Record<string, any>} */ let body={};try{body=JSON.parse(rawBody)}catch{return json({ok:false,error:"Please enter your name and phone number."},400)}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({ok:false,error:"Please enter your name and phone number."},400);
 const name=clean(body.name).slice(0,80);let digits=clean(body.phone).replace(/\D/g,"");
 if(digits.startsWith("0020"))digits="0"+digits.slice(4);else if(digits.startsWith("20")&&digits.length===12)digits="0"+digits.slice(2);
 if(!name||!/^01[0125]\d{8}$/.test(digits))return json({ok:false,error:"Please enter a valid Egyptian mobile number."},400);
 const now=new Date().toISOString();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS welcome_leads (phone TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, offer_title TEXT NOT NULL DEFAULT '', offer_type TEXT NOT NULL DEFAULT 'promo_code')").run();
 await env.DB.prepare("INSERT INTO welcome_leads (phone,name,created_at,updated_at,offer_title,offer_type) VALUES (?,?,?,?,?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name,updated_at=excluded.updated_at,offer_title=excluded.offer_title,offer_type=excluded.offer_type").bind(digits,name,now,now,clean(body.offerTitle).slice(0,120),body.offerType==="automatic"?"automatic":"promo_code").run();
 return json({ok:true});
}
async function getWelcomeLeads(request,env){
 if(!await validAdminSession(request,env))return adminJson(request,{ok:false,error:"Unauthorized"},401);
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS welcome_leads (phone TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, offer_title TEXT NOT NULL DEFAULT '', offer_type TEXT NOT NULL DEFAULT 'promo_code')").run();
 const result=await env.DB.prepare("SELECT phone,name,created_at,updated_at,offer_title,offer_type FROM welcome_leads ORDER BY updated_at DESC").all();
 return adminJson(request,{ok:true,leads:result.results||[]});
}
async function getInstagramRecent(request, env) {
  const token = clean(env.INSTAGRAM_ACCESS_TOKEN);
  if (!token) return json({ok:false,error:"Instagram access is not configured on the Worker."},503);
  const accountId = "17841447682116140";
  const endpoint = new URL("https://graph.facebook.com/v27.0/" + accountId + "/media");
  endpoint.searchParams.set("fields","id,caption,media_type,media_product_type,media_url,permalink,thumbnail_url,timestamp");
  const requestedLimit = Number(new URLSearchParams(new URL(request.url).search).get("limit")) || 3;
  const postLimit = Math.max(1,Math.min(25,Math.floor(requestedLimit)));
  endpoint.searchParams.set("limit",String(postLimit));
  const response = await fetch(endpoint.toString(), {
    method:"GET",
    headers:{Authorization:"Bearer " + token,"Accept":"application/json"}
  });
  let payload = {};
  try { payload = await response.json(); } catch {}
  if (!response.ok || payload.error) {
    const error = payload.error || {};
    console.error("Instagram Graph API request failed", {status:response.status,code:error.code,subcode:error.error_subcode});
    return json({
      ok:false,
      error:"Instagram could not return posts. Check the Worker token and Instagram account permissions.",
      metaCode:error.code ?? null,
      metaSubcode:error.error_subcode ?? null
    },502);
  }
  const posts = Array.isArray(payload.data) ? payload.data.slice(0,postLimit).map(post => ({
    id:post.id || "",
    caption:post.caption || "",
    mediaType:post.media_type || "",
    mediaProductType:post.media_product_type || "",
    mediaUrl:post.media_url || "",
    thumbnailUrl:post.thumbnail_url || "",
    permalink:post.permalink || "",
    timestamp:post.timestamp || ""
  })) : [];
  return json({ok:true,username:"dew_skincaree",posts});
}

export default {
  async fetch(request,env,ctx) {
    if (request.method==="OPTIONS") return new Response(null,{status:204,headers:{...cors,...SECURITY_HEADERS}});
    const url=new URL(request.url), path=url.pathname.replace(/\/$/,"");
    try {
      if (path==="/api/health" && request.method==="GET") return json({ok:true,service:"Dew Orders API"});
      if(path==="/api/analytics/track"&&request.method==="POST")return await trackAnalytics(request,env);
      if(path==="/api/admin/analytics"&&request.method==="GET")return await getAdminAnalytics(request,env);
      if(path==="/api/admin/carts/recovery"&&request.method==="POST")return await createCartRecovery(request,env);
      if(path==="/api/admin/carts"&&request.method==="DELETE")return await deleteAbandonedCart(request,env);
      if(path==="/api/cart/recover"&&request.method==="GET")return await getCartRecovery(request,env);
      if (path==="/api/inventory" && request.method==="GET") return await publicInventory(env);
      if (path==="/api/admin/product-costs" && ["GET","PUT","DELETE"].includes(request.method)) {
        const origin=request.headers.get("Origin")||"";
        if(origin&&!ADMIN_ORIGINS.has(origin))return adminJson(request,{ok:false,error:"Origin not allowed."},403);
        return await adminProductCosts(request,env);
      }
      if (path==="/api/admin/inventory" && ["GET","PUT"].includes(request.method)) {
        const origin=request.headers.get("Origin")||"";
        if(origin&&!ADMIN_ORIGINS.has(origin))return adminJson(request,{ok:false,error:"Origin not allowed."},403);
        return await adminInventory(request,env);
      }
      if (path==="/api/welcome-leads" && request.method==="POST") {
        if(!await consumeRateLimit(request,env,"welcome-leads",20,60*60*1000))return json({ok:false,error:"Too many attempts. Please try again later."},429);
        return await createWelcomeLead(request,env);
      }
      if (path==="/api/admin/welcome-leads" && request.method==="GET") return await getWelcomeLeads(request,env);
      if (path==="/api/instagram/recent" && request.method==="GET") return await getInstagramRecent(request, env);
      if(path==="/api/admin/login"&&request.method==="POST"){const origin=request.headers.get("Origin")||"";if(origin&&!ADMIN_ORIGINS.has(origin))return adminJson(request,{ok:false,error:"Origin not allowed."},403);return await adminLogin(request,env)}
      if(path==="/api/admin/session"&&request.method==="GET")return adminJson(request,{ok:await validAdminSession(request,env)});
      if(path==="/api/admin/logout"&&request.method==="POST")return await adminLogout(request,env);
      if(path==="/api/admin/github"&&["GET","PUT","DELETE"].includes(request.method)){const origin=request.headers.get("Origin")||"";if(origin&&!ADMIN_ORIGINS.has(origin))return adminJson(request,{ok:false,error:"Origin not allowed."},403);return await adminGithub(request,env)}
      if (path==="/api/orders" && request.method==="POST") {
        const origin=request.headers.get("Origin")||"";
        if(origin&&!ADMIN_ORIGINS.has(origin))return json({ok:false,error:"Origin not allowed."},403);
        if(!await consumeRateLimit(request,env,"orders",20,15*60*1000))return json({ok:false,error:"Too many order attempts. Please wait a little and try again."},429);
        return await createOrder(request,env,ctx);
      }
      if (path==="/api/orders" && request.method==="GET") {
        if (!await authorized(request,env)) return json({ok:false,error:"Unauthorized"},401);
        await ensureWhatsAppOutbox(env.DB);
        const result=await env.DB.prepare(`
          SELECT o.order_json,w.status AS wa_order_status,w.attempts AS wa_order_attempts,w.last_error AS wa_order_error,
            fc.status AS wa_confirm_status,fc.attempts AS wa_confirm_attempts,fc.last_error AS wa_confirm_error,
            fx.status AS wa_cancel_status,fx.attempts AS wa_cancel_attempts,fx.last_error AS wa_cancel_error
          FROM orders o LEFT JOIN dew_whatsapp_outbox w ON w.order_number=o.order_number
          LEFT JOIN dew_whatsapp_followups fc ON fc.order_number=o.order_number AND fc.kind='confirmed'
          LEFT JOIN dew_whatsapp_followups fx ON fx.order_number=o.order_number AND fx.kind='cancelled'
          ORDER BY o.created_at DESC
        `).all();
        const orders=(result.results||[]).map(r=>({...JSON.parse(r.order_json),
          whatsappOrderStatus:r.wa_order_status||"not_queued",whatsappOrderAttempts:Number(r.wa_order_attempts||0),whatsappOrderError:r.wa_order_error||"",
          whatsappConfirmStatus:r.wa_confirm_status||"not_sent",whatsappConfirmAttempts:Number(r.wa_confirm_attempts||0),whatsappConfirmError:r.wa_confirm_error||"",
          whatsappCancelStatus:r.wa_cancel_status||"not_sent",whatsappCancelAttempts:Number(r.wa_cancel_attempts||0),whatsappCancelError:r.wa_cancel_error||""
        }));
        return json({ok:true,orders});
      }
      if (path==="/api/admin/whatsapp/retry" && request.method==="POST") {
        if(!await authorized(request,env))return adminJson(request,{ok:false,error:"Unauthorized"},401);
        await ensureWhatsAppOutbox(env.DB);
        let body={};try{body=await request.json()}catch{return adminJson(request,{ok:false,error:"Invalid retry request."},400)}
        const orderNumber=String(body.orderNumber||"").trim(),kind=String(body.kind||"");
        if(!orderNumber||!["order","confirmed","cancelled"].includes(kind))return adminJson(request,{ok:false,error:"Invalid WhatsApp retry request."},400);
        const now=Date.now(),iso=new Date(now).toISOString();
        if(kind==="order")await env.DB.prepare("UPDATE dew_whatsapp_outbox SET status='pending',attempts=0,next_attempt_at=?,lease_until=0,idempotency_generation=CASE WHEN last_error LIKE '%IDEMPOTENCY_OUTCOME_UNKNOWN%' THEN idempotency_generation+1 ELSE idempotency_generation END,last_error=NULL,updated_at=? WHERE order_number=?").bind(now,iso,orderNumber).run();
        else await env.DB.prepare("UPDATE dew_whatsapp_followups SET status='pending',attempts=0,next_attempt_at=?,lease_until=0,last_error=NULL,updated_at=? WHERE order_number=? AND kind=?").bind(now,iso,orderNumber,kind).run();
        const exists=kind==="order"?await env.DB.prepare("SELECT order_number FROM dew_whatsapp_outbox WHERE order_number=?").bind(orderNumber).first():await env.DB.prepare("SELECT id FROM dew_whatsapp_followups WHERE order_number=? AND kind=?").bind(orderNumber,kind).first();
        if(!exists)return adminJson(request,{ok:false,error:"There is no WhatsApp message of that type for this order."},404);
        return adminJson(request,{ok:true,orderNumber,kind,status:"pending"});
      }
      if (path==="/api/orders" && request.method==="PUT") {
        if (!await authorized(request,env)) return json({ok:false,error:"Unauthorized"},401);
        const body=await request.json(), orders=Array.isArray(body.orders)?body.orders:[];
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS inventory_restocks (order_number TEXT PRIMARY KEY, stage TEXT NOT NULL, created_at TEXT NOT NULL)").run();
        const updatedOrders=[];
        for (const o of orders) {
          if (!o.number) continue;
          const result=await env.DB.prepare("SELECT order_json FROM orders WHERE order_number=?").bind(o.number).first();
          if (!result) return json({ok:false,error:"Order "+String(o.number)+" was not found. Refresh the order list and try again."},404);
          const previous=JSON.parse(result.order_json);
          const requestedConfirmation=typeof o.confirmationStatus==="string"?o.confirmationStatus.trim():"";
          const normalizedRequestedConfirmation=requestedConfirmation==="Not confirmed"?"Not Yet":requestedConfirmation==="Cancelled"?"Canceled":requestedConfirmation;
          if (normalizedRequestedConfirmation && !["Confirmed","Canceled","Not Yet"].includes(normalizedRequestedConfirmation)) {
            return json({ok:false,error:"Invalid confirmation status for order "+String(o.number)+"."},400);
          }
          const previousConfirmation=previous.confirmationStatus==="Not confirmed"?"Not Yet":previous.confirmationStatus==="Cancelled"?"Canceled":previous.confirmationStatus;
          const confirmationStatus=normalizedRequestedConfirmation||previousConfirmation||"Not Yet";
          const safeCustomer=o.customer&&typeof o.customer==="object"?{
            ...previous.customer,
            first:typeof o.customer.first==="string"?o.customer.first.slice(0,100):(previous.customer?.first||""),
            last:typeof o.customer.last==="string"?o.customer.last.slice(0,100):(previous.customer?.last||""),
            phone:typeof o.customer.phone==="string"?o.customer.phone.slice(0,40):(previous.customer?.phone||""),
            whatsapp:typeof o.customer.whatsapp==="string"?o.customer.whatsapp.slice(0,40):(previous.customer?.whatsapp||""),
            email:typeof o.customer.email==="string"?o.customer.email.slice(0,160):(previous.customer?.email||""),
            address:typeof o.customer.address==="string"?o.customer.address.slice(0,1000):(previous.customer?.address||""),
            note:previous.customer?.note||""
          }:previous.customer;
          const legacyPaid=previous.amountPaid===undefined&&String(previous.paymentStatus||"").toLowerCase()==="paid";
          const requestedPaid=o.amountPaid===undefined?(legacyPaid?Number(previous.total)||0:Number(previous.amountPaid)||0):Math.max(0,Number(o.amountPaid)||0);
          const amountPaid=Math.max(0,Math.min(requestedPaid,Number(previous.total)||0));
          const tags=Array.isArray(o.tags)?[...new Set(o.tags.map(x=>String(x).trim().slice(0,32)).filter(Boolean))].slice(0,20):(Array.isArray(previous.tags)?previous.tags:[]);
          const updated={...previous,customer:safeCustomer,area:typeof o.area==="string"?o.area.slice(0,120):previous.area,amountPaid,tags,trackingCarrier:typeof o.trackingCarrier==="string"?o.trackingCarrier.slice(0,80):(previous.trackingCarrier||""),cancelReason:typeof o.cancelReason==="string"?o.cancelReason.slice(0,200):(previous.cancelReason||""),confirmationStatus,paymentStatus:o.paymentStatus||previous.paymentStatus,fulfillmentStatus:o.fulfillmentStatus||previous.fulfillmentStatus,trackingNumber:o.trackingNumber??previous.trackingNumber,note:o.note??previous.note??""};
          const hasOwn=(key)=>Object.prototype.hasOwnProperty.call(o,key);
          const summaryPromotionProvided=hasOwn("promoCode")||hasOwn("discountInfo");
          const incomingPromoCode=hasOwn("promoCode")?String(o.promoCode||"").slice(0,80):(previous.promoCode||"");
          const incomingDiscountInfo=hasOwn("discountInfo")&&o.discountInfo&&typeof o.discountInfo==="object"?{
            ...o.discountInfo,
            id:String(o.discountInfo.id||"").slice(0,120),
            title:String(o.discountInfo.title||"").slice(0,120),
            method:String(o.discountInfo.method||"").slice(0,40),
            kind:String(o.discountInfo.kind||"").slice(0,60),
            amount:Math.max(0,Number(o.discountInfo.amount)||0),
            shipping:Math.max(0,Number(o.discountInfo.shipping)||0),
            discountedLines:Array.isArray(o.discountInfo.discountedLines)?o.discountInfo.discountedLines.map(x=>String(x).slice(0,200)).slice(0,100):[]
          }:hasOwn("discountInfo")?null:(previous.discountInfo||null);
          const promotionSelectionChanged=summaryPromotionProvided&&(incomingPromoCode!==String(previous.promoCode||"")||JSON.stringify(incomingDiscountInfo)!==JSON.stringify(previous.discountInfo||null));
          if(hasOwn("promoCode"))updated.promoCode=incomingPromoCode;
          if(hasOwn("discountInfo"))updated.discountInfo=incomingDiscountInfo;
          if(hasOwn("shippingDiscount"))updated.shippingDiscount=Math.max(0,Number(o.shippingDiscount)||0);
          if(hasOwn("manualDiscountTitle"))updated.manualDiscountTitle=String(o.manualDiscountTitle||"").slice(0,80);
          const incomingLines=Array.isArray(o.lines)?o.lines:null;
          let linesChanged=false;
          let stockDeltas=new Map();
          if(incomingLines){
            if(incomingLines.length>100)return json({ok:false,error:"An order can contain at most 100 item lines."},400);
            const oldLines=Array.isArray(previous.lines)?previous.lines:[];
            const financialChanged=Number(o.delivery??previous.delivery)!==Number(previous.delivery)||Number(o.discount??previous.discount)!==Number(previous.discount)||Number(o.shippingDiscount??previous.shippingDiscount)!==Number(previous.shippingDiscount)||Number(o.total??previous.total)!==Number(previous.total);
            const rawLinesChanged=JSON.stringify(incomingLines)!==JSON.stringify(oldLines);
            const hadPromotion=!!(previous.promoCode||previous.discountInfo?.id||previous.discountInfo?.discountedLines?.length);
            const removePromotion=o.removePromotion===true&&hadPromotion;
            const promotionChanged=removePromotion;
            if((rawLinesChanged||financialChanged)&&hadPromotion&&!removePromotion&&!promotionSelectionChanged){
              return json({ok:false,error:"Remove the applied promotion before changing items or the Order Summary."},409);
            }
            if(removePromotion){
              updated.promoCode="";
              updated.discountInfo=null;
              updated.shippingDiscount=removePromotion?0:Math.max(0,Number(o.shippingDiscount??previous.shippingDiscount)||0);
              updated.manualDiscountTitle=String(o.manualDiscountTitle||"").slice(0,80);
            }else if(typeof o.manualDiscountTitle==="string"){
              updated.manualDiscountTitle=o.manualDiscountTitle.slice(0,80);
            }
            if(rawLinesChanged||financialChanged||promotionChanged||promotionSelectionChanged){
              const normalizeLines=rows=>rows.map(line=>{
                const id=String(line.id??"").trim(),variantId=String(line.variantId??"");
                const qty=Number(line.qty),unit=Number(line.unit),originalUnit=Number(line.originalUnit??line.unit);
                if(!id||id.length>100||variantId.length>100||!Number.isSafeInteger(qty)||qty<1||qty>99||!Number.isFinite(unit)||unit<0||unit>1000000||!Number.isFinite(originalUnit)||originalUnit<unit||originalUnit>1000000)throw new Error("Invalid order item data for "+String(o.number)+".");
                return {...line,id,variantId,qty,unit,originalUnit,total:Math.round(unit*qty*100)/100,name:String(line.name||"Product").slice(0,160)};
              });
              let normalizedLines,previousNormalized;
              try{normalizedLines=normalizeLines(incomingLines);previousNormalized=normalizeLines(oldLines)}catch(e){return json({ok:false,error:"This order contains item data that cannot be safely edited. Please review the items or contact support."},409)}
              linesChanged=JSON.stringify(normalizedLines)!==JSON.stringify(previousNormalized);
              if(linesChanged&&(["Shipped","Delivered","Cancelled"].includes(String(previous.fulfillmentStatus||""))||previous.confirmationStatus==="Canceled"||["Shipped","Delivered","Cancelled"].includes(String(updated.fulfillmentStatus||""))||updated.confirmationStatus==="Canceled"))return json({ok:false,error:"Items on shipped or cancelled orders cannot be edited."},409);
              const oldQty=new Map(),newQty=new Map();
              for(const line of oldLines){const id=String(line.id??"");if(id.startsWith("custom:"))continue;const key=id+"::"+String(line.variantId??"");oldQty.set(key,(oldQty.get(key)||0)+Math.max(0,Number(line.qty)||0));}
              for(const line of normalizedLines){const id=String(line.id);if(id.startsWith("custom:"))continue;const key=id+"::"+String(line.variantId);newQty.set(key,(newQty.get(key)||0)+line.qty);}
              for(const key of new Set([...oldQty.keys(),...newQty.keys()])){
                const delta=(newQty.get(key)||0)-(oldQty.get(key)||0);
                if(delta){const [productId,variantId]=key.split("::");stockDeltas.set(key,{productId,variantId,delta});}
              }
              const itemsTotal=normalizedLines.reduce((sum,line)=>sum+line.unit*line.qty,0);
              const originalItemsTotal=normalizedLines.reduce((sum,line)=>sum+line.originalUnit*line.qty,0);
              const delivery=Math.max(0,Math.min(100000,Number(o.delivery??previous.delivery)||0));
              const requestedDiscount=Number(o.discount??(removePromotion?0:previous.discount))||0;
              if(!Number.isFinite(requestedDiscount)||requestedDiscount<0||requestedDiscount>itemsTotal+delivery)return json({ok:false,error:"Manual discount must be between 0 and the order subtotal plus delivery."},400);
              const discount=Math.round(Math.min(itemsTotal+delivery,requestedDiscount)*100)/100;
              updated.lines=normalizedLines;updated.itemsTotal=Math.round(itemsTotal*100)/100;updated.originalItemsTotal=Math.round(originalItemsTotal*100)/100;
              updated.productSaleDiscount=Math.round(Math.max(0,originalItemsTotal-itemsTotal)*100)/100;
              updated.delivery=delivery;updated.discount=discount;updated.total=Math.round((itemsTotal+delivery-discount)*100)/100;
              updated.shippingDiscount=0;
              updated.amountPaid=Math.min(amountPaid,updated.total);
            }
          }
          // Summary-only edits must persist their financial fields too. Item edits
          // calculate these values in the incomingLines branch above.
          if(!incomingLines&&(hasOwn("delivery")||hasOwn("discount")||hasOwn("total")||hasOwn("shippingDiscount"))){
            const fallbackItemsTotal=(Array.isArray(previous.lines)?previous.lines:[]).reduce((sum,line)=>sum+Math.max(0,Number(line.unit)||0)*Math.max(0,Number(line.qty)||0),0);
            const itemsTotal=Math.max(0,fallbackItemsTotal);
            const delivery=Math.max(0,Math.min(100000,Number(o.delivery??previous.delivery)||0));
            const requestedDiscount=Number(o.discount??previous.discount)||0;
            if(!Number.isFinite(requestedDiscount)||requestedDiscount<0||requestedDiscount>itemsTotal+delivery)return json({ok:false,error:"Manual discount must be between 0 and the order subtotal plus delivery."},400);
            const discount=Math.round(Math.min(itemsTotal+delivery,requestedDiscount)*100)/100;
            updated.itemsTotal=Math.round(itemsTotal*100)/100;
            updated.delivery=delivery;
            updated.discount=discount;
            updated.total=Math.round((itemsTotal+delivery-discount)*100)/100;
            updated.shippingDiscount=Math.max(0,Number(o.shippingDiscount??previous.shippingDiscount)||0);
            updated.amountPaid=Math.min(amountPaid,updated.total);
          }
          const isNewCancellation=previous.fulfillmentStatus!=="Cancelled"&&updated.fulfillmentStatus==="Cancelled";
          if(isNewCancellation){
            const quantities=new Map();
            for(const line of Array.isArray(previous.lines)?previous.lines:[]){
              const productId=String(line.id??""),variantId=String(line.variantId??""),qty=Number(line.qty);
              if(!productId||productId.startsWith("custom:")||!Number.isSafeInteger(qty)||qty<1||qty>99)continue;
              const key=productId+"::"+variantId;
              quantities.set(key,{productId,variantId,qty:(quantities.get(key)?.qty||0)+qty});
            }
            const now=new Date().toISOString();
            const statements=[
              env.DB.prepare("INSERT OR IGNORE INTO inventory_restocks (order_number,stage,created_at) VALUES (?,'pending',?)").bind(o.number,now),
              env.DB.prepare("UPDATE inventory_restocks SET stage='restocking' WHERE order_number=? AND stage='pending'").bind(o.number)
            ];
            for(const item of quantities.values()){
              statements.push(env.DB.prepare("UPDATE inventory SET stock=stock+?,updated_at=? WHERE product_id=? AND variant_id=? AND EXISTS (SELECT 1 FROM inventory_restocks WHERE order_number=? AND stage='restocking')")
                .bind(item.qty,now,item.productId,item.variantId,o.number));
            }
            statements.push(env.DB.prepare("UPDATE inventory_restocks SET stage='done' WHERE order_number=? AND stage='restocking'").bind(o.number));
            statements.push(env.DB.prepare("UPDATE orders SET order_json=? WHERE order_number=?").bind(JSON.stringify(updated),o.number));
            await env.DB.batch(statements);
          }else if(linesChanged){
            await env.DB.prepare("CREATE TABLE IF NOT EXISTS inventory_abort (id INTEGER PRIMARY KEY CHECK (id = 0))").run();
            const now=new Date().toISOString(),statements=[];
            for(const item of stockDeltas.values()){
              if(item.delta>0)statements.push(env.DB.prepare("UPDATE inventory SET stock=stock-?,updated_at=? WHERE product_id=? AND variant_id=? AND stock>=?").bind(item.delta,now,item.productId,item.variantId,item.delta));
              else statements.push(env.DB.prepare("UPDATE inventory SET stock=stock+?,updated_at=? WHERE product_id=? AND variant_id=?").bind(Math.abs(item.delta),now,item.productId,item.variantId));
              statements.push(env.DB.prepare("INSERT INTO inventory_abort (id) SELECT 1 WHERE changes()=0"));
            }
            statements.push(env.DB.prepare("UPDATE orders SET order_json=? WHERE order_number=?").bind(JSON.stringify(updated),o.number));
            try{await env.DB.batch(statements)}catch(e){console.error("Order item/inventory update failed",e);return json({ok:false,error:"Items could not be saved because inventory could not be updated safely. Refresh the order and check stock."},409)}
          }else{
            await env.DB.prepare("UPDATE orders SET order_json=? WHERE order_number=?").bind(JSON.stringify(updated),o.number).run();
          }
          const saved=await env.DB.prepare("SELECT order_json FROM orders WHERE order_number=?").bind(o.number).first();
          if(!saved) return json({ok:false,error:"Order "+String(o.number)+" could not be verified after saving."},500);
          const savedOrder=JSON.parse(saved.order_json);
          if(savedOrder.confirmationStatus!==confirmationStatus) return json({ok:false,error:"Confirmation status for order "+String(o.number)+" was not saved. Please retry."},500);
          updatedOrders.push(savedOrder);
        }
        return json({ok:true,updatedCount:updatedOrders.length,orders:updatedOrders});
      }
      if (path.startsWith("/api/orders/") && request.method==="DELETE") {
        if (!await authorized(request,env)) return json({ok:false,error:"Unauthorized"},401);
        const number=decodeURIComponent(path.slice("/api/orders/".length));
        await env.DB.prepare("DELETE FROM orders WHERE order_number=?").bind(number).run();
        return json({ok:true});
      }
      return json({ok:false,error:"Not found"},404);
    } catch(e) {
      console.error(e);
      return json({ok:false,error:"Order service error. Please try again or contact the store."},500);
    }
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(drainWhatsAppOutbox(env));
  }
};
