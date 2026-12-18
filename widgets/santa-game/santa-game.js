import { captureAuthCallback } from '../../scripts/off-record-auth.js';
import SantaPage from '../../scripts/off-record-santa-page.js';

export default async function decorate(widget) {
  captureAuthCallback();
  widget.santaPage?.destroy();
  widget.santaPage = new SantaPage(widget.querySelector('.or-santa-page-root'));
  await widget.santaPage.initialize();
}
