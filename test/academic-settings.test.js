import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { expandCalendarRange, validateBellSlots, validateTerm } from '../src/data/academic-settings.js';

test('term and bell validators reject invalid dates, overlap, and malformed slots', () => {
  const first = { id: 'term-one', schoolYear: 2026, number: 1, name: 'Тестовий семестр', startsOn: '2026-09-01', endsOn: '2026-12-24' };
  assert.throws(() => validateTerm({ ...first, id: null, number: 2, startsOn: '2026-12-01' }, [first]), /перетинаються/);
  assert.throws(() => validateTerm({ ...first, endsOn: '2026-08-31' }, []), /дати семестру/);
  assert.throws(() => validateBellSlots([{ number: 1, startsAt: '09:30', endsAt: '10:00' }, { number: 2, startsAt: '09:50', endsAt: '10:30' }]), /перетинатися/);
  assert.throws(() => validateBellSlots([]), /від 1 до 10/);
});

test('calendar range expands to inclusive dates and limits invalid ranges', () => {
  const rows = expandCalendarRange({ from: '2027-01-11', to: '2027-01-13', kind: 'break', name: 'Тестові канікули' });
  assert.deepEqual(rows.map((row) => row.day), ['2027-01-11', '2027-01-12', '2027-01-13']);
  assert.throws(() => expandCalendarRange({ from: '2027-01-13', to: '2027-01-11', kind: 'break', name: 'Тестові канікули' }), /Перевірте/);
});

test('mock settings support term, calendar, shared bells, exception CRUD, and generation preview', async () => {
  const repository = new MockJournalRepository();
  const terms = await repository.getTerms();
  assert.equal(terms.length, 2);
  assert.equal(terms[1].startsOn, '2027-01-11');
  const added = await repository.saveCalendarDaysRange({ from: '2027-01-11', to: '2027-01-12', kind: 'break', name: 'Тестові канікули' });
  assert.equal(added.length, 2);
  await repository.deleteCalendarDay('2027-01-11');
  assert.equal((await repository.getCalendarDays()).length, 1);
  const slots = [{ number: 1, startsAt: '08:30', endsAt: '09:15' }, { number: 2, startsAt: '09:25', endsAt: '10:10' }];
  await repository.saveBellScheduleForYear(2026, slots);
  assert.deepEqual((await repository.getBellScheduleForYear(2026)).slots, slots);
  await repository.saveBellException({ day: '2027-01-12', name: 'Короткий день', slots });
  assert.equal((await repository.getBellExceptions())[0].slots.length, 2);
  await repository.deleteBellException('2027-01-12');
  assert.equal((await repository.getBellExceptions()).length, 0);
  const preview = await repository.generateLessonsPreview(terms[0].id);
  assert.equal(preview[0].classGrade, 8);
});

