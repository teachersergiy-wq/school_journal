import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { normalizeStudentName, parseStudentImport, validateClass, validateSubjectName } from '../src/data/setup.js';

test('student import preview reports duplicates, empty rows, and malformed CSV without saving', () => {
  const rows = parseStudentImport('full_name\nОлена Прикладова\nОлена Прикладова\n\nІван Зразковий', ['Іван Зразковий']);
  assert.deepEqual(rows.map((row) => row.status), ['header', 'valid', 'duplicate-file', 'empty', 'duplicate-class']);
  assert.equal(parseStudentImport('"Прізвище, Ім’я"')[0].name, 'Прізвище, Ім’я');
  assert.equal(parseStudentImport('ім’я,клас')[0].status, 'error');
});

test('class and subject validators normalize values and reject invalid input', () => {
  assert.deepEqual(validateClass({ grade: '8', letter: ' А ', schoolYear: '2026' }), { grade: 8, letter: 'А', schoolYear: 2026 });
  assert.equal(normalizeStudentName('  Олена   Прикладова '), 'Олена Прикладова');
  assert.equal(validateSubjectName('  Геометрія  '), 'Геометрія');
  assert.throws(() => validateClass({ grade: 12, letter: 'А', schoolYear: 2026 }), /від 1 до 11/);
});

test('mock setup repository creates classes, imports students as one call, and deactivates without deleting', async () => {
  const repository = new MockJournalRepository();
  const klass = await repository.createClass({ grade: 7, letter: 'Б', schoolYear: 2026 });
  const saved = await repository.createStudents(klass.id, ['Учень Тестовий', 'Учениця Тестова']);
  assert.equal(saved.length, 2);
  assert.equal((await repository.getStudents(klass.id)).length, 2);
  await repository.updateStudent(saved[0].id, 'Учень Оновлений');
  await repository.deactivateStudent(saved[1].id);
  const after = await repository.getStudents(klass.id);
  assert.equal(after.length, 2);
  assert.equal(after.find((row) => row.id === saved[1].id).isActive, false);
  const subject = await repository.createSubject('Біологія');
  const journal = await repository.createJournal(klass.id, subject.id);
  assert.equal(journal.classId, klass.id);
  await assert.rejects(repository.createJournal(klass.id, subject.id), /вже існує/);
});

test('Supabase setup repository sends one student batch and uses the current user for journals', async () => {
  const calls = [];
  const client = {
    async restoreSession() { return { id: 'owner-test' }; },
    async get(path, query) { calls.push({ method: 'get', path, query }); return []; },
    async insert(path, body) { calls.push({ method: 'insert', path, body }); return Array.isArray(body) ? body.map((row, index) => ({ id: 'student-' + index, ...row })) : [{ id: 'journal-1', ...body }]; }
  };
  const repository = new SupabaseJournalRepository({}, client);
  await repository.createStudents('class-test', ['Учень Тестовий', 'Учениця Тестова']);
  assert.equal(calls.filter((call) => call.method === 'insert' && call.path === 'students').length, 1);
  assert.equal(calls.find((call) => call.path === 'students' && call.method === 'insert').body.length, 2);
  await repository.createJournal('class-test', 'subject-test');
  assert.equal(calls.find((call) => call.path === 'journals' && call.method === 'insert').body.teacher_id, 'owner-test');
});
