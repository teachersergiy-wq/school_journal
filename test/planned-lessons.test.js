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
      if (path === 'lesson_plan_items') return [{
        id: 'plan-1', term_id: 'term-1', position: 3, topic: 'Тема з плану'
      }];
      if (path === 'lessons') return [{ id: 'lesson-1', other_teacher_name: 'Колега Тестовий' }];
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
    workType: null, planItemId: 'plan-1', planPosition: 3,
    otherTeacherName: 'Колега Тестовий'
  });
  assert.equal(result.terms[0].name, 'I семестр');
  assert.equal(result.planItems.length, 1);
  assert.ok(calls.some((call) => call.type === 'rpc' && call.name === 'sync_held_lessons'));
  assert.ok(calls.some((call) => call.type === 'rpc' && call.name === 'get_journal_sequence' &&
    call.params.p_journal_id === 'journal-1' && call.params.p_term_id === null));
});
