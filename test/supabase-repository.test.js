import test from 'node:test';
import assert from 'node:assert/strict';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';

test('maps journal, lesson, and v_lesson_window rows without replacing unknown assessment kinds', async () => {
  const calls = [];
  const client = {
    async rpc(name) { if (name === 'get_journal_sequence') return [{ lesson_id: 'lesson-1', continuous_number: 4, effective_topic: 'Тема з плану' }]; return 0; },
    async signIn() { return { id: 'owner-1' }; },
    async restoreSession() { return null; },
    async signOut() {},
    async get(path, query) {
      calls.push({ path, query });
      if (path === 'journals') return [{
        id: 'journal-1', class_id: 'class-1', subject_id: 'subject-1',
        classes: { grade: 8, letter: 'А', school_year: 2026 }, subjects: { name: 'Алгебра' }
      }];
      if (path === 'students') return [{ class_id: 'class-1' }, { class_id: 'class-1' }];
      if (path === 'lessons') return [{ id: 'lesson-1', lesson_date: '2026-11-17', lesson_number: 2, topic: 'Рівняння', status: 'held', kind: 'regular', work_type: 'control', note: 'Підсумкова робота', other_teacher_name: null }];
      if (path === 'v_lesson_numbers') return [{ lesson_id: 'lesson-1', continuous_number: 4 }];
      if (path === 'lesson_plan_items') return [];
      if (path === 'behavior_marks') return [{ code: 'active', label: 'Активна участь' }];
      if (path === 'v_lesson_window') return [{
        lesson_id: 'lesson-1', journal_id: 'journal-1', lesson_date: '2026-11-17',
        lesson_number: 2, topic: 'Рівняння', lesson_status: 'held', lesson_work_type: null, lesson_kind: 'regular', lesson_continuous_number: 4, lesson_other_teacher_name: null, student_id: 'student-1',
        full_name: 'Учень 01', is_active: true, record_id: 'record-1',
        is_absent: false, homework: 'done', has_notebook: true, has_textbook: false,
        not_taking_notes: false, board_refused: false, late_minutes: 4,
        behavior_codes: ['active'], exit_reasons: ['toilet'],
        assessments: [{ id: 'assessment-1', value: 9, kind: 'future_kind', in_journal: true }],
        journal_assessment_id: 'assessment-1', journal_value: 9, journal_kind: 'future_kind'
      }];
      throw new Error('Unexpected endpoint in test');
    }
  };
  const repository = new SupabaseJournalRepository({}, client);
  assert.deepEqual(await repository.getJournals(), [{
    id: 'journal-1', classId: 'class-1', subjectId: 'subject-1',
    subject: 'Алгебра', className: '8-А', schoolYear: 2026, studentsCount: 2
  }]);
  assert.deepEqual(await repository.getLessons('journal-1'), [{
    id: 'lesson-1', date: '2026-11-17', number: 2, topic: 'Рівняння',
    status: 'held', kind: 'regular', ownWorkType: 'control', workType: 'control', workTypeSource: 'lesson', planItemId: null, note: 'Підсумкова робота',
    continuousNumber: 4, effectiveTopic: 'Тема з плану', otherTeacherName: '', homeworkText: null
  }]);
  const windowData = await repository.getLessonWindow('lesson-1', 'journal-1');
  assert.deepEqual(windowData.lesson, {
    id: 'lesson-1', date: '2026-11-17', number: 2, topic: 'Рівняння', effectiveTopic: 'Тема з плану', status: 'held', ownWorkType: 'control', workType: 'control', workTypeSource: 'lesson', planItemId: null,
    kind: 'regular', continuousNumber: 4, otherTeacherName: '', note: 'Підсумкова робота', homeworkText: null
  });
  assert.equal(windowData.students[0].id, 'student-1');
  assert.equal(windowData.students[0].fullName, 'Учень 01');
  assert.deepEqual(windowData.students[0].record, {
    id: 'record-1', isAbsent: false, homework: 'done', hasNotebook: true,
    hasTextbook: false, notTakingNotes: false, boardRefused: false, lateMinutes: 4,
    behavior: ['active'], exits: [{ reason: 'toilet' }],
    assessments: [{ id: 'assessment-1', value: 9, kind: 'future_kind', inJournal: true }],
    journalAssessmentId: 'assessment-1', journalValue: 9, journalKind: 'future_kind'
  });
  assert.deepEqual(windowData.behaviorMarks, [{ id: 'active', label: 'Активна участь' }]);
  assert.equal(calls.find((call) => call.path === 'lessons').query.order, 'lesson_date.desc,lesson_number.desc');
  assert.equal(calls.find((call) => call.path === 'v_lesson_numbers').query.journal_id, 'eq.journal-1');
  assert.equal(calls.find((call) => call.path === 'v_lesson_window').query.lesson_id, 'eq.lesson-1');
});

