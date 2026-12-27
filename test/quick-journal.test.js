import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { createQuickJournalQueue, hasOtherJournalMarks, normalizeQuickValue, saveQuickJournalEntry } from '../src/data/quick-journal.js';

const request = (studentId, value, extra = {}) => ({
  journalId: 'algebra-8a', lessonId: 'alg-13', studentId, value, today: '2026-12-27', ...extra
});

function fakeSupabase() {
  const row = { lesson_date: '2026-11-09', lesson_status: 'held', student_id: 's', is_active: true,
    record_id: null, is_absent: false, assessments: [], behavior_codes: [], exit_reasons: [] };
  let id = 0;
  return {
    row,
    async get(table, query) {
      assert.equal(table, 'v_lesson_window');
      assert.equal(query.student_id, 'eq.s');
      return [structuredClone(row)];
    },
    async insert(table, values) {
      assert.equal(table, 'assessments');
      const item = { id: 'a' + (++id), value: values.value, kind: values.kind, in_journal: false };
      row.assessments.push(item); return [item];
    },
    async patch(table, query, values) {
      assert.equal(table, 'assessments');
      const item = row.assessments.find((a) => 'eq.' + a.id === query.id);
      Object.assign(item, values); return [item];
    },
    async delete(table, query) {
      assert.equal(table, 'assessments');
      row.assessments = row.assessments.filter((a) => 'eq.' + a.id !== query.id); return [{}];
    },
    async rpc(name, args) {
      if (name === 'set_journal_mark') {
        row.assessments.forEach((a) => { a.in_journal = a.id === args.p_assessment_id; });
        row.journal_assessment_id = args.p_assessment_id;
      } else if (name === 'clear_journal_mark') {
        row.assessments.forEach((a) => { a.in_journal = false; }); row.journal_assessment_id = null;
      } else if (name === 'save_lesson_record') {
        row.record_id = 'r'; row.is_absent = args.p_is_absent;
      } else throw Error('Unexpected call');
    }
  };
}

test('accepts grades 1–12 and both absence keys, rejects invalid input', () => {
  for (let n = 1; n <= 12; n++) assert.equal(normalizeQuickValue(n), String(n));
  assert.equal(normalizeQuickValue('Y'), 'н');
  assert.equal(normalizeQuickValue('Н'), 'н');
  assert.equal(normalizeQuickValue(''), '');
  for (const value of ['0', '13', '1.5', 'abc']) assert.throws(() => normalizeQuickValue(value));
});

test('other marks include explicit false values and unselected assessments', () => {
  for (const record of [{ hasNotebook: false }, { homework: 'not_done' }, { assessments: [{ value: 9 }] },
    { behavior: ['active'] }, { exits: [{ reason: 'phone' }] }, { boardRefused: true }, { lateMinutes: 0 }]) {
    assert.equal(hasOtherJournalMarks(record), true);
  }
  assert.equal(hasOtherJournalMarks({ isAbsent: false, boardRefused: false, assessments: [] }), false);
});

test('mock and Supabase quick entry preserve other assessments, clear selection, and handle absence', async () => {
  const mock = new MockJournalRepository();
  const client = fakeSupabase();
  const supabase = new SupabaseJournalRepository({}, client);
  for (const [repo, student] of [[mock, 'student-06'], [supabase, 's']]) {
    const save = (value) => saveQuickJournalEntry(repo, request(student, value));
    await save('8');
    let record = (await repo.getQuickJournalRecord('algebra-8a', 'alg-13', student)).record;
    assert.equal(record.assessments.find((a) => a.inJournal).value, 8);
    await save('12');
    record = (await repo.getQuickJournalRecord('algebra-8a', 'alg-13', student)).record;
    assert.equal(record.assessments.length, 1);
    assert.equal(record.assessments[0].value, 12);
    await save('');
    record = (await repo.getQuickJournalRecord('algebra-8a', 'alg-13', student)).record;
    assert.equal(record.assessments.length, 1);
    assert.equal(record.assessments.some((a) => a.inJournal), false);
    await assert.rejects(save('н'), /вже є оцінки/);
  }
  await saveQuickJournalEntry(mock, request('student-07', 'н'));
  assert.equal((await mock.getQuickJournalRecord('algebra-8a', 'alg-13', 'student-07')).record.isAbsent, true);
  await assert.rejects(saveQuickJournalEntry(mock, request('student-07', '9')), /Спочатку зніміть/);
  await saveQuickJournalEntry(mock, request('student-07', ''));
  assert.equal((await mock.getQuickJournalRecord('algebra-8a', 'alg-13', 'student-07')).record.isAbsent, false);
  await assert.rejects(saveQuickJournalEntry(mock, request('student-02', 'н')), /інші позначки/);
});

