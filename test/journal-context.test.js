import test from 'node:test';
import assert from 'node:assert/strict';
import { createJournalContext, selectJournalContext, rememberJournalTab, navigateJournalTab,
  journalWeekRows, canSwitchJournalTab, journalGridTerm, createRequestTracker, waitForQuickJournalBeforeTermSwitch, applySequenceTermSelection } from '../src/data/journal-context.js';
import { renderScheduleCardHtml } from '../src/data/schedule.js';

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

test('explicit lesson date wins over the saved semester', () => {
  const terms = [
    { id: 'one', schoolYear: 2026, startsOn: '2026-09-01', endsOn: '2026-12-31' },
    { id: 'two', schoolYear: 2026, startsOn: '2027-01-01', endsOn: '2027-05-31' }
  ];
  assert.equal(journalGridTerm(terms, 2026, '2027-02-01', 'one', true).id, 'two');
  assert.equal(journalGridTerm(terms, 2026, '2027-02-01', 'one', null).id, 'one');
  assert.equal(journalGridTerm(terms, 2026, '2027-02-01', 'one', null, 'two').id, 'two');
});
test('journal week cards show status, kind and topic and retain the schedule lesson ID', () => {
  const html = renderScheduleCardHtml({ lessonId: 'demo-outside-1', journalId: 'a',
    slotNumber: 2, lessonStatus: 'cancelled', lessonKind: 'substitution', effectiveTopic: 'Тема' }, 'journal-week');
  assert.match(html, /Скасован/);
  assert.match(html, /Заміна/);
  assert.match(html, /Тема/);
  assert.match(html, /data-journal-week-lesson="demo-outside-1"/);
  assert.match(html, /data-journal-week-journal="a"/);
});
test('older week requests cannot clear the latest loading state', () => {
  const requests = createRequestTracker();
  const old = requests.begin(), latest = requests.begin();
  assert.equal(requests.isCurrent(old), false);
  assert.equal(requests.isCurrent(latest), true);
});


test('grid semester switch waits for quick saves, locks while waiting and stops on save error', async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const select = { value: 'two', disabled: false, focused: false, focus() { this.focused = true; } };
  const scroll = { inert: false };
  const queue = { pending: 1, whenIdle: () => pending };
  const binding = { hasError: false };
  const switching = waitForQuickJournalBeforeTermSwitch({
    select, scroll, queue, binding, currentTermId: 'one'
  });
  assert.equal(select.disabled, true);
  assert.equal(scroll.inert, true);
  binding.hasError = true;
  queue.pending = 0;
  release();
  assert.equal(await switching, false);
  assert.equal(select.value, 'one');
  assert.equal(select.disabled, false);
  assert.equal(scroll.inert, false);
  assert.equal(select.focused, true);
});

test('planned-list semester change resets preview, result and pagination', () => {
  const state = { sequenceTermId: 'one', sequencePreview: [{ id: 1 }],
    sequenceResult: { created: 3 }, sequencePage: 4 };
  applySequenceTermSelection(state, 'all');
  assert.deepEqual(state, { sequenceTermId: 'all', sequencePreview: null,
    sequenceResult: null, sequencePage: 0 });
});

test('mobile lesson toolbar keeps three columns and allows button labels to wrap', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /@media\\s*\\(max-width:\\s*520px\\)[\\s\\S]*?\\.lesson-toolbar\\s*\\{[^}]*display:\\s*grid;[^}]*grid-template-columns:\\s*repeat\\(3,\\s*minmax\\(0,\\s*1fr\\)\\)/);
  assert.match(css, /\\.lesson-toolbar button\\s*\\{[^}]*white-space:\\s*normal;[^}]*overflow-wrap:\\s*break-word;/);
});

test('hidden substitution teacher field has an explicit hidden display rule', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.lesson-modal\s+\[hidden\]\s*\{\s*display:\s*none\s*!important\s*;?\s*\}/);
});
