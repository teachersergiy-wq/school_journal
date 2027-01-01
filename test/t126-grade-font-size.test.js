import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../src/journal-grid.css', import.meta.url), 'utf8');
const t126Start = css.lastIndexOf('/* T-126:');
const t127Start = css.lastIndexOf('/* T-127:');
const t126 = css.slice(t126Start, t127Start > t126Start ? t127Start : undefined);

const gradeSelector = String.raw`\.journal-grid-compact \.journal-grid-table \.topic-grade\[data-topic-edit="topic"\],\s*\.journal-grid-compact \.journal-grid-table \.term-column-cell \.topic-grade\[data-summary-edit\]`;

test('T-126 sets topic and semester/year grade fonts to 110% of the regular lesson grade', () => {
  assert.match(t126, new RegExp(String.raw`@media\(max-width:1023px\)\s*\{\s*${gradeSelector}\s*\{\s*font-size:15\.4px\s*\}\s*\}`));
  assert.match(t126, new RegExp(String.raw`@media\(min-width:1024px\)\s*\{\s*${gradeSelector}\s*\{\s*font-size:19\.8px\s*\}\s*\}`));
  assert.match(css, /\.journal-grid-compact \.journal-grid-cell\{[^}]*font-size:14px/);
  assert.match(css, /\.journal-grid-compact \.journal-grid-cell\{[^}]*font-size:18px/);
});

test('T-126 grade font rules do not resize cells or affect average and unrelated columns', () => {
  assert.doesNotMatch(t126, /(?:^|[,\s])\.topic-grade\.is-average|\.term-average-cell/);
  assert.doesNotMatch(t126, /(?:^|[;{])\s*(?:width|min-width|max-width|height|min-height|max-height|padding|line-height)\s*:/);
  assert.doesNotMatch(t126, /\.journal-grid-cell|\.term-average-head|\.topic-column-head\.is-average/);
});
