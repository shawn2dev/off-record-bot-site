import { captureAuthCallback } from './off-record-auth.js';
import { element, mountDashboard } from './off-record-dashboard.js';
import { t } from './off-record-locale.js';

captureAuthCallback();
try {
  await mountDashboard(document.querySelector('.off-record'));
} catch (error) {
  // eslint-disable-next-line no-console
  console.error('Dashboard initialization failed.', { name: error.name });
  document.querySelector('.off-record-root').replaceChildren(
    element('p', { role: 'alert', text: t('standaloneStartupFailed') }),
  );
}
