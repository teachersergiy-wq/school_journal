import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJournalGrid, filterJournalGridByMonth, filterVisibleLessons, getJournalCell, getJournalGridEmptyState, isHighlightedLesson } from '../src/data/journal-grid-model.js';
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

test('only lessons.work_type highlights a column; assessment kinds never do', () => {
  assert.equal(isHighlightedLesson('independent'), true);
  assert.equal(isHighlightedLesson('control'), true);
  assert.equal(isHighlightedLesson(null), false);
  const fromAssessmentOnly = buildJournalGrid([row({ assessments: [{ kind: 'control' }], lesson_work_type: null })]);
  const fromLessonType = buildJournalGrid([row({ assessments: [{ kind: 'current' }], lesson_work_type: 'independent' })]);
  assert.equal(fromAssessmentOnly.lessons[0].highlighted, false);
  assert.equal(fromLessonType.lessons[0].highlighted, true);
});

test('grid lesson metadata includes status, kind, work type and note', () => {
  const grid = buildJournalGrid([row({ lesson_status: 'held', lesson_work_type: null })], [{
    id: 'lesson-1', status: 'held', kind: 'substitution', workType: null, note: 'Заміна'
  }]);
  assert.equal(grid.lessons[0].status, 'held');
  assert.equal(grid.lessons[0].kind, 'substitution');
  assert.equal(grid.lessons[0].workType, null);
  assert.equal(grid.lessons[0].note, 'Заміна');
});

test('grid retains lesson dates when the view has no student rows', () => {
  const grid = buildJournalGrid([], [{
    id: 'lesson-empty',
    date: '2026-12-14',
    number: 2,
    topic: 'Тема',
    status: 'planned',
    kind: 'regular',
    workType: null,
    note: ''
  }]);
  assert.deepEqual(grid.lessons.map((lesson) => lesson.id), ['lesson-empty']);
  assert.deepEqual(grid.students, []);
  assert.equal(getJournalGridEmptyState(grid, grid.lessons).title, 'Немає активних учнів');
});

test('grid hides cancelled/replaced and future planned lessons unless enabled', () => {
  const grid = buildJournalGrid([
    row({ lesson_id: 'held', lesson_status: 'held', lesson_date: '2026-12-01' }),
    row({ lesson_id: 'planned-today', lesson_status: 'planned', lesson_date: '2026-12-12' }),
    row({ lesson_id: 'planned-future', lesson_status: 'planned', lesson_date: '2026-12-13' }),
    row({ lesson_id: 'cancelled', lesson_status: 'cancelled' }),
    row({ lesson_id: 'replaced', lesson_status: 'replaced' })
  ]);
  assert.deepEqual(filterVisibleLessons(grid, { today: '2026-12-12' }).lessons.map((item) => item.id), ['held', 'planned-today']);
  assert.deepEqual(filterVisibleLessons(grid, { today: '2026-12-12', showFuture: true }).lessons.map((item) => item.id),
    ['held', 'planned-today', 'planned-future']);
});

test('empty grid copy distinguishes an empty month from lessons hidden by filters', () => {
  assert.deepEqual(getJournalGridEmptyState({ lessons: [], students: [] }, []), {
    title: 'У цьому місяці уроків немає',
    description: 'Оберіть інший місяць або поверніться до списку уроків.'
  });
  assert.equal(
    getJournalGridEmptyState({ lessons: [{ id: 'future' }], students: [] }, []).title,
    'Немає уроків для показу'
  );
  assert.equal(
    getJournalGridEmptyState({ lessons: [{ id: 'held' }], students: [] }, [{ id: 'held' }]).title,
    'Немає активних учнів'
  );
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
      if (endpoint.pathname.endsWith('/v_lesson_numbers')) return new Response(JSON.stringify([{ lesson_id: 'lesson-1', continuous_number: 4 }]), { status: 200 });
      if (endpoint.pathname.endsWith('/lessons')) {
        return new Response(JSON.stringify([{
          id: 'lesson-1', lesson_date: '2026-09-02', lesson_number: 1, topic: 'Тема',
          status: 'held', kind: 'regular', work_type: 'control', note: 'Примітка'
        }]), { status: 200 });
      }
      return new Response(JSON.stringify([row({ journal_value: 9, lesson_status: 'held', lesson_work_type: 'control', assessments: [{ kind: 'current' }] })]), { status: 200 });
    }
  });
  const supabase = new SupabaseJournalRepository({ url: 'https://example.supabase.co', anonKey: 'public-key' }, client);
  const grid = await supabase.getJournalGrid({ journalId: 'journal-1', from: '2026-09-01', to: '2026-09-30' });
  assert.deepEqual(grid.lessons.map((lesson) => lesson.id), ['lesson-1']);
  assert.equal(grid.lessons[0].status, 'held');
  assert.equal(grid.lessons[0].workType, 'control');
  assert.equal(grid.lessons[0].kind, 'regular');
  assert.equal(grid.lessons[0].note, 'Примітка');
  assert.equal(grid.lessons[0].highlighted, true);
  assert.deepEqual(grid.students.map((student) => student.number), [1]);
  assert.deepEqual(grid.cells['lesson-1:student-1'], { isAbsent: false, mark: 9 });
  const gridCall = fetchCalls.find((endpoint) => endpoint.pathname.endsWith('/v_lesson_window'));
  assert.match(gridCall.searchParams.get('select'), /lesson_status/);
  assert.match(gridCall.searchParams.get('select'), /lesson_work_type/);
  assert.match(gridCall.searchParams.get('select'), /lesson_continuous_number/);
  assert.match(gridCall.searchParams.get('select'), /lesson_kind/);
  assert.match(gridCall.searchParams.get('select'), /lesson_other_teacher_name/);
  assert.equal(gridCall.searchParams.get('journal_id'), 'eq.journal-1');
  assert.equal(gridCall.searchParams.get('lesson_date'), 'gte.2026-09-01');
  assert.equal(gridCall.searchParams.get('and'), '(lesson_date.lte.2026-09-30)');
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
    async rpc(name) { return name === 'get_journal_sequence' ? [] : 0; },
    async get(path, query) {
      if (path === 'lessons' || path === 'v_lesson_numbers' || path === 'lesson_plan_items') return [];
      assert.equal(path, 'v_lesson_window');
      offsets.push(Number(query.offset));
      return rows.slice(Number(query.offset), Number(query.offset) + Number(query.limit));
    }
  });
  const grid = await repository.getJournalGrid({ journalId: 'journal-1', from: '2026-09-01', to: '2026-09-30' });
  assert.deepEqual(offsets, [0, 1000]);
  assert.equal(Object.keys(grid.cells).length, 1200);
  assert.equal(grid.lessons.length, 40);
  assert.equal(grid.students.length, 30);
});
