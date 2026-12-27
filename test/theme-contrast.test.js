import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function luminance(hex) {
  const values = hex.slice(1).match(/../g).map((part) => parseInt(part, 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
test('proposed theme surface and text pairs meet normal text contrast', () => {
  const css = readFileSync(new URL('../src/themes.css', import.meta.url), 'utf8');
  for (const theme of ['dark', 'color']) {
    const palette = {};
    const rules = [...css.matchAll(/:root\[data-theme="(\w+)"\]\s*\{([^}]+)\}/g)];
    for (const rule of rules.filter((item) => item[1] === theme)) {
      for (const match of rule[2].matchAll(/(--[\w-]+):\s*(#[\da-f]{6})/gi)) palette[match[1]] = match[2];
    }
    for (const [foreground, background] of [
      ['--settings-text', '--settings-surface'],
      ['--tone-fg-19364a', '--tone-bg-fff'],
      ['--tone-fg-526b7b', '--tone-bg-fff'],
      ['--tone-fg-718293', '--tone-bg-f7f9fb']
    ]) {
      assert.ok(contrast(palette[foreground], palette[background]) >= 4.5, theme + ': ' + foreground + ' on ' + background);
    }
  }
});
