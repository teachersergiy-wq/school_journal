import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';

test('mock lesson window returns teacher homework text saved through the shared method', async () => {
  const repo = createRepository({ dataSource: 'mock' });
  await repo.saveLessonHomework('alg-01', 'Опрацювати § 12');
  const windowData = await repo.getLessonWindow('alg-01', 'algebra-8a');
  assert.equal(windowData.lesson.homeworkText, 'Опрацювати § 12');
});

test('Supabase lesson window selects and maps lessons.homework_text', async () => {
  const calls = [];
  const client = {
    get: async (table, query) => {
      calls.push([table, query]);
      if (table === 'lessons') return [{
        id: 'lesson-sb', journal_id: 'journal-sb', lesson_date: '2027-01-01',
        lesson_number: 2, topic: 'Рівняння', status: 'planned', kind: 'regular',
        homework_text: 'Read page 12'
      }];
      if (table === 'v_lesson_window' || table === 'behavior_marks') return [];
      throw new Error('Unexpected table: ' + table);
    },
    rpc: async () => [{ lesson_id: 'lesson-sb', continuous_number: 4, plan_item_id: null }]
  };
  const repo = new SupabaseJournalRepository({}, client);
  const data = await repo.getLessonWindow('lesson-sb');
  assert.equal(data.lesson.homeworkText, 'Read page 12');
  assert.match(calls.find(([table]) => table === 'lessons')[1].select, /homework_text/);
});

test('lesson window has a separate teacher homework form, focus template and explicit save', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = source.indexOf('function lessonWindow() {');
  const end = source.indexOf('\nfunction render()', start);
  const windowSource = source.slice(start, end);
  assert.match(windowSource, /!dialogMode \? '<form class="lesson-homework"/);
  assert.match(windowSource, /name="homeworkText" maxlength="500"/);
  assert.match(windowSource, /Опрацювати §, виконати впр\./);
  assert.match(windowSource, /template\.indexOf\('§'\) \+ 1/);
  assert.match(windowSource, /repo\.saveLessonHomework\(s\.lesson\.id, input\.value\)/);
  assert.match(source, /function lessonWindowDirty\(\)[\s\S]*captureLessonDrafts\(app\)/);
  assert.match(windowSource, /data-lesson-homework-error role="alert"/);
});

test('lesson-window save failure keeps the draft and shows an accessible error', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function saveLessonWindowHomework(form) {');
  const end = source.indexOf('\n}\nfunction sequenceButtons', start);
  const saver = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(saver, /catch \(error\)[\s\S]*errorBox\.textContent/);
  assert.match(saver, /controls\.forEach\(\(control\) => \{ control\.disabled = false; \}\)/);
});
