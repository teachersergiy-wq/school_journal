import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSemesterSummary, calculateSummaryAverages, formatAverage, roundSummaryGrade } from '../src/data/term-columns.js';
import { topicRanges } from '../src/data/topic-columns.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { MockJournalRepository } from '../src/data.js';

const first = { id: 't1', number: 1, startsOn: '2026-09-01', endsOn: '2026-12-24' };
const second = { id: 't2', number: 2, startsOn: '2027-01-11', endsOn: '2027-05-28' };

const control = (id, date, status = 'held') => ({
  id, date, number: 1, kind: 'regular', status, workType: 'control'
});


test('D19 rework: average truncation tolerates floating-point representation', () => {
  assert.equal(formatAverage((7 + 7) / 2), '7,00');
  assert.equal(formatAverage((9 + 9) / 2), '9,00');
  assert.equal(formatAverage(23 / 5), '4,60');
  assert.equal(formatAverage(3.4999), '3,49');
});

test('D19: missing topics do not consume weight; following topic takes the skipped weight', () => {
  const ranges = topicRanges([
    control('a', '2026-10-01'), control('b', '2026-10-08'), control('c', '2026-10-15')
  ]);
  const data = { records: {}, weights: {}, marks: {
    'a:s': { manualTopicGrade: 8 }, 'c:s': { manualTopicGrade: 10 }
  } };
  const result = calculateSemesterSummary('s', first, ranges, data);
  assert.equal(result.missing, 1);
  assert.ok(Math.abs(result.average - ((8 * 0.95 + 10 * 1) / 1.95)) < 1e-10);
  assert.equal(formatAverage(result.average), '9,02');
});

test('D19: two missing thematic grades calculate; three make semester average empty', () => {
  const controls = ['a', 'b', 'c', 'd', 'e'].map((id, index) =>
    control(id, '2026-10-' + String(index + 1).padStart(2, '0')));
  const ranges = topicRanges(controls);
  const data = { records: {}, weights: {}, marks: {
    'a:s': { manualTopicGrade: 8 }, 'b:s': { manualTopicGrade: 9 }, 'c:s': { manualTopicGrade: 10 }
  } };
  const twoMissing = calculateSemesterSummary('s', first, ranges, data);
  assert.equal(twoMissing.missing, 2);
  assert.ok(twoMissing.average > 8 && twoMissing.average < 10);
  data.marks['c:s'] = {};
  const threeMissing = calculateSemesterSummary('s', first, ranges, data);
  assert.equal(threeMissing.missing, 3);
  assert.equal(threeMissing.average, null);
});

test('D19: an unheld control is ignored unless the teacher entered a thematic grade', () => {
  const ranges = topicRanges([
    control('held', '2026-10-01'),
    control('planned', '2026-10-08', 'planned'),
    control('unmarked', '2026-10-15', 'planned')
  ]);
  const result = calculateSemesterSummary('s', first, ranges, {
    records: {}, weights: {}, marks: {
      'held:s': { manualTopicGrade: 8 }, 'planned:s': { manualTopicGrade: 10 }
    }
  });
  assert.equal(result.missing, 0);
  assert.deepEqual(result.grades, [8, 10]);
  assert.ok(Math.abs(result.average - ((8 * 0.95 + 10) / 1.95)) < 1e-10);
});

test('D19: annual average uses entered or calculated semester grades; thematic year average is simple', () => {
  const ranges = topicRanges([
    control('a', '2026-10-01'), control('b', '2027-02-01')
  ]);
  const topicData = { records: {}, weights: {}, marks: {
    'a:s': { manualTopicGrade: 8 }, 'b:s': { manualTopicGrade: 10 }
  } };
  const averages = calculateSummaryAverages(['s'], [first, second], second, 2026, ranges, topicData,
    { 's:term:t1': 9 });
  assert.equal(averages.s.termAverage, 10);
  assert.equal(averages.s.termGrade, 10);
  assert.ok(Math.abs(averages.s.yearAverage - ((9 + 10 * 1.05) / 2.05)) < 1e-10);
  assert.equal(formatAverage(averages.s.yearAverage), '9,51');
  assert.equal(averages.s.yearGrade, 10);
  assert.equal(averages.s.topicYearAverage, 9);
});


test('D19: thematic grades 8, 9, 10 produce 9,03 and semester grade 9', () => {
  const ranges = topicRanges([
    control('a', '2026-10-01'), control('b', '2026-10-08'), control('c', '2026-10-15')
  ]);
  const result = calculateSemesterSummary('s', first, ranges, {
    records: {}, weights: {}, marks: {
      'a:s': { manualTopicGrade: 8 }, 'b:s': { manualTopicGrade: 9 }, 'c:s': { manualTopicGrade: 10 }
    }
  });
  assert.equal(formatAverage(result.average), '9,03');
  assert.equal(roundSummaryGrade(result.average), 9);
});

test('D19: averages truncate to two decimals and topic rounds once from the exact value', () => {
  assert.equal(formatAverage(6.478), '6,47');
  assert.equal(roundSummaryGrade(6.478), 6);
});

test('D19: no calculated grade in one semester leaves annual average and grade empty', () => {
  const ranges = topicRanges([control('a', '2026-10-01')]);
  const averages = calculateSummaryAverages(['s'], [first, second], second, 2026, ranges,
    { records: {}, weights: {}, marks: { 'a:s': { manualTopicGrade: 8 } } }, {});
  assert.equal(averages.s.yearAverage, null);
  assert.equal(averages.s.yearGrade, null);
});

test('D19: mock repository topic data produces the same semester average', async () => {
  const repository = new MockJournalRepository();
  const grades = [8, 9, 10];
  const dates = ['2026-12-19', '2026-12-20', '2026-12-21'];
  for (let i = 0; i < grades.length; i++) {
    const lesson = await repository.createLesson('algebra-8a', {
      date: dates[i], number: 10, topic: 'T-125 topic ' + (i + 1)
    });
    await repository.setLessonWorkType(lesson.id, 'control');
    await repository.markLessonHeld(lesson.id);
    await repository.saveTopicMark(lesson.id, 'student-01', { manualTopicGrade: grades[i] });
  }
  const lessons = await repository.getLessons('algebra-8a');
  const term = (await repository.getTerms()).find((item) => item.number === 1);
  const data = await repository.getTopicJournalData('algebra-8a', lessons);
  const result = calculateSemesterSummary('student-01', term, topicRanges(lessons), data);
  assert.equal(formatAverage(result.average), '9,03');
  assert.equal(roundSummaryGrade(result.average), 9);
});

test('D19: semester II summary query retrieves both semester marks and annual marks', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async get(path, query) {
      calls.push({ path, query });
      if (path === 'summary_marks') return [
        { student_id: 's', term_id: 't1', school_year: null, value: 9 },
        { student_id: 's', term_id: 't2', school_year: null, value: 10 },
        { student_id: 's', term_id: null, school_year: 2026, value: 11 }
      ];
      return [];
    }
  });
  const data = await repository.getSummaryJournalData('j', second, 2026, [first, second]);
  assert.equal(data.marks['s:term:t1'], 9);
  assert.equal(data.marks['s:term:t2'], 10);
  assert.equal(data.marks['s:year:2026'], 11);
  assert.equal(calls.find((call) => call.path === 'summary_marks').query.or,
    '(term_id.in.(t1,t2),school_year.eq.2026)');
});
