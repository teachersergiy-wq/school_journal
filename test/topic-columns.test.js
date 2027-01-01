import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateTopic, topicRanges, validateTopicGrade, validateControlWeight, topicWindowRecord } from '../src/data/topic-columns.js';
import { topicColumnDescriptors, topicHeader } from '../src/topic-columns-ui.js';
import { loadJournalGridInputs } from '../src/data/journal-grid-load.js';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';

const lesson = (id, date, workType = null, extra = {}) =>
  ({ id, date, number: 1, kind: 'regular', status: 'held', workType, ...extra });
const lessons = [
  lesson('a', '2026-12-20'), lesson('b', '2027-01-12'),
  lesson('c', '2027-01-15', 'control'), lesson('d', '2027-01-20', 'control'),
  lesson('extra', '2027-01-21', 'control', { kind: 'extra' })
];
const ranges = topicRanges(lessons);

test('future lessons do not contribute to topic calculations or control grades', () => {
  const future = [
    lesson('a', '2027-02-01', null, { status: 'planned' }),
    lesson('c', '2027-02-04', 'control', { status: 'planned' })
  ];
  const range = topicRanges(future).get('c');
  const records = { 'c:s': { assessments: [{ kind: 'control', value: 12, inJournal: true }] } };
  assert.deepEqual(calculateTopic(range, 's', records).values,
    { notebook: null, behavior: null, homework: null, average: null, topic: null });
  assert.deepEqual(calculateTopic(range, 's', records, { manualTopicGrade: 9 }).values,
    { notebook: null, behavior: null, homework: null, average: null, topic: 9 });
});

test('partial topic counts only held attended lessons and floors zero homework to one', () => {
  const mixed = [
    lesson('a', '2027-02-01'), lesson('absent', '2027-02-02'),
    lesson('b', '2027-02-03', null, { status: 'planned' }),
    lesson('c', '2027-02-04', 'control', { status: 'planned' })
  ];
  const records = {
    'a:s': { hasNotebook: false, homework: 'not_done' },
    'absent:s': { isAbsent: true },
    'c:s': { assessments: [{ kind: 'control', value: 12, inJournal: true }] }
  };
  const result = calculateTopic(topicRanges(mixed).get('c'), 's', records);
  assert.equal(result.n, 1);
  assert.deepEqual(result.values, { notebook: 4, behavior: 12, homework: 1, average: null, topic: null });
  assert.equal(calculateTopic(topicRanges(mixed).get('c'), 's', records, { makeupGrade: 10 }).values.average, null);
});

test('journal inputs wait for held-lesson synchronization before reading statuses', async () => {
  let release, status = 'planned';
  const gate = new Promise((resolve) => { release = resolve; });
  const calls = [];
  const repo = {
    async syncHeldLessons(id) { calls.push('sync:' + id); await gate; status = 'held'; },
    async getJournalGrid() { calls.push('grid:' + status); return status; },
    async getLessons() { calls.push('lessons:' + status); return [{ status }]; }
  };
  const loading = loadJournalGridInputs(repo, { journalId: 'j', from: '2027-01-01', to: '2027-01-31' });
  assert.deepEqual(calls, ['sync:j']);
  release();
  assert.deepEqual(await loading, ['held', [{ status: 'held' }]]);
  assert.deepEqual(calls, ['sync:j', 'grid:held', 'lessons:held']);
});

test('topic headers keep the text inside the header and its toggle', () => {
  assert.match(topicHeader({ lessonId: 'c', field: 'notebook' }), /<th[^>]*><span class="topic-heading-label">Зошит<\/span><\/th>/);
  assert.match(topicHeader({ lessonId: 'c', field: 'topic' }, new Set()),
    /<button[^>]*><span class="topic-heading-label">Тема<\/span><\/button>/);
});

test('ranges cross semesters, use effective control types and exclude extra and inactive lessons', () => {
  assert.deepEqual(ranges.get('c').lessons.map((l) => l.id), ['a', 'b', 'c']);
  assert.deepEqual(ranges.get('d').lessons.map((l) => l.id), ['d']);
  assert.equal(ranges.has('extra'), false);
  assert.equal(topicColumnDescriptors('c', ranges, new Set()).length, 1);
  assert.equal(topicColumnDescriptors('c', ranges, new Set(['c'])).length, 5);
});

