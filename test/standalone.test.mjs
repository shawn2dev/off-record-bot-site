import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('standalone dashboard shell uses the existing app without AEM identity or inline scripts', async () => {
  const shell = await readFile(new URL('../dashboard.html', import.meta.url), 'utf8');
  const entry = await readFile(new URL('../scripts/off-record-standalone.js', import.meta.url), 'utf8');
  assert.match(shell, /lang="ko"/);
  assert.match(shell, /class="off-record"/);
  assert.match(shell, /src="\/scripts\/off-record-standalone.js"/);
  assert.match(shell, /href="\/widgets\/off-record\/off-record.css"/);
  assert.doesNotMatch(shell, /<script[^>]*>[^<]+<\/script>|aem\.(live|page)|github\.com/);
  assert.ok(entry.indexOf('captureAuthCallback();') < entry.indexOf('await mountDashboard'));
  assert.match(entry, /role: 'alert'/);
});

test('standalone Santa preserves the AEM widget ancestry required by scoped image and button styles', async () => {
  const [shell, widget] = await Promise.all([
    readFile(new URL('../santa.html', import.meta.url), 'utf8'),
    readFile(new URL('../widgets/santa-game/santa-game.html', import.meta.url), 'utf8'),
  ]);
  const compact = (html) => html.replace(/>\s+</g, '><').trim();
  assert.ok(compact(shell).includes(`<main class="santa-game">${compact(widget)}</main>`));
});
