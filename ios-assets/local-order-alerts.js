import { LocalNotifications } from '@capacitor/local-notifications';

const API = 'https://dew-orders-api.aalshari.workers.dev';
const SESSION_KEY = 'dew_admin_session';
const SEEN_KEY = 'dew_admin_seen_order_numbers';
const POLL_MS = 20000;
const MAX_SEEN = 500;
let running = false;
let checking = false;
let permissionReady = false;

function sessionToken() {
  try { return localStorage.getItem(SESSION_KEY) || ''; } catch { return ''; }
}

function readSeenOrders() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String).filter(Boolean)) : null;
  } catch {
    return null;
  }
}

function saveSeenOrders(seen) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-MAX_SEEN)));
  } catch (error) {
    console.warn('DEW could not save the seen-order list:', error);
  }
}

function notificationId(orderNumber) {
  let hash = 2166136261;
  for (const character of String(orderNumber)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 2147483646 + 1;
}

async function prepareNotifications() {
  if (permissionReady) return true;
  try {
    let permission = await LocalNotifications.checkPermissions();
    if (permission.display !== 'granted') {
      permission = await LocalNotifications.requestPermissions();
    }
    permissionReady = permission.display === 'granted';
    return permissionReady;
  } catch (error) {
    console.warn('DEW local notifications are unavailable:', error);
    return false;
  }
}

async function fetchOrders() {
  const token = sessionToken();
  if (!token) return null;
  const response = await fetch(API + '/api/orders', {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store'
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok || !Array.isArray(result.orders)) {
    throw new Error(result.error || 'Could not check new DEW orders.');
  }
  return result.orders;
}

async function alertNewOrder(order) {
  const number = String(order.number || 'New order');
  const customer = [order.customer?.first, order.customer?.last].filter(Boolean).join(' ');
  const body = customer ? 'New order #' + number + ' from ' + customer : 'A new order #' + number + ' has arrived.';
  const allowed = await prepareNotifications();

  const banner = document.createElement('div');
  banner.setAttribute('role', 'status');
  banner.style.cssText = 'position:fixed;z-index:2147483647;top:calc(env(safe-area-inset-top,0px) + 12px);left:12px;right:12px;padding:16px 18px;border-radius:16px;background:#062c30;color:#fff;box-shadow:0 8px 28px #0004;font:600 15px/1.4 -apple-system,BlinkMacSystemFont,sans-serif';
  banner.textContent = '💚 New DEW order · #' + number + (customer ? ' · ' + customer : '');
  document.body.appendChild(banner);
  window.setTimeout(() => banner.remove(), 9000);

  if (allowed) {
    await LocalNotifications.schedule({
      notifications: [{
        id: notificationId(number),
        title: 'New DEW order',
        body,
        schedule: { at: new Date(Date.now() + 700) },
        sound: 'shopify-sales.caf',
        extra: { orderNumber: number }
      }]
    });
  }
}

async function checkForOrders() {
  if (checking || document.visibilityState !== 'visible' || !sessionToken()) return;
  checking = true;
  try {
    const orders = await fetchOrders();
    if (!orders) return;
    const current = new Set(orders.map(order => String(order.number || '')).filter(Boolean));
    const seen = readSeenOrders();

    // First installation establishes a baseline. Later launches compare against
    // the persisted list so orders received while the app was closed are detected.
    if (seen === null) {
      saveSeenOrders(current);
      return;
    }

    const added = orders.filter(order => {
      const number = String(order.number || '');
      return number && !seen.has(number);
    });

    for (const order of added.reverse()) {
      const number = String(order.number || '');
      try {
        await alertNewOrder(order);
      } catch (error) {
        console.warn('DEW could not alert for order #' + number + ':', error);
      }
      // Record the order after attempting its alert so polling/resume cannot
      // create repeated notifications for the same order.
      seen.add(number);
      saveSeenOrders(seen);
    }

    for (const number of current) seen.add(number);
    saveSeenOrders(seen);
  } catch (error) {
    console.warn('DEW automatic order check failed:', error);
  } finally {
    checking = false;
  }
}

async function startOrderChecks() {
  if (running || !sessionToken()) return;
  running = true;
  await checkForOrders();
  window.setInterval(checkForOrders, POLL_MS);
}

window.addEventListener('dew-admin-login', startOrderChecks);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkForOrders();
});
if (sessionToken()) startOrderChecks();
