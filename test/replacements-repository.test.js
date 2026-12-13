import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';

test('mock substitution flow creates an unnumbered lesson and returns it in the made report', async () => {
  const repository = new MockJournalRepository();
  const created = await repository.addSubstitutionLesson({
    classId: 'class-8a', subjectId: 'geometry', date: '2027-07-14',
    number: 9, topic: 'Повторення геометрії', otherTeacherName: 'Учитель Тестовий', note: 'Демо'
  });
  const lessons = await repository.getLessons(created.journalId);
  const lesson = lessons.find((item) => item.id === created.id);
  assert.equal(lesson.kind, 'substitution');
  assert.equal(lesson.continuousNumber, null);
  const report = await repository.getReplacementReport('made', '2027-07-01', '2027-07-31');
  assert.equal(report.find((row) => row.lessonId === created.id).otherTeacherName, 'Учитель Тестовий');
  await assert.rejects(repository.addSubstitutionLesson({
    classId: 'class-8a', subjectId: 'geometry', date: '2027-07-14',
    number: 9, topic: 'Дубль', otherTeacherName: 'Інший Учитель'
  }), /У цьому журналі вже є урок/);
});

test('mock replaced flow hides lesson from list and exposes editable report row', async () => {
  const repository = new MockJournalRepository();
  const lesson = await repository.createLesson('geometry-8a', {
    date: '2027-07-16', number: 8, topic: 'Тема для заміни'
  });
  await repository.setLessonReplaced(lesson.id, 'Учитель Тестовий', 'Демо-примітка');
  assert.equal((await repository.getLessons('geometry-8a')).some((item) => item.id === lesson.id), false);
  const report = await repository.getReplacementReport('replaced', '2027-07-01', '2027-07-31');
  assert.equal(report.find((row) => row.lessonId === lesson.id).otherTeacherName, 'Учитель Тестовий');
  await repository.setLessonReplaced(lesson.id, 'Інший Учитель', 'Оновлено');
  const updated = await repository.getReplacementReport('replaced', '2027-07-01', '2027-07-31');
  assert.equal(updated.find((row) => row.lessonId === lesson.id).otherTeacherName, 'Інший Учитель');
});

test('Supabase repository maps replacement report RPC rows and date arguments', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) {
      calls.push({ name, params });
      return [{
        lesson_id: 'lesson-1', journal_id: 'journal-1', lesson_date: '2027-03-10',
        slot_number: 3, starts_at: '10:30:00', ends_at: '11:15:00',
        class_grade: 8, class_letter: 'А', subject_name: 'Алгебра',
        topic: 'Тема', other_teacher_name: 'Учитель Тестовий', status: 'replaced', note: ''
      }];
    }
  });
  const rows = await repository.getReplacementReport('replaced', '2027-03-01', '2027-03-31');
  assert.deepEqual(calls, [{
    name: 'get_lessons_replaced', params: { p_from: '2027-03-01', p_to: '2027-03-31' }
  }]);
  assert.deepEqual(rows[0], {
    lessonId: 'lesson-1', journalId: 'journal-1', date: '2027-03-10',
    slotNumber: 3, startsAt: '10:30:00', endsAt: '11:15:00',
    classGrade: 8, classLetter: 'А', subjectName: 'Алгебра',
    topic: 'Тема', otherTeacherName: 'Учитель Тестовий', status: 'replaced', note: ''
  });
});

test('Supabase replacement actions call the exact RPC signatures and map expected errors', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) {
      calls.push({ name, params });
      if (name === 'add_substitution_lesson') return 'lesson-new';
      return null;
    }
  });
  await repository.setLessonReplaced('lesson-1', 'Учитель Тестовий', 'Примітка');
  assert.equal(await repository.addSubstitutionLesson({
    classId: 'class-1', subjectId: 'subject-1', date: '2027-03-10',
    number: 3, topic: 'Тема', otherTeacherName: 'Учитель Тестовий', note: ''
  }).then((result) => result.id), 'lesson-new');
  assert.deepEqual(calls, [
    { name: 'set_lesson_replaced', params: {
      p_lesson_id: 'lesson-1', p_other_teacher_name: 'Учитель Тестовий', p_note: 'Примітка'
    } },
    { name: 'add_substitution_lesson', params: {
      p_class_id: 'class-1', p_subject_id: 'subject-1', p_date: '2027-03-10',
      p_slot: 3, p_topic: 'Тема', p_other_teacher_name: 'Учитель Тестовий', p_note: null
    } }
  ]);
  const forbidden = new SupabaseJournalRepository({}, {
    async rpc() { const error = new Error('lesson_not_replaceable'); throw error; }
  });
  await assert.rejects(forbidden.setLessonReplaced('lesson-1'), /Замінити можна лише звичайний/);
  const notAllowed = new SupabaseJournalRepository({}, {
    async rpc() { throw new Error('journal_not_allowed: policy'); }
  });
  await assert.rejects(notAllowed.addSubstitutionLesson({
    classId: 'class-1', subjectId: 'subject-1', date: '2027-03-10',
    number: 3, topic: 'Тема', otherTeacherName: 'Учитель Тестовий'
  }), /Немає дозволу створити журнал/);
});

test('Supabase replacement periods use actual term boundaries', async () => {
  const repository = new SupabaseJournalRepository({}, {
    async get(path) {
      assert.equal(path, 'terms');
      return [
        { starts_on: '2026-09-01', ends_on: '2027-01-15' },
        { starts_on: '2027-01-16', ends_on: '2027-05-31' }
      ];
    }
  });
  assert.deepEqual(await repository.getReplacementPeriods('2027-03-10'), {
    semester: { from: '2027-01-16', to: '2027-05-31' },
    schoolYear: { from: '2026-09-01', to: '2027-05-31' }
  });
});
