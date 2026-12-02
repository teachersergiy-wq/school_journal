import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJournalGrid, filterJournalGridByMonth, getJournalCell, isHighlightedLesson } from '../src/data/journal-grid-model.js';
import { MockJournalRepository } from '../src/data.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';
import { createSupabaseClient } from '../src/data/supabase-client.js';

const row = (overrides = {}) => ({
  lesson_id: 'lesson-1', journal_id: 'journal-1', lesson_date: '2026-09-02',
  lesson_number: 1, topic: 'Тема', student_id: 'student-1', full_name: 'Учень 01',
  is_active: true, is_absent: false, journal_value: null, assessments: [], ...overrides
});

test('builds ordered lessons and alphabetically numbered students from view rows', () => {
  const grid = buildJournalGrid([
    row({ student_id: 's2', full_name: 'Учень 02' }),
    row({ student_id: 's1', full_name: 'Учень 01', lesson_id: 'lesson-2', lesson_date: '2026-09-04', lesson_number: 2 }),
    row({ student_id: 's3', full_name: 'Учень 03' })
  ]);
  assert.deepEqual(grid.students.map(({ id, number }) => [id, number]), [['s1', 1], ['s2', 2], ['s3', 3]]);
  assert.deepEqual(grid.lessons.map(({ id }) => id), ['lesson-1', 'lesson-2']);
});

test('cell rule is absence marker, selected journal value, or empty', () => {
  assert.deepEqual(getJournalCell(row({ is_absent: true, journal_value: 10 })), { isAbsent: true, mark: 'н' });
  assert.deepEqual(getJournalCell(row({ journal_value: 8 })), { isAbsent: false, mark: 8 });
  assert.deepEqual(getJournalCell(row()), { isAbsent: false, mark: null });
});

test('independent and control assessments highlight a lesson column', () => {
  assert.equal(isHighlightedLesson([{ kind: 'current' }, { kind: 'independent' }]), true);
  assert.equal(isHighlightedLesson([{ kind: 'control' }]), true);
  assert.equal(isHighlightedLesson([{ kind: 'current' }]), false);
});

test('filters grid lessons by selected month', () => {
  const grid = buildJournalGrid([
    row(),
    row({ lesson_id: 'lesson-2', lesson_date: '2026-10-01', student_id: 'student-2', full_name: 'Учень 02' })
  ]);
  assert.deepEqual(filterJournalGridByMonth(grid, '2026-09').lessons.map((lesson) => lesson.id), ['lesson-1']);
});

test('getJournalGrid contract works with mock and Supabase repositories', async () => {
  const mockGrid = await new MockJournalRepository().getJournalGrid({
    journalId: 'algebra-8a', from: '2026-09-01', to: '2026-09-30'
  });
  assert.ok(mockGrid.lessons.length > 0);
  assert.ok(mockGrid.students.length >= 20);
  assert.equal(typeof mockGrid.cells, 'object');

  const storage = { value: JSON.stringify({ access_token: 'token', refresh_token: 'refresh', expires_at: 5000 }),
    getItem() { return this.value; }, setItem(key, value) { this.value = value; }, removeItem() { this.value = null; } };
  const fetchCalls = [];
  const client = createSupabaseClient({
    url: 'https://example.supabase.co', anonKey: 'public-key', storage, now: () => 1_000_000,
    setTimeoutImpl: () => 1, clearTimeoutImpl: () => {},
    fetchImpl: async (url) => {
      const endpoint = new URL(url); fetchCalls.push(endpoint);
      return new Response(JSON.stringify([row({ journal_value: 9, assessments: [{ kind: 'independent' }] })]), { status: 200 });
    }
  });
  const supabase = new SupabaseJournalRepository({ url: 'https://example.supabase.co', anonKey: 'public-key' }, client);
  const grid = await supabase.getJournalGrid({ journalId: 'journal-1', from: '2026-09-01', to: '2026-09-30' });
  assert.deepEqual(grid.lessons.map((lesson) => lesson.id), ['lesson-1']);
  assert.deepEqual(grid.students.map((student) => student.number), [1]);
  assert.deepEqual(grid.cells['lesson-1:student-1'], { isAbsent: false, mark: 9 });
  assert.equal(fetchCalls[0].searchParams.get('journal_id'), 'eq.journal-1');
  assert.equal(fetchCalls[0].searchParams.get('lesson_date'), 'gte.2026-09-01');
  assert.equal(fetchCalls[0].searchParams.get('and'), '(lesson_date.lte.2026-09-30)');
});

test('Supabase grid paginates beyond 1000 rows without losing cells', async () => {
  const rows = Array.from({ length: 1200 }, (_, index) => {
    const lesson = Math.floor(index / 30) + 1;
    const student = index % 30 + 1;
    return row({
      lesson_id: 'lesson-' + lesson, lesson_date: '2026-09-' + String(Math.ceil(lesson / 2)).padStart(2, '0'),
      lesson_number: lesson % 2 + 1, student_id: 'student-' + student,
      full_name: 'Учень ' + String(student).padStart(2, '0'), journal_value: student % 12 + 1
    });
  });
  const offsets = [];
  const repository = new SupabaseJournalRepository({}, {
    async get(path, query) {
      assert.equal(path, 'v_lesson_window');
      offsets.push(Number(query.offset));
      return rows.slice(Number(query.offset), Number(query.offset) + Number(query.limit));
    }
  });
  const grid = await repository.getJournalGrid({ journalId: 'journal-1', from: '2026-09-01', to: '2026-09-30' });
  assert.deepEqual(offsets, [0, 1000, 2000]);
  assert.equal(Object.keys(grid.cells).length, 1200);
  assert.equal(grid.lessons.length, 40);
  assert.equal(grid.students.length, 30);
});
