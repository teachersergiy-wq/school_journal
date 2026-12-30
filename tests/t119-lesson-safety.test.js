import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';

test('T-119 mock repository protects held and marked lessons and restores inactive lessons', async () => {
  const repo = new MockJournalRepository();

  await assert.rejects(
    repo.deleteLesson('alg-01'),
    (error) => error.code === 'lesson_delete_forbidden'
      && error.message.includes('Скасуйте урок')
  );

  await assert.rejects(
    repo.restoreLesson('alg-13'),
    (error) => error.code === 'lesson_restore_forbidden'
  );

  const held = await repo.createLesson('algebra-8a', {
    date: '2027-02-02', number: 8, topic: 'Тестовий урок без позначок'
  });
  await repo.markLessonHeld(held.id);
  assert.deepEqual(await repo.restoreLesson(held.id), { id: held.id, status: 'planned' });

  const cancelled = await repo.createLesson('algebra-8a', {
    date: '2027-02-03', number: 8, topic: 'Скасований урок'
  });
  await repo.setLessonStatus(cancelled.id, 'cancelled');
  assert.deepEqual(await repo.restoreLesson(cancelled.id), { id: cancelled.id, status: 'planned' });

  const replaced = await repo.createLesson('algebra-8a', {
    date: '2027-02-04', number: 8, topic: 'Замінений урок'
  });
  await repo.setLessonStatus(replaced.id, 'replaced');
  assert.deepEqual(await repo.restoreLesson(replaced.id), { id: replaced.id, status: 'planned' });

  const inactive = await repo.getLessons('algebra-8a');
  assert.ok(inactive.some((lesson) => lesson.id === cancelled.id));
  assert.ok(inactive.some((lesson) => lesson.id === replaced.id));
});
