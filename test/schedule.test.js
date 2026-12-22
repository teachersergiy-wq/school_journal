import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { formatSlotTime, getScheduleDisplayModel, getScheduleKindLabel, getScheduleStatusLabel, localIsoDate, mapDayScheduleRows, shiftIsoDate } from '../src/data/schedule.js';

test('local schedule dates shift by calendar day without UTC conversion', () => {
  assert.equal(localIsoDate(new Date(2026, 11, 23, 23, 30)), '2026-12-23');
  assert.equal(shiftIsoDate('2026-12-23', -1), '2026-12-22');
  assert.equal(shiftIsoDate('2026-12-23', 1), '2026-12-24');
});
test('schedule rows map contract fields and sort by slot number', () => {
  const rows = mapDayScheduleRows([
    { slot_number: 3, class_grade: 8, class_letter: 'А', subject_name: 'Алгебра', lesson_status: 'planned', lesson_kind: 'regular', continuous_number: 9, effective_topic: 'Рівняння' },
    { slot_number: 1, starts_at: '08:30:00', ends_at: '09:15:00', lesson_id: 'lesson-1', lesson_status: 'held', lesson_kind: 'regular', continuous_number: 8 }
  ]);
  assert.deepEqual(rows.map((row) => row.slotNumber), [1, 3]);
  assert.equal(rows[1].effectiveTopic, 'Рівняння');
  assert.equal(rows[1].classGrade, 8);
  assert.equal(rows[0].startsAt, '08:30:00');
});
test('schedule time uses em dash if either bell time is missing', () => {
  assert.equal(formatSlotTime(null, null), '—');
  assert.equal(formatSlotTime('08:30:00', null), '—');
  assert.equal(formatSlotTime('08:30:00', '09:15:00'), '08:30–09:15');
});
test('schedule status and kind labels cover contract values', () => {
  assert.equal(getScheduleStatusLabel('planned'), 'Заплановано');
  assert.equal(getScheduleStatusLabel('held'), 'Проведено');
  assert.equal(getScheduleStatusLabel('cancelled'), 'Скасовано');
  assert.equal(getScheduleStatusLabel('replaced'), 'Замінено');
  assert.equal(getScheduleKindLabel('regular'), 'Звичайний');
  assert.equal(getScheduleKindLabel('extra'), 'Додатковий');
  assert.equal(getScheduleKindLabel('substitution'), 'Заміна');
});
test('display model hides number for extra/substitution and exposes override', () => {
  const extra = getScheduleDisplayModel({ lesson_id: 'extra-1', lesson_kind: 'extra', continuous_number: 12, effective_topic: 'Додатковий урок', override_entry_id: 'override-1', override_state: 'normal' });
  assert.equal(extra.continuousNumber, null); assert.equal(extra.isUnnumbered, true);
  assert.equal(extra.topic, 'Додатковий урок'); assert.equal(extra.hasDayOverride, true);
  const substitution = getScheduleDisplayModel({ lesson_id: 'sub-1', lesson_kind: 'substitution', lesson_other_teacher_name: 'Іваненко І.І.' });
  assert.equal(substitution.otherTeacherName, 'Іваненко І.І.'); assert.equal(substitution.isUnnumbered, true);
  const cancelled = getScheduleDisplayModel({ lesson_id: 'cancel-1', lesson_kind: 'regular', lesson_status: 'cancelled', continuous_number: null });
  assert.equal(cancelled.continuousNumber, null); assert.equal(cancelled.isUnnumbered, true);
});
test('mock getDaySchedule returns ordered synthetic rows with contract shape', async () => {
  const repository = new MockJournalRepository(), rows = await repository.getDaySchedule('2026-12-23', null);
  assert.ok(rows.length > 0);
  assert.deepEqual(rows.map((row) => row.slotNumber), [...rows.map((row) => row.slotNumber)].sort((a,b)=>a-b));
  for (const field of ['journalId','classGrade','classLetter','subjectName','lessonId','lessonStatus','lessonKind','continuousNumber','effectiveTopic']) assert.ok(Object.hasOwn(rows[0],field), 'missing '+field);
  assert.ok(rows.every((row) => row.lessonId && row.classGrade === 8));
});
test('mock getDaySchedule returns no slots for weekend and calendar holiday', async () => {
  const repository = new MockJournalRepository();
  assert.deepEqual(await repository.getDaySchedule('2026-12-26'), []);
  assert.deepEqual(await repository.getDaySchedule('2026-11-18'), []);
});