test('future and inactive lessons cannot be edited', async () => {
  const client = fakeSupabase(), repo = new SupabaseJournalRepository({}, client);
  client.row.lesson_date = '2027-01-01';
  await assert.rejects(saveQuickJournalEntry(repo, request('s', '9')), /Майбутній/);
  client.row.lesson_date = '2026-11-09'; client.row.lesson_status = 'cancelled';
  await assert.rejects(saveQuickJournalEntry(repo, request('s', '9')), /неактивний/);
  assert.equal(client.row.assessments.length, 0);
});

test('a planned lesson later today cannot be edited before its bell', async () => {
  const repo = {
    async getQuickJournalRecord() { return { date: '2026-12-27', number: 3, status: 'planned', record: null }; },
    async getBellSlots() { return [{ number: 3, startsAt: '10:30:00' }]; },
    async getBellExceptions() { return []; },
    async createAssessment() { throw Error('write should not run'); }
  };
  await assert.rejects(saveQuickJournalEntry(repo, request('s', '8', { time: '09:00' })), /ще не почався/);
});

test('quick grade leaves a selected control assessment intact', async () => {
  const client = fakeSupabase(), repo = new SupabaseJournalRepository({}, client);
  client.row.assessments.push({ id: 'control', value: 10, kind: 'control', in_journal: true });
  client.row.journal_assessment_id = 'control';
  await saveQuickJournalEntry(repo, request('s', '8'));
  assert.deepEqual(client.row.assessments[0], { id: 'control', value: 10, kind: 'control', in_journal: false });
  assert.equal(client.row.assessments[1].value, 8);
  assert.equal(client.row.assessments[1].in_journal, true);
});

test('absence and clearing behave the same through both repositories', async () => {
  const mock = new MockJournalRepository(), client = fakeSupabase(), supabase = new SupabaseJournalRepository({}, client);
  for (const [repo, student] of [[mock, 'student-08'], [supabase, 's']]) {
    await saveQuickJournalEntry(repo, request(student, 'y'));
    assert.equal((await repo.getQuickJournalRecord('algebra-8a', 'alg-13', student)).record.isAbsent, true);
    await saveQuickJournalEntry(repo, request(student, ''));
    assert.equal((await repo.getQuickJournalRecord('algebra-8a', 'alg-13', student)).record.isAbsent, false);
  }
});

test('a failed journal selection removes only the newly created assessment', async () => {
  const client = fakeSupabase(), repo = new SupabaseJournalRepository({}, client);
  client.row.assessments.push({ id: 'existing', value: 9, kind: 'control', in_journal: true });
  client.row.journal_assessment_id = 'existing';
  const rpc = client.rpc.bind(client);
  client.rpc = async (name, args) => { if (name === 'set_journal_mark') throw Error('offline'); return rpc(name, args); };
  await assert.rejects(saveQuickJournalEntry(repo, request('s', '8')), /Не вдалося обрати/);
  assert.deepEqual(client.row.assessments, [{ id: 'existing', value: 9, kind: 'control', in_journal: true }]);
});

test('queue preserves order across fast entries and continues after failure', async () => {
  const queue = createQuickJournalQueue(), seen = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const first = queue.enqueue(async () => { await gate; seen.push(1); throw Error('offline'); });
  const second = queue.enqueue(async () => { seen.push(2); });
  const third = queue.enqueue(async () => { seen.push(3); });
  assert.equal(queue.pending, 3);
  release();
  await assert.rejects(first, /offline/);
  await Promise.all([second, third, queue.whenIdle()]);
  assert.deepEqual(seen, [1, 2, 3]);
  assert.equal(queue.pending, 0);
});
