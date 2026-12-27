import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLessonPlanPaste } from '../src/data/lesson-plan.js';
import { MockJournalRepository } from '../src/data.js';

test('lesson plan paste parser removes leading numbering and skips blank lines', () => {
  assert.deepEqual(parseLessonPlanPaste('1. Перша тема\n\n2) Друга тема\n  3.   Третя тема  \nБез номера'), [
    'Перша тема', 'Друга тема', 'Третя тема', 'Без номера'
  ]);
});

test('mock lesson plan save preserves used items, updates order and supports bulk additions', async () => {
  const repository = new MockJournalRepository();
  const before = await repository.getJournalSequence('algebra-8a', 'demo-term-1');
  assert.equal(before.planItems[0].inUse, true);
  await assert.rejects(
    repository.saveLessonPlan('algebra-8a', 'demo-term-1', before.planItems.slice(1).map((item) => ({ ...item, workType: item.workType }))),
    (error) => error.code === 'plan_item_in_use'
  );
  const reordered = before.planItems.map((item) => ({ id: item.id, topic: item.topic, workType: item.workType }));
  [reordered[0], reordered[1]] = [reordered[1], reordered[0]];
  reordered[0] = { ...reordered[0], topic: 'Друга тема', workType: 'independent' };
  reordered[1] = { ...reordered[1], topic: 'Оновлена тема', workType: 'control' };
  reordered.pop();
  reordered.push({ topic: 'Додана з буфера', workType: null });
  await repository.saveLessonPlan('algebra-8a', 'demo-term-1', reordered);
  const after = await repository.getJournalSequence('algebra-8a', 'demo-term-1');
  assert.equal(after.planItems.length, reordered.length);
  assert.equal(after.planItems[0].id, reordered[0].id);
  assert.equal(after.planItems[0].topic, 'Друга тема');
  assert.equal(after.planItems[0].workType, 'independent');
  assert.equal(after.planItems[0].inUse, true);
  assert.equal(after.planItems[1].topic, 'Оновлена тема');
  assert.equal(after.planItems[1].workType, 'control');
  assert.equal(after.planItems.at(-1).topic, 'Додана з буфера');
});

test('mock planned lesson does not lock its topic, but a held lesson does', async () => {
  const repository = new MockJournalRepository();
  const created = await repository.createLesson('algebra-8a', {
    date: '2026-11-16', number: 1, topic: ''
  });
  const before = await repository.getJournalSequence('algebra-8a', 'demo-term-1');
  const plannedLesson = before.lessons.find((lesson) => lesson.id === created.id);
  assert.equal(plannedLesson.status, 'planned');
  assert.equal(plannedLesson.effectiveTopic, 'Тема плану 16');
  assert.equal(plannedLesson.planItemId, before.planItems[15].id);
  assert.equal(before.planItems[15].inUse, false);

  const withoutPlannedTopic = before.planItems
    .filter((item) => item.id !== before.planItems[15].id)
    .map(({ id, topic, workType }) => ({ id, topic, workType }));
  await repository.saveLessonPlan('algebra-8a', 'demo-term-1', withoutPlannedTopic);

  const after = await repository.getJournalSequence('algebra-8a', 'demo-term-1');
  assert.equal(after.planItems.some((item) => item.topic === 'Тема плану 16'), false);
  assert.equal(after.planItems[0].inUse, true);
  await assert.rejects(
    repository.saveLessonPlan('algebra-8a', 'demo-term-1', after.planItems.slice(1).map(({ id, topic, workType }) => ({ id, topic, workType }))),
    (error) => error.code === 'plan_item_in_use'
  );
});
