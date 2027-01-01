import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateTopic, topicRanges } from '../src/data/topic-columns.js';
import { calculateSemesterSummary, calculateSummaryAverages, formatAverage } from '../src/data/term-columns.js';
import { topicCell } from '../src/topic-columns-ui.js';
import { bindTermColumns, termCells } from '../src/term-columns-ui.js';

const first = { id: 't1', number: 1, startsOn: '2026-09-01', endsOn: '2026-12-24', name: 'І семестр' };
const second = { id: 't2', number: 2, startsOn: '2027-01-11', endsOn: '2027-05-28', name: 'ІІ семестр' };
const lesson = (id, date, extra = {}) => ({
  id, date, number: 1, continuousNumber: Number(id.replace(/\\D/g, '')) || 1,
  kind: 'regular', status: 'held', workType: null, ...extra
});
const control = (id, date, extra = {}) => lesson(id, date, { workType: 'control', ...extra });

test('T-129: topic average breakdown reproduces the weighted average and shows each lesson weight', () => {
  const lessons = [lesson('l1', '2026-09-01'), control('c2', '2026-09-08', { number: 2, continuousNumber: 2 })];
  const ranges = topicRanges(lessons);
  const result = calculateTopic(ranges.get('c2'), 's', {
    'l1:s': { journalValue: 8, journalKind: 'current' },
    'c2:s': { journalValue: 10, journalKind: 'current' }
  });
  assert.deepEqual(result.breakdown.components.map((item) => [item.grade, item.weight, item.type]), [
    [8, 1, 'lesson'], [10, 1.5, 'control']
  ]);
  assert.equal(result.breakdown.weightedSum, 23);
  assert.equal(result.breakdown.weightSum, 2.5);
  assert.equal(result.breakdown.average, 9.2);
  assert.equal(formatAverage(result.breakdown.average), '9,20');
});

test('T-129: semester breakdown uses manual and calculated thematic grades with 0.95, 1.00 weights', () => {
  const ranges = topicRanges([control('c1', '2026-09-08'), control('c2', '2026-09-15')]);
  const data = {
    records: { 'c2:s': { journalValue: 10, journalKind: 'current' } },
    weights: {}, marks: { 'c1:s': { manualTopicGrade: 8 } }
  };
  const result = calculateSemesterSummary('s', first, ranges, data);
  assert.deepEqual(result.components.map((item) => [item.grade, item.weight, item.type]), [
    [8, 0.95, 'manual'], [10, 1, 'calculated']
  ]);
  assert.ok(Math.abs(result.average - ((8 * 0.95 + 10) / 1.95)) < 1e-10);
  assert.equal(result.reason, null);
});

test('T-129: annual semester average shows semester inputs and 1 / 1.05 weights; thematic year is unweighted', () => {
  const ranges = topicRanges([control('c1', '2026-09-08'), control('c2', '2027-02-08')]);
  const topicData = { records: {}, weights: {}, marks: {
    'c1:s': { manualTopicGrade: 8 }, 'c2:s': { manualTopicGrade: 10 }
  } };
  const averages = calculateSummaryAverages(['s'], [first, second], second, 2026, ranges, topicData,
    { 's:term:t1': 9 });
  const details = averages.s.breakdown;
  assert.equal(details.term.average, 10);
  assert.equal(details.term.reason, null);
  assert.ok(details.year.average > 0);
  assert.equal(details.year.reason, null);
  assert.ok(details.topicYear.average > 0);
  assert.equal(details.topicYear.reason, null);
  assert.deepEqual(details.year.components.map((item) => [item.label, item.grade, item.weight, item.type]), [
    ['І семестр', 9, 1, 'manual'], ['ІІ семестр', 10, 1.05, 'calculated']
  ]);
  assert.ok(Math.abs(details.year.average - ((9 + 10 * 1.05) / 2.05)) < 1e-10);
  assert.deepEqual(details.topicYear.components.map((item) => [item.grade, item.weight]), [[8, null], [10, null]]);
  assert.equal(details.topicYear.average, 9);
});