test('formulas count partial homework, unmarked defaults, remarks and weighted control', () => {
  const records = {
    'a:s': { hasNotebook: false, notTakingNotes: true, homework: 'partial', behavior: ['talks'],
      assessments: [{ value: 8, kind: 'independent', inJournal: true }] },
    'b:s': { boardRefused: true, homework: 'not_done', journalValue: 10, journalKind: 'current' },
    'c:s': { assessments: [{ value: 6, kind: 'control', inJournal: true }] }
  };
  const r = calculateTopic(ranges.get('c'), 's', records);
  assert.equal(r.n, 3);
  assert.deepEqual(r.calculated, { notebook: 7, behavior: 4, homework: 6, average: 7.714285714285714, topic: 8 });
  const makeup = calculateTopic(ranges.get('c'), 's', records, { makeupGrade: 12 });
  assert.equal(makeup.values.average, 10.285714285714286);
  assert.equal(records['c:s'].assessments[0].value, 6);
});

test('absence, zero N, no grades, control only and half-up rounding', () => {
  const r = ranges.get('c');
  const absent = Object.fromEntries(r.lessons.map((l) => [l.id + ':s', { isAbsent: true }]));
  assert.deepEqual(calculateTopic(r, 's', absent).values,
    { notebook: null, behavior: null, homework: null, average: null, topic: null });
  assert.equal(calculateTopic(r, 's').values.average, null);
  assert.equal(calculateTopic(r, 's', { 'c:s': { assessments: [{ kind: 'control', value: 9 }] } }).values.average, 9);
  const half = calculateTopic(r, 's', { 'a:s': { journalValue: 8 }, 'b:s': { journalValue: 9 } });
  assert.equal(half.values.average, 8.5);
  assert.equal(half.values.topic, 9);
  const replaced = calculateTopic(r, 's', { 'c:s': { isAbsent: true } }, { makeupGrade: 11 });
  assert.equal(replaced.values.average, 11);
});

test('manual grades override defaults and clearing restores them', () => {
  const r = ranges.get('c');
  const records = { 'a:s': { journalValue: 8 } };
  const manual = { manualNotebookGrade: 5, manualBehaviorGrade: 6, manualHomeworkGrade: 7, manualTopicGrade: 10 };
  const result = calculateTopic(r, 's', records, manual);
  assert.deepEqual(result.values, { notebook: 5, behavior: 6, homework: 7, average: 8, topic: 10 });
  assert.equal(calculateTopic(r, 's', records, {}).values.topic, 8);
  for (const value of [0, 13, 1.5, 'x']) assert.throws(() => validateTopicGrade(value));
  for (const value of [0, -1, 100, 1.25]) assert.throws(() => validateControlWeight(value));
  assert.equal(validateControlWeight(''), null);
});

test('view rows map to the same calculation inputs', () => {
  assert.deepEqual(topicWindowRecord({ is_absent: false, homework: 'partial', has_notebook: false,
    behavior_codes: ['talks'], journal_assessment_id: 'a', journal_value: 8, journal_kind: 'current',
    assessments: [{ id: 'a', value: 8, kind: 'current' }] }), {
    isAbsent: false, homework: 'partial', hasNotebook: false, notTakingNotes: undefined,
    boardRefused: undefined, behavior: ['talks'], journalValue: 8, journalKind: 'current',
    assessments: [{ value: 8, kind: 'current', inJournal: true }]
  });
});

