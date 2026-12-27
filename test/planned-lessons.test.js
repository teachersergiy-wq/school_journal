import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';

test('mock planned sequence returns whole-year lessons, terms, plan items and continuous numbers', async () => {
  const repository = new MockJournalRepository();
  const result = await repository.getJournalSequence('algebra-8a', null);
  assert.equal(result.terms.length, 2);
  assert.equal(result.lessons.length, 15);
  assert.equal(result.lessons[0].continuousNumber, 1);
  assert.equal(result.lessons.at(-1).continuousNumber, 15);
  assert.equal(result.planItems.length, 18);
  assert.equal(result.planItems.every((item) => item.termId === 'demo-term-1'), true);
  assert.equal(result.lessons[0].effectiveTopic, 'Дійсні числа');
});

test('mock planned sequence filters rows and plan topics by selected term', async () => {
  const repository = new MockJournalRepository();
  const first = await repository.getJournalSequence('algebra-8a', 'demo-term-1');
  const second = await repository.getJournalSequence('algebra-8a', 'demo-term-2');
  assert.equal(first.lessons.length, 15);
  assert.equal(first.planItems.length, 18);
  assert.equal(second.lessons.length, 0);
  assert.equal(second.planItems.length, 0);
});

test('mock planned sequence preserves manual extra lessons as unnumbered rows', async () => {
  const repository = new MockJournalRepository();
  const created = await repository.createLesson('algebra-8a', {
    date: '2026-12-02', number: 3, topic: 'Додаткова тема', kind: 'extra'
  });
  const result = await repository.getJournalSequence('algebra-8a', null);
  const lesson = result.lessons.find((item) => item.id === created.id);
  assert.equal(lesson.continuousNumber, null);
  assert.equal(lesson.kind, 'extra');
  assert.equal(lesson.topic, 'Додаткова тема');
  assert.equal(lesson.effectiveTopic, 'Додаткова тема');
});

test('mock planned sequence removes continuous number from replaced lessons', async () => {
  const repository = new MockJournalRepository();
  await repository.setLessonReplaced('alg-01', 'Інший учитель');
  const result = await repository.getJournalSequence('algebra-8a', null);
  const lesson = result.lessons.find((item) => item.id === 'alg-01');
  assert.equal(lesson.status, 'replaced');
  assert.equal(lesson.continuousNumber, null);
});

test('mock planned regular lesson uses the computed plan topic when its topic is empty', async () => {
  const repository = new MockJournalRepository();
  const created = await repository.createLesson('geometry-8a', {
    date: '2026-12-03', number: 4, topic: ''
  });
  const result = await repository.getJournalSequence('geometry-8a', null);
  const lesson = result.lessons.find((item) => item.id === created.id);
  assert.equal(lesson.status, 'planned');
  assert.equal(lesson.topic, '');
  assert.equal(lesson.effectiveTopic, 'Подібність трикутників');
});

test('Supabase planned sequence calls held sync best-effort and maps five-column data', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) {
      calls.push({ type: 'rpc', name, params });
      if (name === 'sync_held_lessons') throw new Error('sync unavailable');
      if (name === 'get_journal_sequence') return [{
        continuous_number: 7, lesson_id: 'lesson-1', lesson_date: '2026-10-05',
        slot_number: 2, starts_at: '10:30:00', topic: null, status: 'planned',
        kind: 'regular', work_type: null, effective_topic: 'Тема з плану',
        plan_item_id: 'plan-1', plan_position: 3
      }];
      return [];
    },
    async get(path, params) {
      calls.push({ type: 'get', path, params });
      if (path === 'terms') return [{
        id: 'term-1', name: 'I семестр', starts_on: '2026-09-01', ends_on: '2027-01-15'
      }];
      if (path === 'lesson_plan_items') return [
        { id: 'plan-1', term_id: 'term-1', position: 3, topic: 'Тема з RPC', work_type: 'control' },
        { id: 'plan-2', term_id: 'term-1', position: 4, topic: 'Тема з lessons', work_type: null }
      ];
      if (path === 'lessons') return [{ id: 'lesson-1', other_teacher_name: 'Колега Тестовий', plan_item_id: 'plan-2' }];
      if (path === 'bell_slots') return [{
        term_id: 'term-1', slot_number: 2, starts_at: '10:30:00', ends_at: '11:15:00'
      }];
      return [];
    }
  });
  const result = await repository.getJournalSequence('journal-1', null);
  assert.deepEqual(result.lessons[0], {
    id: 'lesson-1', date: '2026-10-05', number: 2, continuousNumber: 7,
    startsAt: '10:30:00', endsAt: '11:15:00', topic: '',
    effectiveTopic: 'Тема з плану', status: 'planned', kind: 'regular',
    ownWorkType: null, workType: 'control', workTypeSource: 'plan', planItemId: 'plan-1', planPosition: 3,
    otherTeacherName: 'Колега Тестовий'
  });
  assert.equal(result.terms[0].name, 'I семестр');
  assert.equal(result.planItems.length, 2);
  assert.equal(result.planItems[0].workType, 'control');
  assert.equal(result.planItems[0].inUse, false);
  assert.equal(result.planItems[1].inUse, true);
  assert.ok(calls.some((call) => call.type === 'get' && call.path === 'lessons' &&
    call.params.select === 'id,other_teacher_name,plan_item_id'));
  assert.ok(calls.some((call) => call.type === 'rpc' && call.name === 'sync_held_lessons'));
  assert.ok(calls.some((call) => call.type === 'rpc' && call.name === 'get_journal_sequence' &&
    call.params.p_journal_id === 'journal-1' && call.params.p_term_id === null));
});


