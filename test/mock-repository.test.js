import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';

test('mock lesson creation is visible immediately and rejects duplicate journal/date/number', async () => {
  const repository = new MockJournalRepository();
  const journalId = 'geometry-8a';
  const created = await repository.createLesson(journalId, {
    date: '2026-11-22', number: 3, topic: 'Нова тема'
  });
  const lessons = await repository.getLessons(journalId);
  assert.equal(lessons[0].id, created.id);
  assert.equal(lessons[0].continuousNumber, 3);
  await assert.rejects(repository.createLesson(journalId, {
    date: '2026-11-22', number: '3', topic: 'Інша тема'
  }), /У цьому журналі вже є урок на цю дату в цей час за розкладом/);
});

test('mock lesson update validates unique date/number and protects marked held lessons', async () => {
  const repository = new MockJournalRepository();
  const before = await repository.getLessonWindow('alg-13', 'algebra-8a');
  const updated = await repository.updateLesson('alg-13', {
    date: '2026-11-14', number: 2, topic: '  Виправлена тема  '
  });
  assert.deepEqual(updated, {
    id: 'alg-13', date: '2026-11-14', number: 2, topic: 'Виправлена тема',
    status: 'held', kind: 'regular', workType: null, note: '', otherTeacherName: '', planItem: true
  });
  await assert.rejects(repository.updateLesson('alg-13', {
    date: '2026-11-11', number: 2, topic: 'Дубль'
  }), /У цьому журналі вже є урок на цю дату в цей час за розкладом/);
  await assert.rejects(repository.deleteLesson('alg-13'), (error) => error.code === 'lesson_delete_forbidden');
  const after = await repository.getLessonWindow('alg-13', 'algebra-8a');
  assert.ok(after.students.some((student) => student.record?.assessments?.length));
  assert.ok(before.students.some((student) => student.record?.assessments?.length));
});

test('mock lesson status, work type, and mark-held methods share the lesson model', async () => {
  const repository = new MockJournalRepository();
  const created = await repository.createLesson('algebra-8a', { date: '2026-12-20', number: 1, topic: 'Майбутня тема' });
  assert.equal(created.status, 'planned');
  assert.equal(created.kind, 'regular');
  assert.equal(created.workType, null);
  await repository.setLessonWorkType(created.id, 'independent');
  let lesson = (await repository.getLessons('algebra-8a')).find((item) => item.id === created.id);
  assert.equal(lesson.workType, 'independent');
  await repository.setLessonStatus(created.id, 'cancelled', 'Причина');
  lesson = (await repository.getLessons('algebra-8a')).find((item) => item.id === created.id);
  assert.equal(lesson, undefined);
  await repository.markLessonHeld(created.id);
  lesson = (await repository.getLessons('algebra-8a')).find((item) => item.id === created.id);
  assert.equal(lesson.status, 'held');
  await assert.rejects(repository.setLessonStatus(created.id, 'replaced', 'x'.repeat(301)), /Не вдалося змінити статус уроку/);
});

test('mock weekly schedule returns seven-day rows without creating lessons', async () => { const repository=new MockJournalRepository(); const before=(await repository.getLessons('algebra-8a')).length; const rows=await repository.getWeekSchedule('2026-12-21'); assert.ok(rows.length>0); assert.ok(rows.every(row=>row.day>='2026-12-21'&&row.day<='2026-12-27')); assert.equal((await repository.getLessons('algebra-8a')).length,before); });


test('mock weekly schedule keeps empty weekends empty but includes lessons on calendar days', async () => {
  const repository = new MockJournalRepository();
  const rows = await repository.getWeekSchedule('2026-11-16');
  assert.ok(rows.some((row) => row.day === '2026-11-16'));
  assert.ok(rows.some((row) => row.day === '2026-11-17'));
  assert.ok(rows.some((row) => row.day === '2026-11-19'));
  assert.ok(rows.some((row) => row.day === '2026-11-20'));
  assert.ok(rows.some((row) => row.day === '2026-11-18' && row.lessonId === 'demo-calendar-lesson-2026-11-18'));
  const weekendRows = rows.filter((row) => ['2026-11-21', '2026-11-22'].includes(row.day));
  assert.ok(weekendRows.every((row) => row.scheduleEntryId === null && row.overrideEntryId === null));
});
test('mock weekly schedule can move to the adjacent week without retaining previous rows', async () => {
  const repository = new MockJournalRepository();
  const firstWeek = await repository.getWeekSchedule('2026-12-21');
  const nextWeek = await repository.getWeekSchedule('2026-12-28');
  assert.ok(firstWeek.every((row) => row.day >= '2026-12-21' && row.day <= '2026-12-27'));
  assert.ok(nextWeek.every((row) => row.day >= '2026-12-28' && row.day <= '2027-01-03'));
  assert.ok(nextWeek.some((row) => row.day === '2026-12-28'));
  assert.notDeepEqual(firstWeek, nextWeek);
});
