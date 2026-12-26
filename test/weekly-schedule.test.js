import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { buildWeeklyReadiness, countLessonsPerJournal, getScheduleChangeDates, validateEffectiveDate, validateScheduleRange, validateWeeklyScheduleEntries } from '../src/data/weekly-schedule.js';

const journals = [
  { id: 'journal-a', classId: 'class-a', className: '8-А', subject: 'Алгебра' },
  { id: 'journal-b', classId: 'class-b', className: '9-Б', subject: 'Геометрія' }
];

test('validates weekly schedule range and normalizes optional room', () => {
  assert.deepEqual(validateScheduleRange('2027-01-11', '2027-05-28'), { from: '2027-01-11', to: '2027-05-28' });
  assert.throws(() => validateScheduleRange('2027-02-30', '2027-05-28'), /дати дії розкладу/);
  assert.deepEqual(validateWeeklyScheduleEntries([
    { weekday: 5, slot_number: 2, journal_id: 'journal-b' },
    { weekday: 1, slotNumber: 1, journalId: 'journal-a', room: '  204  ' }
  ], journals), [
    { weekday: 1, slotNumber: 1, journalId: 'journal-a', room: '204' },
    { weekday: 5, slotNumber: 2, journalId: 'journal-b', room: null }
  ]);
});

test('validation catches a teacher slot clash and invalid weekdays before saving', () => {
  assert.throws(() => validateWeeklyScheduleEntries([
    { weekday: 1, slotNumber: 2, journalId: 'journal-a' },
    { weekday: 1, slotNumber: 2, journalId: 'journal-b' }
  ], journals), /дні й номері уроку/);
  assert.throws(() => validateWeeklyScheduleEntries([{ weekday: 8, slotNumber: 1, journalId: 'journal-a' }], journals), /День тижня/);
});

test('counts lessons per journal, including journals with no assigned cells', () => {
  assert.deepEqual(countLessonsPerJournal([
    { weekday: 1, slotNumber: 1, journalId: 'journal-a' },
    { weekday: 3, slotNumber: 2, journalId: 'journal-a' }
  ], journals), [
    { journalId: 'journal-a', className: '8-А', subject: 'Алгебра', lessonsPerWeek: 2 },
    { journalId: 'journal-b', className: '9-Б', subject: 'Геометрія', lessonsPerWeek: 0 }
  ]);
});

test('mock repository keeps schedule date ranges and preserves weekend entries on semester save', async () => {
  const repo = new MockJournalRepository();
  const existing = await repo.getWeeklyScheduleForDate('2026-09-07');
  assert.equal(existing.filter((row) => row.weekday <= 5).length, 8);
  assert.equal((await repo.getWeeklyScheduleInRange('2026-09-01', '2026-12-24')).length, 8);
  const weekend = { weekday: 6, slotNumber: 1, journalId: 'geometry-8a', room: '206', validFrom: '2026-09-01', validTo: '2027-05-31' };
  repo.weeklyScheduleEntries.push(weekend);
  const weekdays = existing.filter((row) => row.weekday <= 5).map((row) => ({
    weekday: row.weekday, slotNumber: row.slotNumber, journalId: row.journalId, room: row.room
  }));
  await repo.setWeeklySchedule('2026-09-01', '2026-12-24', [...weekdays, {
    weekday: 6, slotNumber: 1, journalId: 'geometry-8a', room: '206'
  }]);
  const after = await repo.getWeeklyScheduleForDate('2026-12-24');
  assert.ok(after.some((row) => row.weekday === 6 && row.journalId === 'geometry-8a' && row.room === '206'));
  assert.equal((await repo.getWeeklyScheduleForDate('2026-12-25')).filter((row) => row.weekday <= 5).length, 8);
});


test('readiness lists missing schedule, bells, calendar days, and topic count mismatches', () => {
  const result = buildWeeklyReadiness({
    entries: [],
    preview: [
      { journalId: 'journal-a', classGrade: 8, classLetter: 'А', subjectName: 'Алгебра', toCreate: 4, alreadyExist: 1 },
      { journalId: 'journal-b', classGrade: 9, classLetter: 'Б', subjectName: 'Геометрія', toCreate: 3, alreadyExist: 0 }
    ],
    planCounts: { 'journal-a': 7, 'journal-b': 1 },
    calendarDays: [],
    bells: []
  });
  assert.equal(result.lessonCount, 7);
  assert.equal(result.warnings.length, 5);
  assert.ok(result.warnings.some((warning) => warning.includes('тижневий розклад')));
  assert.ok(result.warnings.some((warning) => warning.includes('дзвінки')));
  assert.ok(result.warnings.some((warning) => warning.includes('неробочі дні')));
  assert.ok(result.warnings.some((warning) => warning.includes('тем (7) більше')));
  assert.ok(result.warnings.some((warning) => warning.includes('тем (1) менше')));
});

test('validates effective date against the selected semester and lists weekday version boundaries', () => {
  const selected = { startsOn: '2027-01-11', endsOn: '2027-05-28' };
  assert.equal(validateEffectiveDate(selected, '2027-02-03'), '2027-02-03');
  assert.throws(() => validateEffectiveDate(selected, '2027-01-10'), /межах обраного семестру/);
  assert.throws(() => validateEffectiveDate(selected, '2027-05-29'), /межах обраного семестру/);
  assert.deepEqual(getScheduleChangeDates([
    { validFrom: '2027-01-11', validTo: null },
    { validFrom: '2027-03-02', validTo: null },
    { validFrom: '2027-01-11', validTo: '2027-05-28' }
  ], '2027-01-11', '2027-05-28'), [
    '2027-03-02 — початок версії',
    '2027-05-28 — останній день версії'
  ]);
});

test('semester-end validTo is not an interior schedule change', () => {
  assert.deepEqual(getScheduleChangeDates([
    { validFrom: '2027-01-11', validTo: '2027-05-28' }
  ], '2027-01-11', '2027-05-28'), []);
});
