import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import {
  lessonsForTerm, initialLessonListTarget, nextLessonId, canMarkLessonHeld,
  normalizeLessonHomework, lessonStatusEditAction
} from '../src/data/lesson-list.js';

test('lesson list filters to the selected semester and sorts oldest to newest', () => {
  const lessons = [
    { id: 'late', date: '2027-01-20', number: 2, status: 'planned' },
    { id: 'outside', date: '2027-02-01', number: 1, status: 'planned' },
    { id: 'early', date: '2027-01-10', number: 3, status: 'held' },
    { id: 'same-day', date: '2027-01-10', number: 1, status: 'planned' },
    { id: 'cancelled', date: '2027-01-12', number: 1, status: 'cancelled' }
  ];
  assert.deepEqual(lessonsForTerm(lessons, { startsOn: '2027-01-01', endsOn: '2027-01-31' }).map(x => x.id),
    ['same-day', 'early', 'late']);
});

test('initial lesson list target is the oldest planned lesson, or the last lesson if none are planned', () => {
  assert.equal(initialLessonListTarget([
    { id: 'held-old', date: '2027-01-01', status: 'held' },
    { id: 'planned-new', date: '2027-01-02', status: 'planned' },
    { id: 'planned-old', date: '2027-01-01', status: 'planned' }
  ]), 'planned-old');
  assert.equal(initialLessonListTarget([
    { id: 'held-old', date: '2027-01-01', status: 'held' },
    { id: 'held-new', date: '2027-01-02', status: 'held' }
  ]), 'held-new');
  assert.equal(initialLessonListTarget([]), null);
});

test('next lesson is the first lesson whose bell-slot end time has not passed', () => {
  const lessons = [
    { id: 'ended', date: '2027-01-01', number: 1, status: 'held' },
    { id: 'next', date: '2027-01-01', number: 2, status: 'planned' },
    { id: 'later', date: '2027-01-02', number: 1, status: 'planned' }
  ];
  const slots = new Map([['2027-01-01', [
    { number: 1, startsAt: '08:30:00', endsAt: '09:15:00' },
    { number: 2, startsAt: '09:25:00', endsAt: '10:10:00' }
  ]]]);
  assert.equal(nextLessonId(lessons, slots, new Date('2027-01-01T09:30:00')), 'next');
});

test('homework text trims, accepts empty values and rejects more than 500 characters', () => {
  assert.equal(normalizeLessonHomework('  Повторити § 12  '), 'Повторити § 12');
  assert.equal(normalizeLessonHomework('   '), null);
  assert.throws(() => normalizeLessonHomework('x'.repeat(501)), /до 500 символів/);
});

test('planned-to-held is disabled for future dates; held-to-planned requires no marks', () => {
  assert.equal(canMarkLessonHeld('2027-01-02', '2027-01-01'), false);
  assert.equal(canMarkLessonHeld('2027-01-01', '2027-01-01'), true);
  assert.deepEqual(lessonStatusEditAction({ status: 'planned', date: '2027-01-02' }, false, '2027-01-01'),
    { action: 'mark-held', label: 'Позначити проведеним', disabled: true, hint: 'Майбутній урок не можна позначити проведеним.' });
  assert.equal(lessonStatusEditAction({ status: 'held', date: '2026-12-01' }, true, '2027-01-01').disabled, true);
  assert.equal(lessonStatusEditAction({ status: 'held', date: '2026-12-01' }, false, '2027-01-01').disabled, false);
});

test('mock repository saves teacher homework and rejects future lesson holding', async () => {
  const repo = createRepository({ dataSource: 'mock' });
  const saved = await repo.saveLessonHomework('alg-01', '  Вивчити правила  ');
  assert.deepEqual(saved, { id: 'alg-01', homeworkText: 'Вивчити правила' });
  assert.equal((await repo.getLessons('algebra-8a')).find(x => x.id === 'alg-01').homeworkText, 'Вивчити правила');
  await assert.rejects(repo.saveLessonHomework('alg-01', 'x'.repeat(501)), /до 500 символів/);
  const future = await repo.createLesson('algebra-8a', {
    date: '2099-01-02', number: 1, topic: 'Майбутній урок'
  });
  await assert.rejects(repo.markLessonHeld(future.id), /lesson_hold_future/);
});

