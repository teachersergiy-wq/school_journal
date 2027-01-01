import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../src/journal-grid.css', import.meta.url), 'utf8');
const desktopRules = css.split('@media(max-width:600px)')[0];
const headerRule = desktopRules.match(/\.sequence-table th\s*\{([^}]*)\}/)?.[1] ?? '';

test('planned sequence header stays in normal flow above the first lesson', () => {
  assert.match(headerRule, /position\s*:\s*static\s*;/);
  assert.match(headerRule, /top\s*:\s*auto\s*;/);
  assert.doesNotMatch(headerRule, /position\s*:\s*sticky/);
  assert.doesNotMatch(desktopRules, /\.sequence-table th\s*\{[^}]*top\s*:\s*76px/s);
});

test('mobile planned lesson cards remain unchanged and hide the table header', () => {
  const mobileRules = css.split('@media(max-width:600px)')[1] ?? '';
  assert.match(mobileRules, /\.sequence-table thead\s*\{[^}]*position\s*:\s*absolute/s);
  assert.match(mobileRules, /\.sequence-table tr\s*\{[^}]*display\s*:\s*grid/s);
  assert.match(mobileRules, /grid-template-columns\s*:\s*1fr 1fr/);
  assert.match(mobileRules, /\.sequence-table td:nth-child\(4\)\s*\{[^}]*grid-column\s*:\s*1\/-1/s);
});

test('planned sequence horizontal scrolling stays inside its wrapper', () => {
  assert.match(desktopRules, /\.sequence-table-wrap\s*\{[^}]*overflow-x\s*:\s*auto/s);
});
