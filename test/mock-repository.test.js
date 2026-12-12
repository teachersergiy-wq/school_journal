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
  assert.equal(lesson.status, 'cancelled');
  assert.equal(lesson.note, 'Причина');
  await repository.markLessonHeld(created.id);
  lesson = (await repository.getLessons('algebra-8a')).find((item) => item.id === created.id);
  assert.equal(lesson.status, 'held');
  await assert.rejects(repository.setLessonStatus(created.id, 'replaced', 'x'.repeat(301)), /Не вдалося змінити статус уроку/);
});
