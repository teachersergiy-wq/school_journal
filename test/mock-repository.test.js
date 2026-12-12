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
  assert.deepEqual(lessons[0], created);
  await assert.rejects(repository.createLesson(journalId, {
    date: '2026-11-22', number: '3', topic: 'Інша тема'
  }), /Урок із таким номером на цю дату вже існує/);
});

test('mock lesson update validates unique date/number and delete cascades mock records', async () => {
  const repository = new MockJournalRepository();
  const before = await repository.getLessonWindow('alg-13', 'algebra-8a');
  const updated = await repository.updateLesson('alg-13', {
    date: '2026-11-14', number: 2, topic: '  Виправлена тема  '
  });
  assert.deepEqual(updated, {
    id: 'alg-13', date: '2026-11-14', number: 2, topic: 'Виправлена тема', journalId: 'algebra-8a'
  });
  await assert.rejects(repository.updateLesson('alg-13', {
    date: '2026-11-11', number: 2, topic: 'Дубль'
  }), /У цьому журналі вже є урок на цю дату з таким номером/);
  await repository.deleteLesson('alg-13');
  await assert.rejects(repository.getLessonWindow('alg-13', 'algebra-8a'), /Урок не знайдено/);
  assert.ok(before.students.some((student) => student.record?.assessments?.length));
});
