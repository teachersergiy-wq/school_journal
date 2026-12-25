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
