import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';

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
  const created = await repository.createLesson('algebra-8a', {
    date: '2026-12-02', number: 3, topic: ''
  });
  const result = await repository.getJournalSequence('algebra-8a', null);
  const lesson = result.lessons.find((item) => item.id === created.id);
  assert.equal(lesson.status, 'planned');
  assert.equal(lesson.topic, '');
  assert.equal(lesson.effectiveTopic, 'Тема плану 16');
});