test('mock repository refuses to restore a held lesson with student marks', async () => {
  const repo = createRepository({ dataSource: 'mock' });
  await repo.markLessonHeld('alg-13');
  await assert.rejects(repo.restoreLesson('alg-13'), /lesson_restore_forbidden/);
});

test('lesson list layout confines scrolling to the list and permits two-line mobile topics', async () => {
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.lesson-list-page\s*\{[^}]*overflow:hidden/);
  assert.match(css, /\.lesson-list-scroll\s*\{[^}]*position:relative[^}]*overflow-y:auto/);
  assert.match(css, /\.lesson-list-page\s*\{[^}]*height:calc\(100dvh - 294px\)/);
  assert.match(css, /@media\(min-width:1024px\)\{\.lesson-list-page\{height:calc\(100dvh - 194px\)\}\}/);
  assert.match(css, /@media\(max-width:640px\)[\s\S]*?\.lesson-row-topic\s*\{[^}]*-webkit-line-clamp:2/);
  assert.match(css, /@media\(max-width:640px\)\{\.lesson-list-page\{height:calc\(100dvh - 294px\)/);
});

test('lesson list exposes the homework field, row menu and next-lesson highlight', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function lessonDates() {');
  const end = source.indexOf('\n\nasync function openPlannedLessons', start);
  const list = source.slice(start, end);
  assert.match(list, /data-homework-form/);
  assert.match(list, /homeworkText/);
  assert.match(list, /data-lesson-menu=/);
  assert.match(list, /is-next-lesson/);
  assert.match(source, /if \(s\.screen === 'lessons'\) \{\s*await loadLessonListData\(termId\)/);
});

test('Supabase repository writes homework_text and maps it in lesson rows', async () => {
  const calls = [];
  const client = {
    patch: async (...args) => {
      calls.push(args);
      return [{ id: 'lesson-sb', homework_text: 'Read page 12' }];
    }
  };
  const repo = new SupabaseJournalRepository({}, client);
  const saved = await repo.saveLessonHomework('lesson-sb', '  Read page 12  ');
  assert.deepEqual(saved, { id: 'lesson-sb', homeworkText: 'Read page 12' });
  assert.deepEqual(calls, [['lessons', { id: 'eq.lesson-sb' }, { homework_text: 'Read page 12' }]]);
});

test('homework save errors keep the typed draft and expose an alert', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function saveLessonHomework(lessonId, input) {');
  const end = source.indexOf('\n}\nasync function lessonDates', start);
  const saver = source.slice(start, end);
  assert.ok(saver.indexOf('s.homeworkDrafts[lessonId] = value;') < saver.indexOf('try {'));
  assert.match(saver, /catch \(error\) \{\s*s\.homeworkErrors\[lessonId\] = error\.message/);
  assert.match(source, /class="form-error" data-homework-error role="alert"/);
  assert.ok(source.includes('value="${esc(homework)}"'));
});

test('homework save re-render captures and restores list scroll position for the same semester', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function lessonDates() {');
  const end = source.indexOf('async function openPlannedLessons', start);
  const list = source.slice(start, end);
  assert.match(list, /const previousList = app\.querySelector\('\[data-lesson-list\]'\)/);
  assert.match(list, /previousList\.scrollTop/);
  assert.match(list, /s\.lessonListRenderedTermId === s\.journalContext\.termId/);
  assert.match(list, /list\.scrollTop = Math\.max\(0, Number\(s\.lessonListScrollTop\) \|\| 0\)/);
  assert.match(list, /s\.lessonListRenderedTermId = s\.journalContext\.termId/);
});

test('adding a substitution reloads the selected semester through the sorted lesson-list loader', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = source.indexOf('await repo.addSubstitutionLesson(values);');
  const end = source.indexOf("s.focusDate = values.date;", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /await loadLessonListData\(s\.journalContext\.termId\)/);
  assert.doesNotMatch(handler, /s\.lessons = await repo\.getLessons/);
});
