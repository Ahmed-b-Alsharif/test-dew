import { Preferences } from '@capacitor/preferences';
import { Browser } from '@capacitor/browser';

const FRAME_ORIGIN = 'https://dewskincaree.com';
const SESSION_KEY = 'dew_admin_session';
const frameWindow = () => document.getElementById('dewAdminFrame')?.contentWindow || null;
let restoreInProgress = false;

function postToAdmin(type, extra = {}) {
  const target = frameWindow();
  if (!target) return;
  target.postMessage({ type, ...extra }, FRAME_ORIGIN);
}

async function saveSession(token) {
  if (token) {
    await Preferences.set({ key: SESSION_KEY, value: token });
  } else {
    await Preferences.remove({ key: SESSION_KEY });
  }
}

async function restoreAdminSession() {
  if (restoreInProgress) return;
  restoreInProgress = true;
  try {
    const stored = await Preferences.get({ key: SESSION_KEY });
    const token = stored?.value || '';
    if (typeof token === 'string' && token.length > 20) {
      postToAdmin('dew-admin-unlock', { token });
    } else {
      postToAdmin('dew-admin-no-session');
    }
  } catch (error) {
    console.error('Could not restore the Dew Admin session.', error);
    postToAdmin('dew-admin-no-session');
  } finally {
    restoreInProgress = false;
  }
}

window.addEventListener('message', async event => {
  const frame = frameWindow();
  if (!frame || event.source !== frame || event.origin !== FRAME_ORIGIN) return;
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'dew-open-external-url' && typeof data.url === 'string' && data.url.length <= 4096) {
    try {
      const externalUrl = new URL(data.url);
      const allowedHosts = new Set(['api.whatsapp.com', 'wa.me', 'web.whatsapp.com']);
      if (externalUrl.protocol !== 'https:' || !allowedHosts.has(externalUrl.hostname)) {
        throw new Error('Blocked an unsupported external link.');
      }
      await Browser.open({ url: externalUrl.toString() });
    } catch (error) {
      console.error('Could not open the external Dew Admin link.', error);
      postToAdmin('dew-external-open-error', { message: 'Could not open WhatsApp. Please try again.' });
    }
  } else if (data.type === 'dew-admin-session' && typeof data.token === 'string' && data.token.length <= 4096) {
    try {
      await saveSession(data.token);
    } catch (error) {
      console.error('Could not save the Dew Admin session.', error);
    }
  } else if (data.type === 'dew-admin-ready') {
    postToAdmin('dew-admin-native-auth-supported');
    await restoreAdminSession();
  }
});
