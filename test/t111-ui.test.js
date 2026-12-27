import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const gridCss = await readFile(new URL('../src/journal-grid.css', import.meta.url), 'utf8');

test('desktop grid is scaled by 50 percent without changing mobile base sizing', () => {
  const desktop = gridCss.slice(gridCss.indexOf('@media(min-width:1024px)'), gridCss.indexOf(':root[data-theme="light"]'));
  assert.match(desktop, /font-size:18px/);
  assert.match(desktop, /height:33px;line-height:31px/);
  assert.match(desktop, /width:315px;min-width:315px;max-width:315px/);
  assert.match(desktop, /width:33px;min-width:33px;max-width:33px/);
  assert.match(gridCss, /\.journal-grid-compact \.journal-grid-cell\s*\{\s*display: block; width: 21px; min-width: 21px; height: 21px/);
});

test('light theme alone gets darker journal grid lines', () => {
  assert.match(gridCss, /:root\[data-theme="light"\] \.journal-grid-table th/);
  assert.doesNotMatch(gridCss, /:root\[data-theme="dark"\].*journal-grid-table/);
  assert.doesNotMatch(gridCss, /:root\[data-theme="color"\].*journal-grid-table/);
});
