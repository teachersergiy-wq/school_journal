import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  LESSON_HOMEWORK_TEMPLATE,
  applyLessonHomeworkTemplate,
  applySavedLessonHomework,
  setLessonHomeworkError,
  renderPreservingLessonDrafts
} from '../src/data/lesson-homework.js';
import { createRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { captureLessonDrafts, restoreLessonDrafts } from '../src/data/lesson-ui-state.js';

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

test('lesson-window homework template restores the caret after native pointer placement', () => {
  const callbacks = [];
  const selections = [];
  const input = {
    value: '',
    setSelectionRange: (start, end) => selections.push([start, end]),
    ownerDocument: { activeElement: null }
  };
  input.ownerDocument.activeElement = input;
  assert.equal(applyLessonHomeworkTemplate(input, (callback) => callbacks.push(callback)), true);
  assert.equal(input.value, LESSON_HOMEWORK_TEMPLATE);
  const caret = LESSON_HOMEWORK_TEMPLATE.indexOf('§') + 1;
  assert.deepEqual(selections.at(-1), [caret, caret]);
  // Simulate the browser moving the caret to the click/touch position after focus.
  input.setSelectionRange(LESSON_HOMEWORK_TEMPLATE.length, LESSON_HOMEWORK_TEMPLATE.length);
  callbacks[0]();
  assert.deepEqual(selections.at(-1), [caret, caret]);
});

test('lesson-window homework template does not overwrite existing text or a changed draft', () => {
  const callbacks = [];
  const input = { value: 'Already entered', setSelectionRange() {}, ownerDocument: { activeElement: null } };
  assert.equal(applyLessonHomeworkTemplate(input, (callback) => callbacks.push(callback)), false);
  assert.equal(input.value, 'Already entered');
  input.value = '';
  input.ownerDocument.activeElement = input;
  applyLessonHomeworkTemplate(input, (callback) => callbacks.push(callback));
  input.value = 'User edited before animation frame';
  callbacks[0]();
  assert.equal(input.value, 'User edited before animation frame');
});

test('homework-save rerender restores the student selection draft and focus', () => {
  let studentSelection = 'student-2';
  let restoredFocus = null;
  const events = [];
  renderPreservingLessonDrafts({
    captureDrafts: () => ({ studentSelection }),
    captureFocus: () => 'student-picker',
    render: () => { events.push('render'); studentSelection = 'student-1'; },
    restoreDrafts: (drafts) => { studentSelection = drafts.studentSelection; events.push('drafts'); },
    restoreFocus: (focus) => { restoredFocus = focus; events.push('focus'); }
  });
  assert.equal(studentSelection, 'student-2');
  assert.equal(restoredFocus, 'student-picker');
  assert.deepEqual(events, ['render', 'drafts', 'focus']);
});

test('late homework-save response updates only its lesson-list row, not the newly selected lesson', () => {
  const state = {
    screen: 'lesson',
    lesson: { id: 'lesson-new', homeworkText: 'new lesson text' },
    windowData: { lesson: { id: 'lesson-new', homeworkText: 'new lesson text' } },
    lessons: [
      { id: 'lesson-old', homeworkText: 'old value' },
      { id: 'lesson-new', homeworkText: 'new lesson text' }
    ]
  };
  assert.equal(applySavedLessonHomework(state, 'lesson-old', { homeworkText: 'late response' }), false);
  assert.equal(state.lesson.homeworkText, 'new lesson text');
  assert.equal(state.windowData.lesson.homeworkText, 'new lesson text');
  assert.equal(state.lessons[0].homeworkText, 'late response');
});

test('homework save applies its result only to the matching lesson', () => {
  const state = {
    screen: 'lesson',
    lesson: { id: 'lesson-1', homeworkText: '' },
    windowData: { lesson: { id: 'lesson-1', homeworkText: '' } },
    lessons: [{ id: 'lesson-1', homeworkText: '' }, { id: 'lesson-2', homeworkText: '' }]
  };
  assert.equal(applySavedLessonHomework(state, 'lesson-1', { homeworkText: '§ 8' }), true);
  assert.equal(state.lesson.homeworkText, '§ 8');
  assert.equal(state.windowData.lesson.homeworkText, '§ 8');
  assert.equal(state.lessons[0].homeworkText, '§ 8');
  assert.equal(state.lessons[1].homeworkText, '');
});

test('lesson window wires homework template, preserving rerender and guarded save helpers', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = source.indexOf('function lessonWindow() {');
  const end = source.indexOf('\nfunction render()', start);
  const windowSource = source.slice(start, end);
  assert.match(windowSource, /!dialogMode \? '<form class="lesson-homework"/);
  assert.match(windowSource, /name="homeworkText" maxlength="500"/);
  assert.match(windowSource, /data-lesson-homework-error role="alert"/);
  assert.match(source, /applyLessonHomeworkTemplate\(homeworkInput\)/);
  assert.match(source, /renderPreservingLessonDrafts\(/);
  assert.match(source, /lessonWrites\.track\(repo\.saveLessonHomework\(lessonId, homeworkText\)\)/);
  assert.match(source, /applySavedLessonHomework\(s, lessonId, saved\)/);
});

test('save failure remains available to the re-rendered form for the same lesson', () => {
  const state = {
    screen: 'lesson',
    lesson: { id: 'lesson-1' },
    lessonHomeworkErrors: {}
  };
  assert.equal(setLessonHomeworkError(state, 'lesson-1', 'Network unavailable'), true);
  // lessonWindow renders this lesson-scoped state into the current form after render().
  assert.equal(state.lessonHomeworkErrors['lesson-1'], 'Network unavailable');
  state.lesson = { id: 'lesson-2' };
  assert.equal(setLessonHomeworkError(state, 'lesson-1', 'Still failed'), false);
  assert.equal(state.lessonHomeworkErrors['lesson-1'], 'Still failed');
  assert.equal(state.lessonHomeworkErrors['lesson-2'], undefined);
});

test('successful save updates the matching lesson in the list even off the lesson screen', () => {
  const state = {
    screen: 'lessons',
    lesson: { id: 'another-lesson', homeworkText: 'other' },
    windowData: { lesson: { id: 'another-lesson', homeworkText: 'other' } },
    lessons: [
      { id: 'saved-lesson', homeworkText: 'old' },
      { id: 'another-lesson', homeworkText: 'other' }
    ]
  };
  assert.equal(applySavedLessonHomework(state, 'saved-lesson', { homeworkText: 'new homework' }), false);
  assert.equal(state.lessons[0].homeworkText, 'new homework');
  assert.equal(state.lesson.homeworkText, 'other');
  assert.equal(state.windowData.lesson.homeworkText, 'other');
});

test('lesson window homework uses window data as the authoritative value', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(source, /esc\(d\.lesson\?\.homeworkText \?\? s\.lesson\.homeworkText \?\? ''\)/);
  assert.match(source, /setLessonHomeworkError\(s, lessonId/);
});

test('real lesson draft capture and restore preserves multiple student form fields', () => {
  const makeField = (name, value, type = 'text') => ({ name, value, type, checked: false });
  const originalForm = {
    dataset: { formKey: 'student:student-1' },
    elements: [
      makeField('note', 'draft note'),
      makeField('homework', 'partial'),
      { ...makeField('boardRefused', '', 'checkbox'), checked: true }
    ],
    querySelector: () => null
  };
  const root = {
    forms: [originalForm],
    querySelectorAll: (selector) => selector === 'form[data-form-key]' ? root.forms : []
  };
  const drafts = captureLessonDrafts(root);
  const rerenderedForm = {
    dataset: { formKey: 'student:student-1' },
    elements: [
      makeField('note', 'server note'),
      makeField('homework', ''),
      makeField('boardRefused', '', 'checkbox')
    ],
    querySelector: () => null
  };
  root.forms = [rerenderedForm];
  restoreLessonDrafts(root, drafts);
  assert.equal(rerenderedForm.elements[0].value, 'draft note');
  assert.equal(rerenderedForm.elements[1].value, 'partial');
  assert.equal(rerenderedForm.elements[2].checked, true);
});
