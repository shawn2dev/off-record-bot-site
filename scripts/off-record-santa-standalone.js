import { captureAuthCallback } from './off-record-auth.js';
import SantaPage from './off-record-santa-page.js';
import { t } from './off-record-locale.js';

captureAuthCallback();
const root = document.querySelector('.or-santa-page-root');
try {
  const page = new SantaPage(root);
  await page.initialize();
} catch (error) {
  // eslint-disable-next-line no-console
  console.error('Santa page initialization failed.', { name: error.name });
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.textContent = t('santaStartupFailed');
  root.replaceChildren(message);
}