test('mock semester generation previews counts, creates missing lessons and is idempotent', async () => {
  const repository = new MockJournalRepository();
  const before = await repository.getJournalSequence('algebra-8a', 'demo-term-1');
  const heldBefore = before.lessons.find((lesson) => lesson.id === 'alg-01');
  const preview = await repository.previewGenerateLessons('demo-term-1');
  const algebra = preview.find((row) => row.journalId === 'algebra-8a');
  assert.equal(algebra.alreadyExist, 15);
  assert.equal(algebra.toCreate, 3);
  assert.equal(algebra.skippedCalendar, 1);
  assert.equal(algebra.toRemove, 0);
  assert.equal(algebra.keptWithData, 0);
  assert.equal((await repository.getJournalSequence('algebra-8a', 'demo-term-1')).lessons.length, before.lessons.length);

  const expectedCreated = preview.reduce((sum, row) => sum + row.toCreate, 0);
  const expectedSkippedCalendar = preview.reduce((sum, row) => sum + row.skippedCalendar, 0);
  const result = await repository.generateLessons('demo-term-1');
  assert.equal(result.created, expectedCreated);
  assert.equal(result.skippedCalendar, expectedSkippedCalendar);
  assert.equal(result.removed, 0);
  const after = await repository.getJournalSequence('algebra-8a', 'demo-term-1');
  assert.equal(after.lessons.filter((lesson) => lesson.kind === 'regular').length, 18);
  assert.equal(after.lessons.find((lesson) => lesson.id === 'alg-01').status, heldBefore.status);

  const secondPreview = await repository.previewGenerateLessons('demo-term-1');
  assert.equal(secondPreview.find((row) => row.journalId === 'algebra-8a').toCreate, 0);
  const secondRun = await repository.generateLessons('demo-term-1');
  assert.equal(secondRun.created, 0);
});

test('mock generation requires a selected semester', async () => {
  const repository = new MockJournalRepository();
  await assert.rejects(() => repository.previewGenerateLessons(null), /Оберіть семестр/);
  await assert.rejects(() => repository.generateLessons('all'), /Оберіть семестр/);
});

test('Supabase generation methods call preview and apply RPCs and map their results', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) {
      calls.push({ name, params });
      if (name === 'generate_lessons_preview') return [{
        journal_id: 'journal-1', class_grade: 8, class_letter: 'А', subject_name: 'Алгебра',
        to_create: 3, already_exist: 12, skipped_calendar: 2, to_remove: 1, kept_with_data: 4
      }];
      if (name === 'generate_lessons') return [{
        created: 3, skipped_exists: 12, skipped_calendar: 2, removed: 1, kept_with_data: 4
      }];
      return [];
    }
  });
  const preview = await repository.previewGenerateLessons('term-1');
  assert.deepEqual(preview[0], {
    journalId: 'journal-1', classGrade: 8, classLetter: 'А', subjectName: 'Алгебра',
    toCreate: 3, alreadyExist: 12, skippedCalendar: 2, toRemove: 1, keptWithData: 4
  });
  const result = await repository.generateLessons('term-1');
  assert.deepEqual(result, { created: 3, skippedExists: 12, skippedCalendar: 2, removed: 1, keptWithData: 4 });
  assert.deepEqual(calls, [
    { name: 'generate_lessons_preview', params: { p_term_id: 'term-1' } },
    { name: 'generate_lessons', params: { p_term_id: 'term-1' } }
  ]);
});


test('Supabase lesson plan save sends the complete ordered array through save_lesson_plan', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) { calls.push({ name, params }); return null; }
  });
  const result = await repository.saveLessonPlan('journal-1', 'term-1', [
    { id: 'plan-2', topic: 'Друга тема', workType: 'control' },
    { topic: 'Нова тема', workType: null }
  ]);
  assert.deepEqual(result, { saved: 2 });
  assert.deepEqual(calls, [{
    name: 'save_lesson_plan',
    params: {
      p_journal_id: 'journal-1',
      p_term_id: 'term-1',
      p_items: [
        { id: 'plan-2', topic: 'Друга тема', work_type: 'control' },
        { topic: 'Нова тема', work_type: null }
      ]
    }
  }]);
});

test('Supabase lesson plan save maps plan_item_in_use to a friendly error', async () => {
  const repository = new SupabaseJournalRepository({}, {
    async rpc() { throw new Error('plan_item_in_use: item is fixed to a lesson'); }
  });
  await assert.rejects(
    repository.saveLessonPlan('journal-1', 'term-1', [{ id: 'plan-1', topic: 'Тема', workType: null }]),
    (error) => error.code === 'plan_item_in_use' && /використано в уроці/.test(error.message)
  );
});
