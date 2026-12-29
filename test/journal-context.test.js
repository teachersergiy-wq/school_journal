import test from 'node:test';
import assert from 'node:assert/strict';
import { createJournalContext, selectJournalContext, rememberJournalTab, navigateJournalTab,
  journalWeekRows, canSwitchJournalTab, journalGridTerm, createRequestTracker } from '../src/data/journal-context.js';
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
  assert.equal(journalGridTerm(terms, 2026, '2027-02-01', 'one', 'lesson').id, 'two');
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