test('creates a lesson through the protected lessons endpoint and explains duplicates', async () => {
  const requests = [];
  const repository = new SupabaseJournalRepository({}, {
    async insert(path, body) {
      requests.push({ path, body });
      if (requests.length === 1) return [{ id: 'lesson-2', ...body }];
      const error = new Error('generic database request failure');
      error.code = '23505';
      throw error;
    }
  });
  assert.deepEqual(await repository.createLesson('journal-1', {
    date: '2026-11-22', number: '3', topic: '  Нова тема  '
  }), { id: 'lesson-2', date: '2026-11-22', number: 3, topic: 'Нова тема', kind: 'regular', otherTeacherName: '', note: '' });
  assert.deepEqual(requests[0], {
    path: 'lessons',
    body: { journal_id: 'journal-1', lesson_date: '2026-11-22', lesson_number: 3, topic: 'Нова тема', kind: 'regular', other_teacher_name: null, note: null }
  });
  await assert.rejects(repository.createLesson('journal-1', {
    date: '2026-11-22', number: 3, topic: 'Дубль'
  }), /У цьому журналі вже є урок на цю дату в цей час за розкладом/);
  await assert.rejects(repository.createLesson('journal-1', {
    date: '2026-11-22', number: 11, topic: 'Неприпустимий номер'
  }), /номер уроку від 1 до 10/);
});

test('saves lesson marks through named RPC arguments and manages assessments directly', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) { calls.push({ method: 'rpc', name, params }); return { id: 'record-1' }; },
    async insert(path, body) { calls.push({ method: 'insert', path, body }); return [{ id: 'assessment-1', ...body }]; },
    async patch(path, query, body) { calls.push({ method: 'patch', path, query, body }); return [{ id: 'assessment-1' }]; },
    async get(path, query) {
      calls.push({ method: 'get', path, query });
      if (path === 'lessons') return [{ id: 'lesson-1', status: 'planned' }];
      return [];
    },
    async delete(path, query) { calls.push({ method: 'delete', path, query }); return null; }
  });
  await repository.saveLessonRecord('lesson-1', 'student-1', {
    isAbsent: false, homework: 'partial', hasNotebook: true, hasTextbook: false,
    notTakingNotes: false, boardRefused: false, lateMinutes: 7,
    behavior: ['talks'], exits: ['toilet'], assessments: []
  }, [{ id: 'talks', uuid: 'behavior-uuid', label: 'Розмовляє' }]);
  assert.deepEqual(calls[0], { method: 'rpc', name: 'save_lesson_record', params: {
    p_lesson_id: 'lesson-1', p_student_id: 'student-1', p_is_absent: false,
    p_homework: 'partial', p_has_notebook: true, p_has_textbook: false,
    p_not_taking_notes: false, p_board_refused: false, p_late_minutes: 7,
    p_behavior_mark_ids: ['behavior-uuid'], p_exit_reasons: ['toilet']
  } });
  await repository.createAssessment({ lessonId: 'lesson-1', studentId: 'student-1', value: 8, kind: 'independent' });
  await repository.updateAssessment({ lessonId: 'lesson-1', studentId: 'student-1', assessmentId: 'assessment-1', value: 9, kind: 'control' });
  await repository.deleteAssessment({ lessonId: 'lesson-1', studentId: 'student-1', assessmentId: 'assessment-1' });
  assert.deepEqual(calls.slice(1).map((call) => call.method), ['insert', 'patch', 'delete']);
  assert.equal(calls[1].path, 'assessments');
  assert.equal(calls[1].body.kind, 'independent');
  assert.deepEqual(calls[2].body, { value: 9, kind: 'control' });
  await assert.rejects(repository.saveLessonRecord('lesson-1', 'student-1', {
    isAbsent: false, boardRefused: true, assessments: [{ kind: 'board' }]
  }), /Спочатку видаліть оцінку за дошку/);
});


test('Supabase repository calls journal-mark RPCs without an extra cell query', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) { calls.push({ method: 'rpc', name, params }); return null; },
    async get() { throw new Error('No extra cell query should be made'); }
  });
  await repository.setJournalMark('assessment-1');
  await repository.clearJournalMark('lesson-1', 'student-1');
  assert.deepEqual(calls, [
    { method: 'rpc', name: 'set_journal_mark', params: { p_assessment_id: 'assessment-1' } },
    { method: 'rpc', name: 'clear_journal_mark', params: { p_lesson_id: 'lesson-1', p_student_id: 'student-1' } }
  ]);
});

test('Supabase journal-mark RPC failures are shown as friendly Ukrainian messages', async () => {
  const repository = new SupabaseJournalRepository({}, {
    async rpc() { throw new Error('raw SQL error detail'); }
  });
  await assert.rejects(repository.setJournalMark('assessment-1'), /Не вдалося обрати оцінку для клітинки журналу/);
  await assert.rejects(repository.clearJournalMark('lesson-1', 'student-1'), /Не вдалося очистити клітинку журналу/);
});

