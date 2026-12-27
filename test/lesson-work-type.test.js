import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { buildJournalGrid } from '../src/data/journal-grid-model.js';
import { getLessonWorkTypePresentation } from '../src/data/lesson-status-model.js';
import { resolveLessonWorkType } from '../src/data/lesson-work-type.js';

test('own work type wins, and the control keeps inherited values separate', () => {
  assert.deepEqual(resolveLessonWorkType('independent', 'control'), {
    ownWorkType: 'independent', workType: 'independent', workTypeSource: 'lesson'
  });
  const inherited = resolveLessonWorkType(null, 'control');
  const presentation = getLessonWorkTypePresentation(inherited);
  assert.equal(presentation.options.find((option) => option.selected).value, null);
  assert.match(presentation.hint, /успадковано з плану: Контрольна робота/);
  assert.match(presentation.hint, /Без власного типу/);
  assert.equal(resolveLessonWorkType(null, null).workType, null);
});

test('a null grid row does not hide the effective planned work type', () => {
  const grid = buildJournalGrid([{
    lesson_id: 'lesson-1', student_id: 'student-1', full_name: 'Учень 01',
    lesson_work_type: null
  }], [{ id: 'lesson-1', date: '2026-11-20', number: 1, ...resolveLessonWorkType(null, 'control') }]);
  assert.equal(grid.lessons[0].workType, 'control');
  assert.equal(grid.lessons[0].highlighted, true);
});

test('mock reads plan types without persisting them on lessons', async () => {
  const repo = new MockJournalRepository();
  const plan = await repo.getJournalSequence('algebra-8a', 'demo-term-1');
  await repo.saveLessonPlan('algebra-8a', 'demo-term-1', plan.planItems.map((item) => ({
    id: item.id, topic: item.topic, workType: item.position === 16 ? 'control' : item.workType
  })));
  const created = await repo.createLesson('algebra-8a', { date: '2026-11-20', number: 1, topic: '' });
  const read = async () => (await repo.getLessons('algebra-8a')).find((lesson) => lesson.id === created.id);
  assert.equal((await read()).workType, 'control');
  assert.equal((await read()).ownWorkType, null);
  assert.equal((await repo.getLessonWindow(created.id, 'algebra-8a')).lesson.workTypeSource, 'plan');
  const grid = await repo.getJournalGrid({ journalId: 'algebra-8a', from: '2026-11-20', to: '2026-11-20' });
  assert.equal(grid.lessons[0].highlighted, true);
  await repo.setLessonWorkType(created.id, 'independent');
  assert.equal((await read()).workType, 'independent');
  await repo.setLessonWorkType(created.id, null);
  assert.equal((await read()).workType, 'control');
  assert.equal((await read()).ownWorkType, null);
});

test('Supabase maps the sequence plan reference consistently in lists and the lesson window', async () => {
  let own = null;
  const writes = [];
  const repo = new SupabaseJournalRepository({}, {
    async rpc(name) {
      if (name === 'get_journal_sequence') return [{
        lesson_id: 'lesson-1', lesson_date: '2026-11-20', slot_number: 1,
        status: 'planned', kind: 'regular', work_type: own, plan_item_id: 'plan-1'
      }];
      return [];
    },
    async get(path) {
      if (path === 'lessons') return [{ id: 'lesson-1', journal_id: 'journal-1',
        lesson_date: '2026-11-20', lesson_number: 1, status: 'planned', kind: 'regular', work_type: own }];
      if (path === 'lesson_plan_items') return [{ id: 'plan-1', work_type: 'control' }];
      if (path === 'v_lesson_numbers' || path === 'behavior_marks' || path === 'v_lesson_window' || path === 'terms') return [];
      throw Error('Unexpected table ' + path);
    },
    async patch(path, query, body) { writes.push(body); own = body.work_type; return [{ id: 'lesson-1', work_type: own }]; }
  });
  repo.getBellSlotsForDates = async () => new Map();
  const list = (await repo.getLessons('journal-1'))[0];
  const sequence = (await repo.getJournalSequence('journal-1')).lessons[0];
  const window = (await repo.getLessonWindow('lesson-1')).lesson;
  for (const lesson of [list, sequence, window]) {
    assert.equal(lesson.workType, 'control');
    assert.equal(lesson.ownWorkType, null);
    assert.equal(lesson.workTypeSource, 'plan');
  }
  await repo.setLessonWorkType('lesson-1', 'independent');
  assert.equal((await repo.getLessonWindow('lesson-1')).lesson.workType, 'independent');
  await repo.setLessonWorkType('lesson-1', null);
  assert.equal((await repo.getLessonWindow('lesson-1')).lesson.workType, 'control');
  assert.deepEqual(writes, [{ work_type: 'independent' }, { work_type: null }]);
});
