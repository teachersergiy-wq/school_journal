import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { decodeStudentCsv, getSchoolYearOptions, normalizeStudentName, parseStudentImport, validateClass, validateSubjectName } from '../src/data/setup.js';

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

test('class setup renders the existing school year without a temporal dead zone', async () => {
  const options = getSchoolYearOptions([{ year: 2026, label: '2026–2027' }], 2026);
  assert.deepEqual(options, [{ year: 2026, label: '2026–2027', selected: true }]);
  const { readFile } = await import('node:fs/promises');
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const classScreen = main.slice(main.indexOf('function classSetup()'), main.indexOf('async function journalsSetup()'));
  assert.ok(classScreen.indexOf('const selected =') < classScreen.indexOf('getSchoolYearOptions('));
  assert.match(classScreen, /getSchoolYearOptions\(s\.setupYears, selected\?\.schoolYear\)/);
});

test('Supabase school years map a January semester to the prior school-year start', async () => {
  const client = {
    async get(path) {
      assert.equal(path, 'terms');
      return [
        { starts_on: '2026-09-01', ends_on: '2026-12-24' },
        { starts_on: '2027-01-11', ends_on: '2027-05-28' },
        { starts_on: '2027-09-01', ends_on: '2027-12-24' }
      ];
    }
  };
  const repository = new SupabaseJournalRepository({}, client);
  assert.deepEqual(await repository.getSchoolYears(), [
    { year: 2026, label: '2026–2027' },
    { year: 2027, label: '2027–2028' }
  ]);
});

test('student CSV decodes UTF-8 and falls back to Windows-1251', () => {
  assert.equal(decodeStudentCsv(new TextEncoder().encode('Іваненко Тест')), 'Іваненко Тест');
  assert.equal(decodeStudentCsv(new Uint8Array([0xd2, 0xe5, 0xf1, 0xf2])), 'Тест');
});

test('setup saves guard duplicate submits, preserve import text, and report journal setup outcomes', async () => {
  const { readFile } = await import('node:fs/promises');
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const classScreen = main.slice(main.indexOf('function classSetup()'), main.indexOf('function journalsSetup()'));
  const journalScreen = main.slice(main.indexOf('async function journalsSetup()'), main.indexOf('function journals()'));
  assert.match(classScreen, /if \(s\.setupBusy\) return/);
  assert.match(main, /id="student-import"[^>]*>\$\{esc\(s\.setupImportText\)\}/);
  assert.match(main, /s\.setupImportText = decodeStudentCsv/);
  assert.match(main, /if \(s\.setupBusy \|\| !names\.length\) return/);
  assert.match(journalScreen, /Предмет додано\./);
  assert.match(journalScreen, /catch \(error\).*Не вдалося завантажити журнали й предмети/);
});

test('class, student, subject, journal, and import save controls guard repeat submits', async () => {
  const { readFile } = await import('node:fs/promises');
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  for (const formId of ['class-form', 'student-add-form', 'subject-create-form', 'journal-create-form']) {
    const at = main.indexOf(`querySelector('#${formId}')`);
    assert.notEqual(at, -1, formId + ' handler missing');
    const handler = main.slice(at, at + 700);
    assert.match(handler, /if \(s\.setupBusy\) return/);
    assert.match(handler, /submit\.disabled = true/);
  }
  const importSave = main.slice(main.indexOf("if (b.dataset.action === 'student-import-save')"), main.indexOf("if (b.dataset.action === 'journals')"));
  assert.match(importSave, /if \(s\.setupBusy \|\| !names\.length\) return/);
  assert.match(importSave, /b\.disabled = true/);
});
