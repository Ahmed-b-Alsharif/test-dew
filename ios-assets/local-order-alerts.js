import { LocalNotifications } from '@capacitor/local-notifications';

const API = 'https://dew-orders-api.aalshari.workers.dev';
const SEEN_KEY = 'dew_admin_seen_order_numbers';
const POLL_MS = 20000;
let running = false;
let knownOrders = null;
let permissionReady = false;
let activeSessionToken = '';

function sessionToken() { return activeSessionToken; }

window.addEventListener('dew-admin-session-token', event => {
  activeSessionToken = typeof event.detail?.token === 'string' ? event.detail.token : '';
  if (activeSessionToken) startOrderChecks();
});

async function prepareNotifications() {
  if (permissionReady) return true;
  try {
    let permission = await LocalNotifications.checkPermissions();
    if (permission.display !== 'granted') permission = await LocalNotifications.requestPermissions();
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

  // Keep an in-app alert visible even if notification permission is denied.
  const banner = document.createElement('div');
  banner.setAttribute('role', 'status');
  banner.style.cssText = 'position:fixed;z-index:2147483647;top:calc(env(safe-area-inset-top,0px) + 12px);left:12px;right:12px;padding:16px 18px;border-radius:16px;background:#062c30;color:#fff;box-shadow:0 8px 28px #0004;font:600 15px/1.4 -apple-system,BlinkMacSystemFont,sans-serif';
  banner.textContent = '💚 New DEW order · #' + number + (customer ? ' · ' + customer : '');
  document.body.appendChild(banner);
  setTimeout(() => banner.remove(), 9000);

  if (allowed) {
    try {
      await LocalNotifications.schedule({
        notifications: [{
          id: Math.floor(Date.now() % 2000000000),
          title: 'New DEW order',
          body,
          schedule: { at: new Date(Date.now() + 700) },
          sound: 'shopify-sales.caf',
          extra: { orderNumber: number }
        }]
      });
    } catch (error) {
      console.warn('DEW local notification could not be scheduled:', error);
    }
  }
}

async function checkForOrders() {
  if (document.visibilityState !== 'visible' || !sessionToken()) return;
  try {
    const orders = await fetchOrders();
    if (!orders) return;
    const current = new Set(orders.map(order => String(order.number || '')).filter(Boolean));

    // First successful check establishes a baseline and does not alert for old orders.
    if (knownOrders === null) {
      knownOrders = current;
      try { localStorage.setItem(SEEN_KEY, JSON.stringify([...current])); } catch {}
      return;
    }

    const added = orders.filter(order => {
      const number = String(order.number || '');
      return number && !knownOrders.has(number);
    });
    knownOrders = current;
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...current])); } catch {}
    for (const order of added.reverse()) await alertNewOrder(order);
  } catch (error) {
    console.warn('DEW automatic order check failed:', error);
  }
}

async function startOrderChecks() {
  if (running || !sessionToken()) return;
  running = true;
  knownOrders = null;
  await checkForOrders();
  window.setInterval(checkForOrders, POLL_MS);
}

window.addEventListener('dew-admin-login', startOrderChecks);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkForOrders();
});

