import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MockJournalRepository } from '../src/data.js';
import { buildJournalGrid, filterVisibleLessons } from '../src/data/journal-grid-model.js';
import { buildJournalCsv } from '../src/data/journal-export.js';

test('mock continuous numbers follow date and slot across the whole journal; extra and substitution do not count', async () => {
  const repository = new MockJournalRepository();
  const journalId = 'geometry-8a';
  const extra = await repository.createLesson(journalId, { date: '2026-09-01', number: 1, topic: 'Додаткова тема', kind: 'extra' });
  const regular = await repository.createLesson(journalId, { date: '2026-09-01', number: 2, topic: '', kind: 'regular' });
  const substitution = await repository.createLesson(journalId, { date: '2026-09-01', number: 3, topic: 'Заміна', kind: 'substitution', otherTeacherName: 'Олена Будчик' });
  let lessons = await repository.getLessons(journalId);
  assert.equal(lessons.find((lesson) => lesson.id === regular.id).continuousNumber, 1);
  assert.equal(lessons.find((lesson) => lesson.id === regular.id).effectiveTopic, 'Паралельні прямі');
  assert.equal(lessons.find((lesson) => lesson.id === extra.id).continuousNumber, null);
  assert.equal(lessons.find((lesson) => lesson.id === substitution.id).continuousNumber, null);
  assert.equal(lessons.find((lesson) => lesson.id === substitution.id).otherTeacherName, 'Олена Будчик');
  await repository.updateLesson(regular.id, { date: '2026-11-20', number: 2, topic: 'Перенесений урок', kind: 'regular' });
  lessons = await repository.getLessons(journalId);
  assert.equal(lessons.find((lesson) => lesson.id === regular.id).continuousNumber, 3);
  await repository.updateLesson(extra.id, { date: '2026-09-01', number: 1, topic: 'Додаткова тема', kind: 'regular' });
  lessons = await repository.getLessons(journalId);
  assert.equal(lessons.find((lesson) => lesson.id === extra.id).continuousNumber, 1);
  await repository.updateLesson(extra.id, { date: '2026-09-01', number: 1, topic: 'Додаткова тема', kind: 'extra' });
  lessons = await repository.getLessons(journalId);
  assert.equal(lessons.find((lesson) => lesson.id === extra.id).continuousNumber, null);
  await repository.deleteLesson(extra.id);
  await repository.deleteLesson(regular.id);
  await repository.deleteLesson(substitution.id);
});

test('mock lesson list hides cancelled and replaced lessons', async () => {
  const repository = new MockJournalRepository();
  const journalId = 'geometry-8a';
  const cancelled = await repository.createLesson(journalId, { date: '2026-12-21', number: 1, topic: 'Скасований урок' });
  const replaced = await repository.createLesson(journalId, { date: '2026-12-22', number: 1, topic: 'Замінений урок' });
  await repository.setLessonStatus(cancelled.id, 'cancelled');
  await repository.setLessonStatus(replaced.id, 'replaced');
  const ids = (await repository.getLessons(journalId)).map((lesson) => lesson.id);
  assert.equal(ids.includes(cancelled.id), false);
  assert.equal(ids.includes(replaced.id), false);
});

test('grid keeps unnumbered kind metadata and excludes cancelled/replaced lessons', () => {
  const grid = buildJournalGrid([], [
    { id: 'n1', date: '2026-12-01', number: 1, continuousNumber: 21, kind: 'regular', status: 'held' },
    { id: 'extra', date: '2026-12-02', number: 2, continuousNumber: null, kind: 'extra', status: 'planned' },
    { id: 'sub', date: '2026-12-03', number: 3, continuousNumber: null, kind: 'substitution', otherTeacherName: 'Олена Будчик', status: 'held' },
    { id: 'cancelled', date: '2026-12-04', number: 4, continuousNumber: null, kind: 'regular', status: 'cancelled' },
    { id: 'replaced', date: '2026-12-05', number: 5, continuousNumber: null, kind: 'regular', status: 'replaced' }
  ]);
  assert.deepEqual(grid.lessons.map((lesson) => lesson.id), ['n1', 'extra', 'sub']);
  assert.equal(grid.lessons[0].continuousNumber, 21);
  assert.equal(grid.lessons[1].kind, 'extra');
  assert.equal(grid.lessons[1].continuousNumber, null);
  assert.equal(grid.lessons[2].otherTeacherName, 'Олена Будчик');
  assert.deepEqual(filterVisibleLessons(grid, { today: '2026-12-05', showFuture: true }).lessons.map((lesson) => lesson.id), ['n1', 'extra', 'sub']);
});