test('T-129: missing averages explain unheld control, three missing topics, missing semester and absence', () => {
  const unheld = topicRanges([control('c1', '2026-09-08', { status: 'planned' })]).get('c1');
  const topic = calculateTopic(unheld, 's');
  assert.equal(topic.breakdown.average, null);
  assert.match(topic.breakdown.reason, /Контрольна ще не проведена/);

  const three = topicRanges([
    control('c1', '2026-09-08'), control('c2', '2026-09-15'), control('c3', '2026-09-22')
  ]);
  const semester = calculateSemesterSummary('s', first, three, { records: {}, marks: {}, weights: {} });
  assert.equal(semester.average, null);
  assert.match(semester.reason, /Три або більше тем/);

  const annual = calculateSummaryAverages(['s'], [first], first, 2026,
    topicRanges([control('c1', '2026-09-08')]), { records: {}, marks: { 'c1:s': { manualTopicGrade: 8 } }, weights: {} }, {});
  assert.equal(annual.s.yearAverage, null);
  assert.match(annual.s.breakdown.year.reason, /Немає оцінки за ІІ семестр/);

  const absentRange = topicRanges([control('c1', '2026-09-08')]).get('c1');
  const absent = calculateTopic(absentRange, 's', { 'c1:s': { isAbsent: true, journalValue: 12 } });
  assert.equal(absent.breakdown.average, null);
  assert.match(absent.breakdown.reason, /н/);
  const makeup = calculateTopic(absentRange, 's', { 'c1:s': { isAbsent: true, journalValue: 12 } }, { makeupGrade: 11 });
  assert.deepEqual(makeup.breakdown.components.map((item) => [item.type, item.grade, item.weight]), [['makeup', 11, 1.5]]);
  assert.match(makeup.breakdown.reason, /відсутній на всіх проведених уроках теми/);
});

test('T-129: average cells are keyboard-operable buttons with breakdown hooks', () => {
  const range = topicRanges([control('c1', '2026-09-08')]);
  const topicData = { records: { 'c1:s': { journalValue: 9 } }, marks: {}, weights: {} };
  const topic = topicCell({ lessonId: 'c1', field: 'average' }, 's', range, topicData);
  assert.match(topic, /<button/);
  assert.match(topic, /data-topic-edit="average"/);
  const term = termCells('s', second, 2026, { averages: { s: {
    termAverage: 9, yearAverage: 9.2, topicYearAverage: 8.5, breakdown: {
      term: { components: [], average: 9 }, year: { components: [], average: 9.2 },
      topicYear: { components: [], average: 8.5 }
    }
  } }, marks: {}, absences: {} });
  assert.equal((term.match(/data-average-detail=/g) ?? []).length, 3);
  assert.match(term, /data-average-detail="yearAverage"/);
  assert.match(term, /data-average-detail="topicYearAverage"/);
});


test('T-129 REWORK: rendered semester breakdown formats five thematic weights and sums', () => {
  const ranges = topicRanges([
    control('c1', '2026-09-08'), control('c2', '2026-09-15'), control('c3', '2026-09-22'),
    control('c4', '2026-09-29'), control('c5', '2026-10-06')
  ]);
  const marks = Object.fromEntries([8, 9, 10, 11, 12].map((grade, index) =>
    ['c' + (index + 1) + ':s', { manualTopicGrade: grade }]));
  const breakdown = calculateSemesterSummary('s', first, ranges, { records: {}, marks, weights: {} });
  let click;
  let html = '';
  const closeButton = { addEventListener() {}, focus() {} };
  const modal = { querySelector: () => closeButton, addEventListener() {} };
  const button = {
    dataset: { averageDetail: 'average', averageStudent: 's' },
    addEventListener: (_event, handler) => { click = handler; },
    focus() {}
  };
  const root = {
    querySelectorAll: (selector) => selector === '[data-average-detail]' ? [button] : [],
    insertAdjacentHTML: (_position, markup) => { html = markup; },
    querySelector: () => modal
  };
  bindTermColumns({
    root, term: first, year: 2026, journalId: 'j', repo: {}, redraw() {},
    data: { averages: { s: { breakdown: { term: breakdown } } } },
    students: [{ id: 's', fullName: 'Учень' }]
  });
  click();
  assert.match(html, /× 0,95/);
  assert.match(html, /× 1,05/);
  assert.match(html, /× 1,1/);
  assert.match(html, /× 1,15/);
  assert.match(html, /Сума зважених оцінок:<\/strong> 53/);
  assert.match(html, /Сума ваг:<\/strong> 5,25/);
  assert.doesNotMatch(html, /1,1500000000000001/);
  assert.doesNotMatch(html, /1\.1500000000000001/);
});


test('T-129 REWORK: semester breakdown uses fallback only when the selected semester is absent', () => {
  const ranges = topicRanges([control('c1', '2026-09-08')]);
  const topicData = {
    records: { 'c1:s': { journalValue: 9, journalKind: 'current' } },
    weights: {}, marks: {}
  };
  const valid = calculateSummaryAverages(['s'], [first], first, 2026, ranges, topicData).s.breakdown.term;
  assert.equal(valid.average, 9);
  assert.equal(valid.reason, null);

  const absent = calculateSummaryAverages(['s'], [first], null, 2026, ranges, topicData).s.breakdown.term;
  assert.equal(absent.average, null);
  assert.equal(absent.reason, 'Немає даних за семестр.');
});
