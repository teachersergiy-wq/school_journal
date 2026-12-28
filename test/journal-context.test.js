import test from 'node:test';
import assert from 'node:assert/strict';
import { createJournalContext, selectJournalContext, rememberJournalTab, navigateJournalTab,
  journalWeekRows, canSwitchJournalTab } from '../src/data/journal-context.js';

test('semester and tab positions persist until the journal changes', () => {
  const context = rememberJournalTab({ ...createJournalContext('a'), termId: 'second' }, 'grid', { x: 42 });
  assert.equal(selectJournalContext(context, 'a').termId, 'second');
  assert.equal(selectJournalContext(context, 'a').tabs.grid.x, 42);
  assert.deepEqual(selectJournalContext(context, 'b'), createJournalContext('b'));
});
test('tab changes replace the journal screen and lessons return to their tab', () => {
  const entry = { current: { screen: 'subjects', params: {} }, history: [] };
  const grid = navigateJournalTab(entry, 'grid');
  const lessons = navigateJournalTab(grid, 'lessons');
  assert.equal(lessons.history.length, 1);
  assert.equal(lessons.history[0].screen, 'subjects');
  const lesson = { current: { screen: 'lesson', params: {} }, history: [...lessons.history, lessons.current] };
  assert.equal(lesson.history.at(-1).screen, 'lessons');
});
test('week contains only this journal', () => {
  assert.deepEqual(journalWeekRows([{ journalId: 'a' }, { journalId: 'b' }], 'a'), [{ journalId: 'a' }]);
});
test('dirty plan and failed quick saves prevent switching', async () => {
  let waited = false;
  const options = { dirty: true, confirm: () => false, whenIdle: async () => { waited = true; }, hasError: () => false };
  assert.equal(await canSwitchJournalTab(options), false);
  assert.equal(waited, false);
  assert.equal(await canSwitchJournalTab({ ...options, confirm: () => true, hasError: () => true }), false);
  assert.equal(waited, true);
});
