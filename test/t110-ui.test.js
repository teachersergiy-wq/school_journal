import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const nav = main.slice(main.indexOf('function desktopNav()'), main.indexOf('function header('));

test('desktop navigation no longer exposes plan or replacements and the home shortcuts are gone', () => {
  assert.doesNotMatch(nav, /План уроків|Заміни/);
  assert.doesNotMatch(main, /home-quick-links|<strong>Тижневий розклад<\\/strong>/);
});

test('theme control cycles directly without opening a theme picker', () => {
  assert.match(main, /data-action="theme-cycle"/);
  assert.match(main, /dataset\.action === 'theme-cycle'/);
  assert.doesNotMatch(main, /theme-menu|theme-choice/);
});