test('CSV headers use continuous numbers or extra/substitution labels and student grid order', () => {
  const csv = buildJournalCsv({
    lessons: [
      { id: 'l1', date: '2026-12-01', number: 3, continuousNumber: 22, kind: 'regular' },
      { id: 'l2', date: '2026-12-02', number: 1, continuousNumber: null, kind: 'extra' },
      { id: 'l3', date: '2026-12-03', number: 2, continuousNumber: null, kind: 'substitution' }
    ],
    students: [{ id: 's2', number: 2, fullName: 'Учень Б' }, { id: 's1', number: 1, fullName: 'Учень А' }],
    cells: {}
  });
  assert.ok(csv.startsWith('\uFEFFУчень;2026-12-01 · №22;2026-12-02 · дод.;2026-12-03 · зам.'));
  assert.ok(csv.indexOf('Учень А') < csv.indexOf('Учень Б'));
  const filtered = buildJournalCsv({ lessons: [
    { id: 'keep', date: '2026-12-01', number: 1, continuousNumber: 1, kind: 'regular', status: 'held' },
    { id: 'cancelled', date: '2026-12-02', number: 2, kind: 'regular', status: 'cancelled' },
    { id: 'replaced', date: '2026-12-03', number: 3, kind: 'regular', status: 'replaced' }
  ], students: [], cells: {} });
  assert.match(filtered, /2026-12-01 · №1/);
  assert.doesNotMatch(filtered, /2026-12-02|2026-12-03/);
});

test('mock regular planned topic uses the plan only as an empty-field default and keeps typed text on hold', async () => {
  const repository = new MockJournalRepository();
  const journalId = 'geometry-8a';
  const planned = await repository.createLesson(journalId, {
    date: '2026-12-26', number: 1, topic: '', kind: 'regular'
  });
  let lesson = (await repository.getLessons(journalId)).find((item) => item.id === planned.id);
  assert.equal(lesson.topic, '');
  assert.equal(lesson.effectiveTopic, 'Подібність трикутників');
  await repository.markLessonHeld(planned.id);
  let windowData = await repository.getLessonWindow(planned.id, journalId);
  assert.equal(windowData.lesson.topic, 'Подібність трикутників');
  await repository.updateLesson(planned.id, {
    date: '2026-12-26', number: 1, topic: 'Подібність трикутників', kind: 'extra'
  });
  windowData = await repository.getLessonWindow(planned.id, journalId);
  assert.equal(windowData.lesson.topic, 'Подібність трикутників');
  assert.equal(windowData.lesson.continuousNumber, null);
  await repository.updateLesson(planned.id, {
    date: '2026-12-26', number: 1, topic: 'Подібність трикутників', kind: 'regular'
  });
  windowData = await repository.getLessonWindow(planned.id, journalId);
  assert.equal(windowData.lesson.topic, 'Подібність трикутників');
  assert.ok(windowData.lesson.continuousNumber > 0);
  assert.deepEqual(await repository.restoreLesson(planned.id), { id: planned.id, status: 'planned' });
  await repository.deleteLesson(planned.id);

  const typed = await repository.createLesson(journalId, {
    date: '2026-12-27', number: 1, topic: 'Моя тема', kind: 'regular'
  });
  await repository.markLessonHeld(typed.id);
  windowData = await repository.getLessonWindow(typed.id, journalId);
  assert.equal(windowData.lesson.topic, 'Моя тема');
  await assert.rejects(repository.deleteLesson(typed.id), (error) => error.code === 'lesson_delete_forbidden');
  assert.equal((await repository.getLessonWindow(typed.id, journalId)).lesson.status, 'held');
});

