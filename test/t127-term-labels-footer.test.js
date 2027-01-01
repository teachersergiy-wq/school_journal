import test from 'node:test';
import assert from 'node:assert/strict';
import { termColumns } from '../src/data/term-columns.js';
import { termCells, termHeaders } from '../src/term-columns-ui.js';
import { buildJournalCsv } from '../src/data/journal-export.js';
import { readFile } from 'node:fs/promises';

const first = { id: 't1', number: 1 };
const second = { id: 't2', number: 2 };

test('T-127 uses the shortened semester-average labels in columns and accessible cell output', () => {
  assert.deepEqual(termColumns(first).map((column) => column.label),
    ['Пропуски', 'сер. І с-тр', 'І семестр']);
  assert.deepEqual(termColumns(second).map((column) => column.label),
    ['Пропуски', 'сер. ІІ с-тр', 'ІІ семестр', 'сер. рік', 'сер. тем. рік', 'Рік']);

  const firstHeader = termHeaders(first);
  const secondHeader = termHeaders(second);
  const firstCells = termCells('s', first, 2026, { averages: { s: { termAverage: 8.25 } }, marks: {} });
  const secondCells = termCells('s', second, 2026, {
    averages: { s: { termAverage: 9.5 } }, marks: { 's:term:t2': 10 }
  });
  assert.match(firstHeader, /сер\. І с-тр/);
  assert.match(secondHeader, /сер\. ІІ с-тр/);
  assert.match(firstCells, /aria-label="сер\. І с-тр, 8,25"/);
  assert.match(secondCells, /aria-label="сер\. ІІ с-тр, 9,50"/);
  assert.match(secondCells, /aria-label="ІІ семестр, s, 10"/);
  assert.doesNotMatch(firstHeader + secondHeader + firstCells + secondCells,
    /сер\. І семестр|сер\. ІІ семестр/);
});

test('T-127 CSV export remains lesson-only and contains no obsolete semester labels', () => {
  const csv = buildJournalCsv({
    lessons: [{ id: 'l1', date: '2027-01-12', number: 1, continuousNumber: 1, status: 'held' }],
    students: [{ id: 's', fullName: 'Учень А', number: 1 }],
    cells: { 'l1:s': { mark: 10 } }
  });
  assert.match(csv, /Учень;2027-01-12 · №1/);
  assert.doesNotMatch(csv, /сер\. І семестр|сер\. ІІ семестр|сер\. І с-тр|сер\. ІІ с-тр/);
});

test('T-127 footer uses half-size text at both breakpoints without changing table column geometry', async () => {
  const css = await readFile(new URL('../src/journal-grid.css', import.meta.url), 'utf8');
  const rules = css.slice(css.lastIndexOf('/* T-127:'));
  const footerSelector = String.raw`\.journal-grid-compact \.journal-grid-table tfoot td,\s*\.journal-grid-compact \.journal-grid-table tfoot th,\s*\.journal-grid-compact \.journal-grid-table tfoot \.journal-grid-student`;
  assert.match(rules, new RegExp(String.raw`@media\(max-width:1023px\)\s*\{\s*${footerSelector}\s*\{font-size:7px\}\s*\}`));
  assert.match(rules, new RegExp(String.raw`@media\(min-width:1024px\)\s*\{\s*\.journal-grid-compact \.journal-grid-cell\.is-absent\{width:32px;min-width:32px\}\s*${footerSelector}\s*\{font-size:9px\}\s*\}`));
  assert.doesNotMatch(rules, /\.journal-grid-table td\s*\{[^}]*width\s*:/);
  assert.doesNotMatch(rules, /(?:^|[;{])\s*(?:height|min-height|max-height|padding|line-height)\s*:/);
  assert.match(css, /\.journal-grid-compact \.journal-grid-table th\.compact-date,\s*\.journal-grid-compact \.journal-grid-table td\s*\{\s*width:33px;min-width:33px;max-width:33px\s*\}/);
});


test('T-127 REWORK overrides average footer headings and their buttons at both breakpoints', async () => {
  const css = await readFile(new URL('../src/journal-grid.css', import.meta.url), 'utf8');
  const footer = css.slice(css.lastIndexOf('/* T-127:'));
  const averageSelectors = [
    String.raw`\.journal-grid-compact \.journal-grid-table tfoot \.term-average-head`,
    String.raw`\.journal-grid-compact \.journal-grid-table tfoot \.topic-column-head\.is-average`,
    String.raw`\.journal-grid-compact \.journal-grid-table tfoot \.term-average-head button`,
    String.raw`\.journal-grid-compact \.journal-grid-table tfoot \.topic-column-head\.is-average button`
  ];
  for (const [breakpoint, size] of [['max-width:1023px', '7px'], ['min-width:1024px', '9px']]) {
    const block = footer.match(new RegExp(`@media\\\\(${breakpoint}\\\\)\\\\s*\\\\{([\\\\s\\\\S]*?)\\\\n\\\\}`))?.[1];
    assert.ok(block, `missing ${breakpoint} footer media block`);
    const selectorRule = block.match(/([^{}]+)\\{font-size:(7px|9px)\\}/g) ?? [];
    assert.ok(selectorRule.some((rule) =>
      averageSelectors.every((selector) => rule.includes(selector.replaceAll('\\\\', ''))) &&
      rule.endsWith(`{font-size:${size}}`)
    ), `average footer headings and buttons must use ${size} at ${breakpoint}`);
  }
});
