import { PushNotifications } from '@capacitor/push-notifications';

const API = 'https://dew-orders-api.aalshari.workers.dev';
const SESSION_KEY = 'dew_admin_session';
let started = false;

async function startDewPush() {
  if (started || !window.Capacitor?.isNativePlatform?.()) return;
  const session = localStorage.getItem(SESSION_KEY);
  if (!session) return;
  started = true;
  try {
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') {
      permission = await PushNotifications.requestPermissions();
    }
    if (permission.receive !== 'granted') {
      console.info('DEW push notifications are not enabled on this device.');
      return;
    }
    await PushNotifications.addListener('registration', async ({ value }) => {
      try {
        const response = await fetch(API + '/api/admin/push/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem(SESSION_KEY) || '') },
          body: JSON.stringify({ token: value, device: navigator.userAgent.slice(0, 180), sound: 'shopify-sales.caf' })
        });
        if (!response.ok) console.error('DEW push device registration failed:', response.status);
      } catch (error) { console.error('DEW push registration failed:', error); }
    });
    await PushNotifications.addListener('registrationError', error => console.error('DEW APNs registration error:', error));
    await PushNotifications.addListener('pushNotificationActionPerformed', () => window.location.reload());
    await PushNotifications.register();
  } catch (error) {
    console.error('Could not initialize DEW push notifications:', error);
    started = false;
  }
}
window.addEventListener('dew-admin-login', startDewPush);
if (localStorage.getItem(SESSION_KEY)) startDewPush();