test('mock and data API save and clear topic marks and weights', async () => {
  const mock = new MockJournalRepository();
  await mock.setLessonWorkType('alg-01', 'control');
  const mockLessons = await mock.getLessons('algebra-8a');
  await mock.saveTopicMark('alg-01', 'student-01', { manualTopicGrade: 9, makeupGrade: 10 });
  await mock.saveControlWeight('alg-01', 2);
  let data = await mock.getTopicJournalData('algebra-8a', mockLessons);
  assert.equal(data.marks['alg-01:student-01'].makeupGrade, 10);
  assert.equal(data.weights['alg-01'], 2);
  await mock.saveTopicMark('alg-01', 'student-01', {});
  data = await mock.getTopicJournalData('algebra-8a', mockLessons);
  assert.equal(data.marks['alg-01:student-01'], undefined);

  const calls = [];
  const repo = new SupabaseJournalRepository({}, {
    async upsert(...args) { calls.push(['upsert', ...args]); },
    async delete(...args) { calls.push(['delete', ...args]); },
    async patch(...args) { calls.push(['patch', ...args]); return [{}]; }
  });
  await repo.saveTopicMark('l', 's', { manualTopicGrade: 9 });
  await repo.saveTopicMark('l', 's', {});
  await repo.saveControlWeight('l', 2);
  assert.equal(calls[0][2].manual_topic_grade, 9);
  assert.equal(calls[1][0], 'delete');
  assert.deepEqual(calls[2].at(-1), { control_weight: 2 });
});

 
test('D17: the control lesson journal cell is the weighted control grade regardless of kind', () => {
  const d17Lessons = [
    lesson('ordinary-1', '2027-02-01'),
    lesson('ordinary-2', '2027-02-02'),
    lesson('control', '2027-02-03', 'control')
  ];
  const range = topicRanges(d17Lessons).get('control');
  const records = {
    'ordinary-1:s': { journalValue: 9, journalKind: 'current' },
    'ordinary-2:s': { journalValue: 4, journalKind: 'current' },
    'control:s': { journalValue: 4, journalKind: 'current' }
  };
  const result = calculateTopic({ ...range, control: { ...range.control, controlWeight: 1.5 } }, 's', records);
  assert.equal(result.values.average, 5.428571428571429);
  assert.equal(result.values.topic, 5);
});

test('D17: only-control cell, control fallback, and a competing control assessment', () => {
  const range = topicRanges([lesson('control', '2027-02-03', 'control')]).get('control');
  const onlyCell = calculateTopic(range, 's', {
    'control:s': { journalValue: 7, journalKind: 'current' }
  });
  assert.equal(onlyCell.values.average, 7);

  const fallback = calculateTopic(range, 's', {
    'control:s': { assessments: [{ value: 8, kind: 'control', inJournal: false }] }
  });
  assert.equal(fallback.values.average, 8);

  const cellWins = calculateTopic(range, 's', {
    'control:s': {
      journalValue: 4, journalKind: 'current',
      assessments: [
        { value: 4, kind: 'current', inJournal: true },
        { value: 11, kind: 'control', inJournal: false }
      ]
    }
  });
  assert.equal(cellWins.values.average, 4);
});

test('D17: makeup replaces the cell grade; absence suppresses the control', () => {
  const range = topicRanges([lesson('control', '2027-02-03', 'control')]).get('control');
  const records = { 'control:s': { journalValue: 4, journalKind: 'current' } };
  assert.equal(calculateTopic(range, 's', records, { makeupGrade: 10 }).values.average, 10);
  assert.equal(calculateTopic(range, 's', {
    'control:s': { isAbsent: true, journalValue: 4, journalKind: 'current' }
  }, { makeupGrade: 10 }).values.average, null);
});

test('D17: mock repository data follows the same control-cell calculation', async () => {
  const mock = new MockJournalRepository();
  const first = await mock.createAssessment({ lessonId: 'alg-01', studentId: 'student-01', value: 9, kind: 'current' });
  await mock.setJournalMark(first.id);
  const second = await mock.createAssessment({ lessonId: 'alg-02', studentId: 'student-01', value: 4, kind: 'current' });
  await mock.setJournalMark(second.id);
  const cell = await mock.createAssessment({ lessonId: 'alg-03', studentId: 'student-01', value: 4, kind: 'current' });
  await mock.setJournalMark(cell.id);
  await mock.setLessonWorkType('alg-03', 'control');
  const mockLessons = [
    lesson('alg-01', '2027-02-01'),
    lesson('alg-02', '2027-02-02'),
    lesson('alg-03', '2027-02-03', 'control')
  ];
  const range = topicRanges(mockLessons).get('alg-03');
  const data = await mock.getTopicJournalData('algebra-8a', mockLessons);
  const result = calculateTopic({ ...range, control: { ...range.control, controlWeight: 1.5 } },
    'student-01', data.records);
  assert.equal(result.values.average, 5.428571428571429);
  assert.equal(result.values.topic, 5);
});
