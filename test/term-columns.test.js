import test from 'node:test';
import assert from 'node:assert/strict';
import { countTermAbsences, mapSummaryMark, summaryKey, summaryScope, termColumns } from '../src/data/term-columns.js';
import { saveSummaryMarkIfChanged, summaryInputPresentation, termCells, termHeaders } from '../src/term-columns-ui.js';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { renderDesktopJournalTable } from '../src/data/journal-grid-desktop.js';

const first = { id: 't1', number: 1, startsOn: '2026-09-01', endsOn: '2026-12-24' };
const second = { id: 't2', number: 2, startsOn: '2027-01-11', endsOn: '2027-05-28' };

test('semester and year columns follow the selected term and leave averages empty', () => {
  assert.deepEqual(termColumns(first).map((c) => c.label), ['Пропуски', 'сер. І семестр', 'І семестр']);
  assert.deepEqual(termColumns(second).map((c) => c.label), ['Пропуски', 'сер. ІІ семестр', 'ІІ семестр', 'сер. рік', 'сер. тем. рік', 'Рік']);
  const data = { absences: { s: 2 }, marks: { 's:term:t2': 10, 's:year:2026': 11 } };
  const html = termCells('s', second, 2026, data);
  assert.doesNotMatch(html, /Формулу ще не визначено/);
  assert.match(html, />10<\/button>/);
  assert.match(html, />11<\/button>/);
  assert.match(termHeaders(first), /І семестр/);
  const grid = { lessons: [{ id: 'l', date: '2027-01-12', number: 1 }], students: [{ id: 's', fullName: 'Учень А', number: 1 }], cells: {} };
  const table = renderDesktopJournalTable(grid, { today: '2027-01-15', escape: String, summary: { term: second, year: 2026, data } });
  assert.match(table, /ІІ семестр/);
  assert.match(table, /data-summary-edit="year"/);
});


test('summary editor keeps calculated grade as placeholder and manual value as the only input value', () => {
  assert.deepEqual(summaryInputPresentation(null, 9), { value: '', placeholder: '9' });
  assert.deepEqual(summaryInputPresentation(8, 9), { value: '8', placeholder: '9' });
  assert.deepEqual(summaryInputPresentation(null, null), { value: '', placeholder: 'Не розраховано' });
});

test('saving an unchanged empty summary editor does not write summary_marks', async () => {
  const writes = [];
  const repo = { async saveSummaryMark(...args) { writes.push(args); } };
  const result = await saveSummaryMarkIfChanged(repo, 'j', 's',
    summaryScope('term', first, 2026), null, '');
  assert.deepEqual(result, { changed: false, value: null });
  assert.deepEqual(writes, []);
});

test('saving unchanged manual summary value does not write; clearing it does', async () => {
  const writes = [];
  const repo = { async saveSummaryMark(...args) { writes.push(args); } };
  const scope = summaryScope('year', second, 2026);
  const unchanged = await saveSummaryMarkIfChanged(repo, 'j', 's', scope, 9, '9');
  assert.equal(unchanged.changed, false);
  const cleared = await saveSummaryMarkIfChanged(repo, 'j', 's', scope, 9, '');
  assert.deepEqual(cleared, { changed: true, value: null });
  assert.equal(writes.length, 1);
  assert.equal(writes[0][4], null);
});

test('absences count only the selected semester and ignore cancelled lessons', () => {
  const lessons = [
    { id: 'a', date: '2026-12-24', status: 'held' },
    { id: 'b', date: '2027-01-11', status: 'held' },
    { id: 'c', date: '2027-01-12', status: 'cancelled' },
    { id: 'd', date: '2027-01-13', status: 'held' }
  ];
  const records = { 'a:s': { isAbsent: true }, 'b:s': { isAbsent: true }, 'c:s': { isAbsent: true } };
  assert.equal(countTermAbsences(lessons, records, 's', first), 1);
  assert.equal(countTermAbsences(lessons, records, 's', second), 1);
  assert.equal(countTermAbsences(lessons, records, 'other', second), 0);
});

test('mock saves and clears independent semester and year grades', async () => {
  const repo = new MockJournalRepository();
  const [term] = await repo.getTerms();
  const scope = summaryScope('term', term, 2026);
  const year = summaryScope('year', term, 2026);
  await repo.saveSummaryMark('algebra-8a', 'student-01', scope, 8);
  await repo.saveSummaryMark('algebra-8a', 'student-01', year, 10);
  await assert.rejects(repo.saveSummaryMark('algebra-8a', 'student-01', scope, 13));
  let data = await repo.getSummaryJournalData('algebra-8a', term, 2026);
  assert.equal(data.marks[summaryKey('student-01', scope)], 8);
  assert.equal(data.marks[summaryKey('student-01', year)], 10);
  await repo.saveSummaryMark('algebra-8a', 'student-01', scope, '');
  data = await repo.getSummaryJournalData('algebra-8a', term, 2026);
  assert.equal(data.marks[summaryKey('student-01', scope)], undefined);
  assert.equal(data.marks[summaryKey('student-01', year)], 10);
});

test('data API maps summary marks and writes the proper exclusive scope', async () => {
  assert.deepEqual(mapSummaryMark({ student_id: 's', term_id: null, school_year: 2026, value: 9 }),
    { studentId: 's', termId: null, schoolYear: 2026, value: 9 });
  const calls = [];
  const repo = new SupabaseJournalRepository({}, {
    async get(path) { return path === 'summary_marks' ? [] : []; },
    async insert(...args) { calls.push(['insert', ...args]); },
    async delete(...args) { calls.push(['delete', ...args]); },
    async patch(...args) { calls.push(['patch', ...args]); }
  });
  await repo.saveSummaryMark('j', 's', summaryScope('term', first, 2026), 7);
  await repo.saveSummaryMark('j', 's', summaryScope('year', second, 2026), null);
  assert.deepEqual(calls[0][2], { journal_id: 'j', student_id: 's', term_id: 't1', school_year: null, value: 7 });
  assert.equal(calls[1][2].school_year, 'eq.2026');
  assert.equal(calls[1][2].term_id, 'is.null');
});

test('summary scopes require a known term or school year', () => {
  assert.throws(() => summaryScope('term', null, 2026));
  assert.throws(() => summaryScope('year', first, null));
  assert.deepEqual(summaryScope('term', first, 2026), { termId: 't1', schoolYear: null });
});