test('Supabase repository batches date ranges and copies one bell payload to both semesters', async () => {
  const calls = [];
  const terms = [
    { id: 'term-a', school_year: 2026, number: 1, name: 'І семестр', starts_on: '2026-09-01', ends_on: '2026-12-24' },
    { id: 'term-b', school_year: 2026, number: 2, name: 'ІІ семестр', starts_on: '2027-01-11', ends_on: '2027-05-28' }
  ];
  const client = {
    async get(path) { calls.push({ method: 'get', path }); return path === 'terms' ? terms : []; },
    async insert(path, body) { calls.push({ method: 'insert', path, body }); return [{ id: 'term-c', ...body }]; },
    async patch(path, query, body) { calls.push({ method: 'patch', path, query, body }); return [{ id: 'term-a', ...body }]; },
    async upsert(path, body, query) { calls.push({ method: 'upsert', path, body, query }); return body; },
    async delete(path, query) { calls.push({ method: 'delete', path, query }); return []; },
    async rpc(name, params) { calls.push({ method: 'rpc', name, params }); return [{ journal_id: 'demo-journal', class_grade: 8, class_letter: 'А', subject_name: 'Тестовий предмет', to_create: 4 }]; }
  };
  const repository = new SupabaseJournalRepository({}, client);
  await repository.saveCalendarDaysRange({ from: '2027-01-11', to: '2027-01-12', kind: 'break', name: 'Тестові канікули' });
  const calendarWrite = calls.find((call) => call.method === 'upsert' && call.path === 'calendar_days');
  assert.equal(calendarWrite.body.length, 2);
  const slots = [{ number: 1, startsAt: '08:30', endsAt: '09:15' }];
  await repository.saveBellScheduleForYear(2026, slots);
  const bellWrite = calls.find((call) => call.method === 'upsert' && call.path === 'bell_slots');
  assert.equal(bellWrite.body.length, 2);
  assert.deepEqual([...new Set(bellWrite.body.map((row) => row.term_id))], ['term-a', 'term-b']);
  await repository.saveTerm({ schoolYear: 2027, number: 1, name: 'Новий тестовий семестр', startsOn: '2027-09-01', endsOn: '2027-12-24' });
  assert.ok(calls.some((call) => call.method === 'insert' && call.path === 'terms'));
  await repository.saveBellException({ day: '2027-01-12', name: 'Тестовий короткий день', slots });
  assert.equal(calls.filter((call) => call.method === 'upsert' && call.path.startsWith('bell_day_')).length, 2);
  await repository.deleteBellException('2027-01-12');
  assert.ok(calls.some((call) => call.method === 'delete' && call.path === 'bell_day_exceptions'));
  const preview = await repository.generateLessonsPreview('term-b');
  assert.equal(preview[0].toCreate, 4);
  assert.deepEqual(calls.find((call) => call.method === 'rpc').params, { p_term_id: 'term-b' });
});

test('academic settings UI keeps the chosen preview term before redraw and reuses it for the request', async () => {
  const { readFile } = await import('node:fs/promises');
  const ui = await readFile(new URL('../src/academic-settings-ui.js', import.meta.url), 'utf8');
  const previewHandler = ui.slice(ui.indexOf("if (action === 'preview')"), ui.indexOf("app.querySelector('[data-settings-year]')"));
  assert.ok(previewHandler.indexOf('const selectedTermId =') < previewHandler.indexOf('draw();'));
  assert.match(previewHandler, /generateLessonsPreview\(selectedTermId\)/);
  assert.match(ui, /preview\.value = previewTermId/);
});

test('academic settings UI captures and restores all form drafts after a failed operation', async () => {
  const { readFile } = await import('node:fs/promises');
  const ui = await readFile(new URL('../src/academic-settings-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /app\.oninput = captureDrafts/);
  assert.match(ui, /app\.onchange = captureDrafts/);
  assert.match(ui, /restoreDrafts\(\)/);
  assert.match(ui, /drafts\.terms\[form\.dataset\.termKey\]/);
  assert.match(ui, /drafts\.calendar = Object\.fromEntries/);
  assert.match(ui, /drafts\.bell = slotsFrom/);
  assert.match(ui, /drafts\.exception = \{ day:/);
  assert.match(ui, /catch \(error\) \{ message = error\.message; messageRole = 'alert'; \}/);
});

test('academic settings UI guards repeated writes and asks before deleting', async () => {
  const { readFile } = await import('node:fs/promises');
  const ui = await readFile(new URL('../src/academic-settings-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /if \(busy\) return; captureDrafts\(\); busy = true/);
  assert.match(ui, /if \(busy\) return;\n      captureDrafts\(\);/);
  assert.match(ui, /confirmDelete\('Видалити цей неробочий день\?'\)/);
  assert.match(ui, /confirmDelete\('Видалити скорочений день ' \+ day/);
  assert.match(ui, /setBusyControls\(true\)/);
});

test('editing a shortened day locks its date and saves against the original date key', async () => {
  const { readFile } = await import('node:fs/promises');
  const ui = await readFile(new URL('../src/academic-settings-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /editingException \? 'readonly' : ''/);
  assert.match(ui, /day: editingException\?\.day \?\? form\.elements\.day\.value/);
  assert.match(ui, /if \(editingException\) exception\.elements\.day\.value = editingException\.day/);
});
