import test from 'node:test';
import assert from 'node:assert/strict';
import { PREVIEW_TIERS, previewTheme } from './profile-theme-preview.js';

test('role colors change accents without changing tier identity, ornaments or defaults', () => {
  PREVIEW_TIERS.forEach(({ id }) => {
    const baseline = previewTheme(id);
    const colored = previewTheme(id, '#ffb400');
    assert.equal(colored.id, baseline.id);
    assert.equal(colored.variables['--or-theme-edge'], baseline.variables['--or-theme-edge']);
    assert.equal(colored.variables['--or-theme-second'], baseline.variables['--or-theme-second']);
    assert.equal(colored.variables['--or-theme-corner'], baseline.variables['--or-theme-corner']);
    assert.equal(colored.variables['--or-theme-accent'], '#ffb400');
    assert.equal(previewTheme(id).variables['--or-theme-accent'], baseline.color);
  });
  assert.equal(previewTheme('epic', '#000000').variables['--or-theme-accent-ink'], '#ffffff');
  assert.equal(previewTheme('epic', '#ffffff').variables['--or-theme-accent-ink'], '#000000');
});

test('preview themes reject unknown tiers and invalid role colors instead of showing another theme', () => {
  assert.throws(() => previewTheme('owner'), /지원하지/);
  ['#fff', 'red', '#12345g', 'url(test)'].forEach((value) => {
    assert.throws(() => previewTheme('epic', value), /HEX/);
  });
});

test('primary actions retain at least 4.5 to 1 text contrast for dark, bright and threshold role colors', () => {
  const luminance = (hex) => hex.slice(1).match(/../g).map((channel) => parseInt(channel, 16) / 255)
    .reduce((sum, value, index) => sum + [0.2126, 0.7152, 0.0722][index]
      * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4), 0);
  ['#000000', '#ffffff', '#757575', '#767676', '#ff0000', '#00ff00', '#0000ff',
    ...PREVIEW_TIERS.map(({ color }) => color)].forEach((roleColor) => {
    const { variables } = previewTheme('epic', roleColor);
    const values = [luminance(roleColor), luminance(variables['--or-theme-accent-ink'])];
    assert.ok((Math.max(...values) + 0.05) / (Math.min(...values) + 0.05) >= 4.5, roleColor);
  });
});