test('updates lessons directly under RLS and maps unique clashes; deletes by lesson id', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async patch(path, query, body) {
      calls.push({ method: 'patch', path, query, body });
      if (body.lesson_number === 2) {
        const error = new Error('duplicate');
        error.code = '23505';
        throw error;
      }
      return [{ id: 'lesson-1', lesson_date: body.lesson_date, lesson_number: body.lesson_number, topic: body.topic }];
    },
    async get(path, query) {
      calls.push({ method: 'get', path, query });
      return path === 'lessons' ? [{ id: 'lesson-1', status: 'planned' }] : [];
    },
    async delete(path, query) { calls.push({ method: 'delete', path, query }); return null; }
  });
  repository.getLessonWindow = async () => ({
    lesson: { id: 'lesson-1', status: 'planned' }, students: []
  });
  assert.deepEqual(await repository.updateLesson('lesson-1', {
    date: '2026-11-18', number: 3, topic: 'Нова тема'
  }), { id: 'lesson-1', date: '2026-11-18', number: 3, topic: 'Нова тема', kind: 'regular', otherTeacherName: '', note: '' });
  await assert.rejects(repository.updateLesson('lesson-1', {
    date: '2026-11-17', number: 2, topic: 'Дубль'
  }), /У цьому журналі вже є урок на цю дату в цей час за розкладом/);
  await repository.deleteLesson('lesson-1');
  assert.deepEqual(calls[0], {
    method: 'patch', path: 'lessons', query: { id: 'eq.lesson-1' },
    body: { lesson_date: '2026-11-18', lesson_number: 3, topic: 'Нова тема', note: null }
  });
  assert.deepEqual(calls.find((call) => call.method === 'delete'), {
    method: 'delete', path: 'lessons', query: { id: 'eq.lesson-1' }
  });
});

test('lesson status and work-type methods use the dedicated RPC and RLS updates', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) { calls.push({ method: 'rpc', name, params }); return null; },
    async patch(path, query, body) {
      calls.push({ method: 'patch', path, query, body });
      return [{ id: 'lesson-1', ...body }];
    }
  });
  await repository.markLessonHeld('lesson-1');
  await repository.setLessonStatus('lesson-1', 'cancelled', 'Причина');
  await repository.setLessonWorkType('lesson-1', 'control');
  assert.deepEqual(calls, [
    { method: 'rpc', name: 'mark_lesson_held', params: { p_lesson_id: 'lesson-1' } },
    { method: 'patch', path: 'lessons', query: { id: 'eq.lesson-1' }, body: { status: 'cancelled', note: 'Причина' } },
    { method: 'patch', path: 'lessons', query: { id: 'eq.lesson-1' }, body: { work_type: 'control' } }
  ]);
  await assert.rejects(repository.setLessonWorkType('lesson-1', 'other'), /Не вдалося змінити тип уроку/);
});

test('held sync is best-effort and bell slots fall back when a date has no schedule', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, params) {
      calls.push({ name, params });
      if (name === 'sync_held_lessons') throw new Error('temporary RPC failure');
      if (name === 'get_journal_sequence') return [];
      return null;
    },
    async get(path, query) {
      calls.push({ path, query });
      if (path === 'lessons' || path === 'v_lesson_numbers' || path === 'lesson_plan_items') return [];
      if (path === 'terms') return [{ id: 'term-1', starts_on: '2026-09-01', ends_on: '2027-01-15' }];
      if (path === 'bell_slots') return [{ term_id: 'term-1', slot_number: 3, starts_at: '10:30:00', ends_at: '11:15:00' }];
      throw new Error('Unexpected query');
    }
  });
  assert.deepEqual(await repository.getLessons('journal-1'), []);
  assert.deepEqual(calls[0], { name: 'sync_held_lessons', params: { p_journal_id: 'journal-1' } });
  assert.ok(calls.some((call) => call.name === 'get_journal_sequence'));

  const directSlots = await repository.getBellSlots('2026-12-01');
  assert.deepEqual(directSlots, [{ number: 3, startsAt: '10:30:00', endsAt: '11:15:00' }]);
  const slots = await repository.getBellSlotsForDates(['2026-12-01', '2027-03-01']);
  assert.deepEqual(slots.get('2026-12-01'), [{ number: 3, startsAt: '10:30:00', endsAt: '11:15:00' }]);
  assert.equal(slots.get('2027-03-01').length, 10);
  assert.equal(slots.get('2027-03-01')[0].startsAt, null);
});