test('lesson screens expose the task-card labels, accessible unnumbered cues and switch confirmation', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(source, /За розкладом/);
  assert.match(source, /Звичайний \(плановий\)/);
  assert.match(source, /Додатковий \(позаплановий\)/);
  assert.match(source, /Заміна за іншого вчителя/);
  assert.match(source, /Номери наступних уроків зміняться/);
  assert.match(source, /Тема з плану \(за замовчуванням\)/);
  assert.match(source, /getBellSlots/);
  assert.match(source, /lesson\.continuousNumber == null/);
  assert.match(source, /lesson-kind-badge/);
  assert.match(source, /windowTitle = lessonKind/);
  assert.match(source, /slotText/);
  const repositorySource = await readFile(new URL('../src/data/supabase-repository.js', import.meta.url), 'utf8');
  assert.match(repositorySource, /v_lesson_numbers/);
  assert.match(repositorySource, /get_journal_sequence/);
  assert.match(source, /data-edit-kind/);
  assert.match(source, /<option value="substitution" disabled/);
  assert.match(source, /otherTeacherName" maxlength="120" list="known-teachers"/);
  assert.match(source, /name="note" maxlength="300"/);
  assert.match(source, /teacher\.required = substitution/);
  assert.match(source, /topic\.required = !regular/);
  assert.match(source, /topic\.required = lesson\.kind !== 'regular'/);
  assert.match(source, /Урок додано, але не вдалося оновити екран журналу/);
  assert.match(source, /Цей вид уроку змінити не можна\./);
  assert.match(source, /Для додаткового уроку введіть тему\./);
  assert.match(source, /lesson-kind-badge/);
  assert.match(source, /windowTitle/);
  assert.match(source, /effectiveTopic/);
});

test('mock create/update preserve the full lesson contract and reject substitution kind switches', async () => {
  const repository = new MockJournalRepository();
  const journalId = 'geometry-8a';
  const substitution = await repository.createLesson(journalId, {
    date: '2026-12-28', number: 1, topic: 'Підміна', kind: 'substitution',
    otherTeacherName: 'Олена Будчик', note: 'Погоджено'
  });
  assert.equal(substitution.kind, 'substitution');
  assert.equal(substitution.otherTeacherName, 'Олена Будчик');
  assert.equal(substitution.note, 'Погоджено');
  await assert.rejects(repository.updateLesson(substitution.id, {
    date: substitution.date, number: substitution.number, topic: substitution.topic, kind: 'regular'
  }), /kind_not_switchable/);
  await repository.updateLesson(substitution.id, {
    date: substitution.date, number: substitution.number, topic: substitution.topic,
    kind: 'substitution', otherTeacherName: 'Марія Коваль', note: 'Оновлено'
  });
  const updated = await repository.getLessonWindow(substitution.id, journalId);
  assert.equal(updated.lesson.otherTeacherName, 'Марія Коваль');
  assert.equal(updated.lesson.note, 'Оновлено');
  await repository.deleteLesson(substitution.id);

  await assert.rejects(repository.createLesson(journalId, {
    date: '2026-12-29', number: 1, topic: '', kind: 'extra'
  }), /extra_topic_required/);
  await assert.rejects(repository.createLesson(journalId, {
    date: '2026-12-30', number: 1, topic: 'Заміна', kind: 'substitution', otherTeacherName: ''
  }), /Укажіть ПІП учителя/);
  const regular = await repository.createLesson(journalId, {
    date: '2026-12-31', number: 1, topic: '', kind: 'regular'
  });
  await assert.rejects(repository.updateLesson(regular.id, {
    date: regular.date, number: regular.number, topic: '', kind: 'extra'
  }), /extra_topic_required/);
  await repository.deleteLesson(regular.id);
});
