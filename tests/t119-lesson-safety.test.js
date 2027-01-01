import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { lessonWindowHasMarks, resolveLessonMutationState } from '../src/data/lesson-marks.js';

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

  const future = await repo.createLesson('algebra-8a', {
    date: '2027-02-02', number: 8, topic: 'Майбутній урок'
  });
  await assert.rejects(repo.markLessonHeld(future.id),
    (error) => error.code === 'lesson_hold_future');

  const held = await repo.createLesson('algebra-8a', {
    date: '2026-12-02', number: 8, topic: 'Тестовий урок без позначок'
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

  const markedPast = await repo.createLesson('algebra-8a', {
    date: '2026-12-01', number: 8, topic: 'Скасований урок із позначкою'
  });
  await repo.saveLessonRecord(markedPast.id, 'student-01', { isAbsent: true });
  await repo.setLessonStatus(markedPast.id, 'cancelled');
  assert.deepEqual(await repo.restoreLesson(markedPast.id), { id: markedPast.id, status: 'held' });
  assert.equal((await repo.getLessonWindow(markedPast.id, 'algebra-8a')).lesson.status, 'held');

  const emptyRecordLesson = await repo.createLesson('algebra-8a', {
    date: '2027-02-05', number: 8, topic: 'Урок із порожнім записом'
  });
  await repo.saveLessonRecord(emptyRecordLesson.id, 'student-01', {
    isAbsent: false, homework: null, hasNotebook: null, hasTextbook: null,
    notTakingNotes: null, boardRefused: false, lateMinutes: null, behavior: [], exits: []
  });
  assert.equal((await repo.getLessonDeleteGuard(emptyRecordLesson.id)).hasMarks, false);
  assert.deepEqual(await repo.deleteLesson(emptyRecordLesson.id), { id: emptyRecordLesson.id });

  const inactive = await repo.getLessons('algebra-8a');
  assert.ok(inactive.some((lesson) => lesson.id === cancelled.id));
  assert.ok(inactive.some((lesson) => lesson.id === replaced.id));
});

test('T-119 mark guard ignores empty record rows but counts actual marks and topic marks', async () => {
  const repo = Object.create(SupabaseJournalRepository.prototype);
  const emptyWindow = {
    lesson: { id: 'lesson-1', status: 'planned' },
    students: [{ record: { id: 'record-1', isAbsent: false, homework: null, hasNotebook: null,
      hasTextbook: null, notTakingNotes: null, boardRefused: false, lateMinutes: null,
      behavior: [], exits: [], assessments: [] } }]
  };
  repo.getLessonWindow = async () => emptyWindow;
  repo.client = { get: async () => [] };
  assert.deepEqual(await repo.getLessonDeleteGuard('lesson-1'), {
    status: 'planned', recordCount: 1, assessmentCount: 0, topicMarkCount: 0, hasMarks: false
  });

  assert.equal(lessonWindowHasMarks(emptyWindow), false);
  assert.equal(lessonWindowHasMarks({ students: [{ record: { ...emptyWindow.students[0].record, homework: 'done' } }] }), true);
  assert.equal(lessonWindowHasMarks({ students: [{ record: { ...emptyWindow.students[0].record, behavior: ['active'] } }] }), true);
  assert.equal(lessonWindowHasMarks({ students: [{ record: { ...emptyWindow.students[0].record, exits: [{ reason: 'toilet' }] } }] }), true);
  assert.equal(lessonWindowHasMarks({ students: [{ record: { ...emptyWindow.students[0].record, assessments: [{ value: 10 }] } }] }), true);

  repo.client.get = async () => [{ id: 'topic-mark-1' }];
  assert.equal((await repo.getLessonDeleteGuard('lesson-1')).hasMarks, true);
});

test('T-119 status mutation uses fresh inactive lesson state and recomputes restore action', () => {
  const stale = { id: 'lesson-1', status: 'held', note: 'old' };
  const fresh = { lesson: { id: 'lesson-1', status: 'cancelled', note: 'cancelled note' }, students: [] };
  const cancelled = resolveLessonMutationState(stale, fresh, { hasMarks: false });
  assert.equal(cancelled.lesson.status, 'cancelled');
  assert.equal(cancelled.lesson.note, 'cancelled note');
  assert.equal(cancelled.restoreAllowed, true);

  const replaced = resolveLessonMutationState(stale, {
    lesson: { id: 'lesson-1', status: 'replaced' }, students: []
  }, { hasMarks: true });
  assert.equal(replaced.lesson.status, 'replaced');
  assert.equal(replaced.restoreAllowed, true);

  const heldMarked = resolveLessonMutationState(stale, {
    lesson: { id: 'lesson-1', status: 'held' }, students: []
  }, { hasMarks: true });
  assert.equal(heldMarked.restoreAllowed, false);
});

test('T-119 Supabase repository blocks topic-mark deletion and calls restore_lesson RPC', async () => {
  const calls = [];
  const repo = Object.create(SupabaseJournalRepository.prototype);
  repo.getLessonWindow = async () => ({
    lesson: { id: 'lesson-1', status: 'cancelled' },
    students: [{ record: null }]
  });
  repo.client = {
    get: async (table) => {
      calls.push(['get', table]);
      if (table === 'topic_marks') return [{ id: 'topic-mark-1' }];
      return [];
    },
    delete: async () => { calls.push(['delete']); return [{ id: 'lesson-1' }]; },
    rpc: async (name, args) => { calls.push(['rpc', name, args]); return 'planned'; }
  };

  await assert.rejects(
    repo.deleteLesson('lesson-1'),
    (error) => error.code === 'lesson_delete_forbidden'
  );
  assert.equal(calls.some(([kind]) => kind === 'delete'), false);

  assert.deepEqual(await repo.restoreLesson('lesson-1'), { id: 'lesson-1', status: 'planned' });
  assert.ok(calls.some(([kind, name, args]) =>
    kind === 'rpc' && name === 'restore_lesson' && args.p_lesson_id === 'lesson-1'
  ));
});