test('lesson outside timetable gets effective planned topic and sequence number from journal sequence', async () => {
  const calls = [];
  const client = {
    async get(table) {
      if (table === 'lessons') return [{ id: 'extra-planned-1', journal_id: 'journal-8a', lesson_date: '2026-12-23',
        lesson_number: 9, topic: '', status: 'planned', kind: 'regular', work_type: null, note: '', other_teacher_name: null }];
      if (table === 'v_lesson_window' || table === 'behavior_marks') return [];
      throw new Error('unexpected table ' + table);
    },
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === 'get_journal_sequence') return [{
        lesson_id: 'extra-planned-1', lesson_date: '2026-12-23', slot_number: 9,
        continuous_number: 26, effective_topic: 'Тема плану для уроку поза розкладом'
      }];
      throw new Error('unexpected rpc ' + name);
    }
  };
  const repository = new SupabaseJournalRepository({}, client);
  const result = await repository.getLessonWindow('extra-planned-1');
  assert.equal(result.lesson.topic, '');
  assert.equal(result.lesson.effectiveTopic, 'Тема плану для уроку поза розкладом');
  assert.equal(result.lesson.continuousNumber, 26);
  assert.deepEqual(calls, [{ name: 'get_journal_sequence', args: { p_journal_id: 'journal-8a', p_term_id: null } }]);
  assert.deepEqual(result.students, []);
});

test('Supabase week schedule calls get_week_schedule without teacher filtering', async () => { const calls=[]; const repository=new SupabaseJournalRepository({}, { async rpc(name,args){ calls.push({name,args}); return name==='get_week_schedule' ? [{day:'2026-12-21',slot_number:2,lesson_id:'lesson-1'}] : null; } }); const rows=await repository.getWeekSchedule('2026-12-21',null); assert.deepEqual(calls,[{name:'sync_held_lessons',args:{p_journal_id:null}},{name:'get_week_schedule',args:{p_week_start:'2026-12-21',p_teacher_id:null}}]); assert.equal(rows[0].day,'2026-12-21'); assert.equal(rows[0].lessonId,'lesson-1'); await assert.rejects(repository.getWeekSchedule('bad'),/Некоректна дата тижня/); });


test('loads weekly schedule for an effective date, saves through the RPC, and counts plan topics', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async get(path, query) {
      calls.push({ type: 'get', path, query });
      if (path === 'schedule_entries') return [
        { id: 'entry-1', weekday: 1, slot_number: 2, journal_id: 'journal-1', room: '204', valid_from: '2026-09-01', valid_to: '2026-12-24' },
        { id: 'entry-weekend', weekday: 6, slot_number: 1, journal_id: 'journal-1', room: null, valid_from: '2026-09-01', valid_to: '2026-12-24' }
      ];
      if (path === 'lesson_plan_items') return [{ journal_id: 'journal-1' }, { journal_id: 'journal-1' }, { journal_id: 'journal-2' }];
      throw new Error('Unexpected endpoint');
    },
    async rpc(name, params) { calls.push({ type: 'rpc', name, params }); return 3; }
  });
  const loaded = await repository.getWeeklyScheduleForDate('2026-09-01');
  assert.deepEqual(loaded.map((item) => ({ weekday: item.weekday, slotNumber: item.slotNumber, journalId: item.journalId, room: item.room })), [
    { weekday: 1, slotNumber: 2, journalId: 'journal-1', room: '204' },
    { weekday: 6, slotNumber: 1, journalId: 'journal-1', room: '' }
  ]);
  const ranged = await repository.getWeeklyScheduleInRange('2026-09-01', '2026-12-24');
  assert.equal(ranged.length, 2);
  const rangeCall = calls.filter((call) => call.path === 'schedule_entries')[1];
  assert.equal(rangeCall.query.valid_from, 'lte.2026-12-24');
  assert.equal(rangeCall.query.or, '(valid_to.is.null,valid_to.gte.2026-09-01)');
  const scheduleCall = calls.find((call) => call.path === 'schedule_entries');
  assert.equal(scheduleCall.query.valid_from, 'lte.2026-09-01');
  assert.equal(scheduleCall.query.or, '(valid_to.is.null,valid_to.gte.2026-09-01)');
  assert.equal(await repository.setWeeklySchedule('2026-09-01', '2026-12-24', [
    { weekday: 1, slotNumber: 2, journalId: 'journal-1', room: '204' },
    { weekday: 6, slotNumber: 1, journalId: 'journal-1' }
  ]), 3);
  assert.deepEqual(calls.find((call) => call.type === 'rpc').params, {
    p_from: '2026-09-01', p_to: '2026-12-24',
    p_entries: [
      { weekday: 1, slot_number: 2, journal_id: 'journal-1', room: '204' },
      { weekday: 6, slot_number: 1, journal_id: 'journal-1' }
    ]
  });
  assert.deepEqual(await repository.getLessonPlanCounts('term-1'), { 'journal-1': 2, 'journal-2': 1 });
});
