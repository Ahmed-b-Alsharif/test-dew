import { SecureStorage, KeychainAccess } from '@aparajita/capacitor-secure-storage';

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
    await SecureStorage.set(SESSION_KEY, token, true, false, KeychainAccess.whenUnlockedThisDeviceOnly);
  } else {
    await SecureStorage.remove(SESSION_KEY, false);
  }
}

async function restoreAdminSession() {
  if (restoreInProgress) return;
  restoreInProgress = true;
  try {
    const token = await SecureStorage.get(SESSION_KEY, false, false);
    if (typeof token === 'string' && token.length > 20) {
      postToAdmin('dew-admin-unlock', { token });
    } else {
      postToAdmin('dew-admin-no-session');
    }
  } catch (error) {
    console.error('Could not restore the Dew Admin session from iPhone Keychain.', error);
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

  if (data.type === 'dew-admin-session' && typeof data.token === 'string' && data.token.length <= 4096) {
    try {
      await saveSession(data.token);
    } catch (error) {
      console.error('Could not save the Dew Admin session securely.', error);
    }
  } else if (data.type === 'dew-admin-ready') {
    postToAdmin('dew-admin-native-auth-supported');
    await restoreAdminSession();
  }
});
