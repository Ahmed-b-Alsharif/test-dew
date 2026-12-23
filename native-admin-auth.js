import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';
import { SecureStorage, KeychainAccess } from '@aparajita/capacitor-secure-storage';

const FRAME_ORIGIN = 'https://dewskincaree.com';
const SESSION_KEY = 'dew_admin_session';
const frameWindow = () => document.getElementById('dewAdminFrame')?.contentWindow || null;
try { localStorage.removeItem(SESSION_KEY); } catch {}
function publishSessionToken(token) { window.dispatchEvent(new CustomEvent('dew-admin-session-token', { detail: { token: token || '' } })); }
let unlockInProgress = false;

function postToAdmin(type, extra = {}) {
  const target = frameWindow();
  if (!target) return;
  target.postMessage({ type, ...extra }, FRAME_ORIGIN);
}

async function saveSession(token) {
  if (token) {
    await SecureStorage.set(SESSION_KEY, token, true, false, KeychainAccess.whenUnlockedThisDeviceOnly);
    publishSessionToken(token);
  } else {
    await SecureStorage.remove(SESSION_KEY, false);
    publishSessionToken('');
  }
}

async function unlockAdmin() {
  if (unlockInProgress) return;
  unlockInProgress = true;
  try {
    const token = await SecureStorage.get(SESSION_KEY, false, false);
    if (typeof token !== 'string' || !token) {
      postToAdmin('dew-admin-no-session');
      return;
    }
    const biometry = await BiometricAuth.checkBiometry();
    if (!biometry.isAvailable && !biometry.deviceIsSecure) {
      postToAdmin('dew-admin-locked', { message: 'Set up Face ID or an iPhone passcode to unlock Dew Admin.' });
      return;
    }
    await BiometricAuth.authenticate({
      reason: 'Unlock your Dew Admin account',
      cancelTitle: 'Cancel',
      allowDeviceCredential: true,
      iosFallbackTitle: 'Use iPhone Passcode'
    });
    publishSessionToken(token);
    postToAdmin('dew-admin-unlock', { token });
  } catch (error) {
    const message = error?.code === 'userCancel'
      ? 'Unlock was cancelled. Tap below to try again.'
      : 'Face ID could not unlock Dew Admin. Try again or use your iPhone passcode.';
    postToAdmin('dew-admin-locked', { message });
  } finally {
    unlockInProgress = false;
  }
}

window.addEventListener('message', async event => {
  const frame = frameWindow();
  if (!frame || event.source !== frame || event.origin !== FRAME_ORIGIN) return;
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'dew-admin-session' && typeof data.token === 'string' && data.token.length <= 4096) {
    try { await saveSession(data.token); }
    catch (error) { console.error('Could not save the Dew Admin session securely.', error); }
  } else if (data.type === 'dew-admin-ready' || data.type === 'dew-admin-request-unlock') {
    postToAdmin('dew-admin-native-auth-supported');
    await unlockAdmin();
  }
});
