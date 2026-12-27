import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';
import { formatSlotTime, getScheduleCardModel, getScheduleDisplayModel, getScheduleKindLabel, getScheduleStatusLabel, invalidateScheduleCache, localIsoDate, mapDayScheduleRows, renderScheduleCardHtml, renderDayScheduleSlotsHtml, getVisibleWeekDays, renderWeekGridMarkup, renderWeekMobileNavHtml, resolveWeekMobileDay, renderWeekSlotCellsHtml, shiftIsoDate, weekDayIndex } from '../src/data/schedule.js';
import { SupabaseJournalRepository } from '../src/data/supabase-repository.js';

test('local schedule dates shift by calendar day without UTC conversion', () => {
  assert.equal(localIsoDate(new Date(2026, 11, 23, 23, 30)), '2026-12-23');
  assert.equal(shiftIsoDate('2026-12-23', -1), '2026-12-22');
  assert.equal(shiftIsoDate('2026-12-23', 1), '2026-12-24');
});
test('schedule rows map contract fields and sort by slot number', () => {
  const rows = mapDayScheduleRows([
    { slot_number: 3, class_grade: 8, class_letter: 'А', subject_name: 'Алгебра', lesson_status: 'planned', lesson_kind: 'regular', continuous_number: 9, effective_topic: 'Рівняння' },
    { slot_number: 1, starts_at: '08:30:00', ends_at: '09:15:00', lesson_id: 'lesson-1', lesson_status: 'held', lesson_kind: 'regular', continuous_number: 8 }
  ]);
  assert.deepEqual(rows.map((row) => row.slotNumber), [1, 3]);
  assert.equal(rows[1].effectiveTopic, 'Рівняння');
  assert.equal(rows[1].classGrade, 8);
  assert.equal(rows[0].startsAt, '08:30:00');
});
test('schedule time uses em dash if either bell time is missing', () => {
  assert.equal(formatSlotTime(null, null), '—');
  assert.equal(formatSlotTime('08:30:00', null), '—');
  assert.equal(formatSlotTime('08:30:00', '09:15:00'), '08:30–09:15');
});
test('schedule status and kind labels cover contract values', () => {
  assert.equal(getScheduleStatusLabel('planned'), 'Заплановано');
  assert.equal(getScheduleStatusLabel('held'), 'Проведено');
  assert.equal(getScheduleStatusLabel('cancelled'), 'Скасовано');
  assert.equal(getScheduleStatusLabel('replaced'), 'Замінено');
  assert.equal(getScheduleKindLabel('regular'), 'Звичайний');
  assert.equal(getScheduleKindLabel('extra'), 'Додатковий');
  assert.equal(getScheduleKindLabel('substitution'), 'Заміна');
});
test('display model hides number for extra/substitution and exposes override', () => {
  const extra = getScheduleDisplayModel({ lesson_id: 'extra-1', lesson_kind: 'extra', continuous_number: 12, effective_topic: 'Додатковий урок', override_entry_id: 'override-1', override_state: 'normal' });
  assert.equal(extra.continuousNumber, null); assert.equal(extra.isUnnumbered, true);
  assert.equal(extra.topic, 'Додатковий урок'); assert.equal(extra.hasDayOverride, true);
  const substitution = getScheduleDisplayModel({ lesson_id: 'sub-1', lesson_kind: 'substitution', lesson_other_teacher_name: 'Іваненко І.І.' });
  assert.equal(substitution.otherTeacherName, 'Іваненко І.І.'); assert.equal(substitution.isUnnumbered, true);
  const cancelled = getScheduleDisplayModel({ lesson_id: 'cancel-1', lesson_kind: 'regular', lesson_status: 'cancelled', continuous_number: null });
  assert.equal(cancelled.continuousNumber, null); assert.equal(cancelled.isUnnumbered, true);
});
test('today and week cards use work-type fills and hide secondary labels as specified', () => {
  const row = {
    slot_number: 2, starts_at: '08:30:00', ends_at: '09:15:00',
    lessonId: 'lesson-independent', journalId: 'journal-8a',
    lessonStatus: 'planned', lessonKind: 'regular', lesson_work_type: 'independent',
    class_grade: 8, class_letter: 'А', subject_name: 'Алгебра',
    effective_topic: 'Квадратні рівняння', room: null
  };
  const today = renderScheduleCardHtml(row, 'home');
  assert.match(today, /work-type-independent/);
  assert.match(today, /Самостійна робота/);
  assert.doesNotMatch(today, /Заплановано|Звичайний|Кабінет не вказано/);

  const week = renderScheduleCardHtml(row, 'week');
  assert.match(week, /aria-label="Відкрити урок: 8-А · Алгебра, Самостійна робота"/);
  assert.match(week, /title="8-А · Алгебра, Самостійна робота"/);
  const visibleWeekContent = week.slice(week.indexOf('>') + 1);
  assert.doesNotMatch(visibleWeekContent, /08:30|09:15|Квадратні рівняння|Самостійна робота/);
  assert.doesNotMatch(week, /Кабінет не вказано|Заплановано|Звичайний/);

  const control = renderScheduleCardHtml({ ...row, lesson_work_type: 'control' }, 'week');
  assert.match(control, /work-type-control/);
  assert.match(control, /Контрольна робота/);
});

test('mock getDaySchedule returns ordered synthetic rows with contract shape', async () => {
  const repository = new MockJournalRepository(), rows = await repository.getDaySchedule('2026-12-23', null);
  assert.ok(rows.length > 0);
  assert.deepEqual(rows.map((row) => row.slotNumber), [...rows.map((row) => row.slotNumber)].sort((a,b)=>a-b));
  for (const field of ['journalId','classGrade','classLetter','subjectName','lessonId','lessonStatus','lessonKind','continuousNumber','effectiveTopic']) assert.ok(Object.hasOwn(rows[0],field), 'missing '+field);
  assert.ok(rows.every((row) => row.lessonId && row.classGrade === 8));
});
test('mock getDaySchedule includes created lessons on weekends and calendar holidays', async () => {
  const repository = new MockJournalRepository();
  const weekend = await repository.getDaySchedule('2026-12-26');
  const holiday = await repository.getDaySchedule('2026-11-18');
  assert.deepEqual(weekend.map((row) => row.lessonId), ['demo-weekend-lesson-2026-12-26']);
  assert.deepEqual(holiday.map((row) => row.lessonId), ['demo-calendar-lesson-2026-11-18']);
  assert.ok(weekend.every((row) => row.scheduleEntryId === null && row.overrideEntryId === null));
  assert.ok(holiday.every((row) => row.scheduleEntryId === null && row.overrideEntryId === null));
});

test('returning home invalidates the cached day so the schedule is fetched again', () => {
  const state = { homeScheduleRows: [{ lessonId: 'old' }], homeScheduleDate: '2026-12-23', homeScheduleLoadingDate: null, homeScheduleError: 'stale', weekRows: [{ lessonId: 'stale-week' }], weekLoadedStart: '2026-12-21', weekLoadingStart: '2026-12-28', weekError: 'stale-week-error' };
  invalidateScheduleCache(state);
  assert.deepEqual(state, { homeScheduleRows: [], homeScheduleDate: null, homeScheduleLoadingDate: null, homeScheduleError: '', weekRows: [], weekLoadedStart: null, weekLoadingStart: null, weekError: '' });
});
test('opening cancelled and replaced lessons loads note and planned topic even without students', async () => {
  for (const status of ['cancelled', 'replaced']) {
    const calls = [];
    const client = {
      async get(table, query) {
        calls.push({ type: 'get', table, query });
        if (table === 'lessons') return [{ id: 'lesson-1', journal_id: 'journal-1', lesson_date: '2026-12-23', lesson_number: 2,
          topic: '', status, kind: 'regular', work_type: null, note: 'Зберегти цю примітку', other_teacher_name: null }];
        if (table === 'v_lesson_window' || table === 'behavior_marks') return [];
        throw new Error('unexpected table ' + table);
      },
      async rpc(name, args) {
        calls.push({ type: 'rpc', name, args });
        if (name === 'get_journal_sequence') return [{ lesson_id: 'lesson-1', effective_topic: 'Тема з календарного плану', continuous_number: 17 }];
        throw new Error('unexpected rpc ' + name);
      }
    };
    const repository = new SupabaseJournalRepository({}, client);
    const result = await repository.getLessonWindow('lesson-1', 'journal-1');
    assert.equal(result.lesson.status, status);
    assert.equal(result.lesson.note, 'Зберегти цю примітку');
    assert.equal(result.lesson.effectiveTopic, 'Тема з календарного плану');
    assert.equal(result.lesson.continuousNumber, 17);
    assert.deepEqual(result.students, []);
    assert.ok(calls.some((call) => call.type === 'get' && call.table === 'lessons' && call.query.select.includes('note')));
    assert.ok(calls.some((call) => call.type === 'rpc' && call.name === 'get_journal_sequence' && call.args.p_journal_id === 'journal-1'));
  }
});
test('mock schedule browsing does not create lessons in repository state', async () => {
  const repository = new MockJournalRepository();
  const before = (await repository.getLessons('algebra-8a')).length;
  const rows = await repository.getDaySchedule('2026-12-23');
  assert.ok(rows.length > 0);
  assert.equal((await repository.getLessons('algebra-8a')).length, before);
  const opened = await repository.getLessonWindow(rows.find((row) => row.journalId === 'algebra-8a').lessonId, 'algebra-8a');
  assert.ok(opened.lesson.date);
  assert.ok(opened.lesson.effectiveTopic);
});

test('Supabase day schedule syncs held lessons for all journals before reading the day', async () => {
  const calls = [];
  const repository = new SupabaseJournalRepository({}, {
    async rpc(name, args) {
      calls.push({ name, args });
      return name === 'get_day_schedule' ? [{ slot_number: 1, lesson_id: 'lesson-1' }] : null;
    },
    async get() { return []; }
  });
  const rows = await repository.getDaySchedule('2026-12-23', null);
  assert.deepEqual(calls.map((call) => call.name), ['sync_held_lessons', 'get_day_schedule']);
  assert.deepEqual(calls[0].args, { p_journal_id: null });
  assert.equal(rows[0].lessonId, 'lesson-1');
});

test('week start and week shifting use Monday boundaries', async () => { const { weekStartIso, shiftIsoWeek } = await import('../src/data/schedule.js'); assert.equal(weekStartIso('2026-12-24'), '2026-12-21'); assert.equal(shiftIsoWeek('2026-12-21', 1), '2026-12-28'); });
test('mobile week day defaults to today only when today belongs to the displayed week', () => {
  assert.equal(weekDayIndex('2026-12-24', '2026-12-21'), 3);
  assert.equal(weekDayIndex('2026-12-24', '2026-12-28'), 0);
});
test('week navigation preserves Monday boundaries across year change', async () => {
  const { weekStartIso, shiftIsoWeek } = await import('../src/data/schedule.js');
  assert.equal(weekStartIso('2027-01-01'), '2026-12-28');
  assert.equal(shiftIsoWeek('2026-12-28', 1), '2027-01-04');
});


test('home and week schedule cards use one shared display model', () => {
  const row = { slotNumber: 2, startsAt: '09:25:00', endsAt: '10:10:00', scheduleEntryId: 'schedule-1', classGrade: 8, classLetter: 'А', subjectName: 'Алгебра', room: '204', lessonId: 'lesson-1', journalId: 'algebra-8a', lessonStatus: 'held', lessonKind: 'regular', continuousNumber: 12, effectiveTopic: 'Квадратні рівняння' };
  const cardModel = getScheduleCardModel(row);
  assert.equal(cardModel.title, '8-А · Алгебра');
  assert.equal(cardModel.roomLabel, 'Кабінет 204');
  assert.equal(cardModel.statusLabel, 'Проведено');
  assert.equal(cardModel.topicText, 'Квадратні рівняння');
  assert.equal(cardModel.time, '09:25–10:10');
  assert.deepEqual(getScheduleCardModel(row), cardModel);
});
test('week card model provides the same fallback content for an empty lesson topic', () => {
  const cardModel = getScheduleCardModel({ lesson_id: 'lesson-2', schedule_entry_id: 'schedule-2', lesson_kind: 'regular', continuous_number: null, lesson_status: 'planned' });
  assert.equal(cardModel.topicText, 'Тему ще не вказано');
  assert.equal(cardModel.statusLabel, 'Заплановано');
});

test('schedule card HTML keeps continuous number visible when topic is empty', () => {
  const row = {
    slotNumber: 3, startsAt: '10:20:00', endsAt: '11:05:00', scheduleEntryId: 'schedule-3',
    classGrade: 8, classLetter: 'А', subjectName: 'Алгебра', room: '204',
    lessonId: 'lesson-no-topic', journalId: 'algebra-8a',
    lessonStatus: 'planned', lessonKind: 'regular', continuousNumber: 17,
    effectiveTopic: '', lessonTopic: ''
  };
  const homeHtml = renderScheduleCardHtml(row, 'home');
  const weekHtml = renderScheduleCardHtml(row, 'week');
  assert.match(homeHtml, /<p class="day-schedule-topic"><span class="day-schedule-number">№17<\/span><\/p>/);
  assert.doesNotMatch(weekHtml, /day-schedule-topic/);
  assert.doesNotMatch(homeHtml, /Тему ще не вказано/);
});


test('T-097 mock data returns every lesson without a matching schedule entry, including shared slots', async () => {
  const repository = new MockJournalRepository();
  const rows = await repository.getDaySchedule('2026-12-23');
  const outside = rows.filter((row) => row.scheduleEntryId === null);
  assert.deepEqual(outside.map((row) => row.lessonId), [
    'demo-outside-algebra-2026-12-23',
    'demo-outside-geometry-2026-12-23'
  ]);
  assert.deepEqual(outside.map((row) => row.slotNumber), [5, 5]);
  assert.ok(outside.every((row) => row.overrideEntryId === null));
  assert.equal(outside[0].startsAt, null);
  assert.equal(outside[0].endsAt, null);
  const opened = await repository.getLessonWindow(outside[0].lessonId, outside[0].journalId);
  assert.equal(opened.lesson.id, outside[0].lessonId);
  assert.equal(opened.lesson.topic, 'Додатковий урок алгебри');
  const weekRows = await repository.getWeekSchedule('2026-12-21');
  assert.ok(weekRows.some((row) => row.day === '2026-12-26' && row.lessonId === 'demo-weekend-lesson-2026-12-26'));
});

test('T-097 outside-schedule HTML keeps lesson status beside its separate marker on Today and week', () => {
  for (const [lessonStatus, expectedStatus] of [['held', 'Проведено'], ['cancelled', 'Скасовано']]) {
    const row = {
      slotNumber: 5, startsAt: null, endsAt: null, scheduleEntryId: null, overrideEntryId: null,
      classGrade: 8, classLetter: 'А', subjectName: 'Алгебра', room: null,
      lessonId: 'outside-' + lessonStatus, journalId: 'algebra-8a',
      lessonStatus, lessonKind: 'extra', continuousNumber: null,
      effectiveTopic: 'Додатковий урок'
    };
    const model = getScheduleCardModel(row);
    assert.equal(model.statusLabel, expectedStatus);
    assert.equal(model.isOutsideSchedule, true);
    assert.equal(model.time, 'Урок 5');
    const homeHtml = renderScheduleCardHtml(row, 'home');
    const weekHtml = renderScheduleCardHtml(row, 'week');
    for (const [view, html] of [['Today', homeHtml], ['week', weekHtml]]) {
      assert.match(html, new RegExp('status-' + lessonStatus + '">' + expectedStatus));
      assert.match(html, /outside-schedule-badge">Поза розкладом<\/span>/);
      assert.ok(html.indexOf(expectedStatus) < html.indexOf('Поза розкладом'), view + ' must show status and marker as separate badges');
      if (view === 'Today') assert.match(html, /<span class="day-schedule-time">Урок 5<\/span>/);
      else assert.doesNotMatch(html, /day-schedule-time/);
      assert.doesNotMatch(html, /day-schedule-time[^<]*—/);
    }
    assert.match(homeHtml, new RegExp('data-home-lesson="outside-' + lessonStatus + '"'));
    assert.match(weekHtml, new RegExp('data-week-lesson="outside-' + lessonStatus + '"'));
  }
});

test('T-097 weekly grid groups all cards sharing one slot into a single cell', async () => {
  const repository = new MockJournalRepository();
  const rows = (await repository.getDaySchedule('2026-12-23')).filter((row) => row.slotNumber === 5);
  const html = renderWeekSlotCellsHtml(rows, 2, 2);
  assert.equal((html.match(/class="week-slot-cell/g) ?? []).length, 7);
  assert.equal((html.match(/class="day-schedule-card/g) ?? []).length, 2);
  assert.match(html, /data-week-lesson="demo-outside-algebra-2026-12-23"/);
  assert.match(html, /data-week-lesson="demo-outside-geometry-2026-12-23"/);
});

test('week grid markup is CSP-safe and aligns slot labels and cells through the highest lesson', () => {
  const days = Array.from({ length: 7 }, (_, index) => ({ weekday: 'день', dayNumber: index + 1, rows: index === 0 || index === 6 ? [{ slotNumber: 9, subjectName: 'Алгебра' }] : [] }));
  const markup = renderWeekGridMarkup(days, 0);
  assert.doesNotMatch(markup, /\sstyle=/i);
  assert.equal((markup.match(/class="week-slot-label"/g) ?? []).length, 9);
  assert.match(markup, /class="week-slot-label"[^>]*data-grid-row="10"[^>]*>9</);
  assert.match(markup, /data-week-day-index="0" data-grid-column="2" data-grid-row="10"/);
  assert.match(markup, /data-week-day-index="6" data-grid-column="8" data-grid-row="10"/);
  assert.equal((markup.match(/class="week-window"/g) ?? []).length, 16);
  assert.equal((markup.match(/class="week-day-empty/g) ?? []).length, 5);
  assert.match(markup, /Канікули або уроків немає/);
});

test('day schedule fills free slots with noninteractive windows only through the last lesson', () => {
  const markup = renderDayScheduleSlotsHtml([
    { slotNumber: 1, lessonId: 'lesson-1', journalId: 'journal-1' },
    { slotNumber: 3, lessonId: 'lesson-3', journalId: 'journal-1' }
  ], 'home');
  assert.match(markup, /data-home-lesson="lesson-1"/);
  assert.match(markup, /aria-label="Урок 2: вікно"/);
  assert.match(markup, /data-home-lesson="lesson-3"/);
  assert.equal((markup.match(/class="day-schedule-window"/g) ?? []).length, 1);
  const windowMarkup = markup.slice(markup.indexOf('<article class="day-schedule-window"'), markup.indexOf('</article>') + '</article>'.length);
  assert.doesNotMatch(windowMarkup, /data-home-lesson|<button/);
  assert.doesNotMatch(renderDayScheduleSlotsHtml([], 'home'), /вікно/);
});

test('week visibility always keeps weekdays and adds only weekend days with lessons', () => {
  const weekdays = Array.from({ length: 7 }, (_, index) => ({ weekday: 'день', dayNumber: index + 1, rows: [] }));
  const plain = getVisibleWeekDays(weekdays);
  assert.equal(plain.length, 5);
  assert.deepEqual(plain.map((day) => day.dayNumber), [1, 2, 3, 4, 5]);
  assert.equal((renderWeekGridMarkup(plain, 0).match(/class="week-day-heading/g) ?? []).length, 5);

  const saturdayLesson = { slotNumber: 2, subjectName: 'Заміна' };
  const withWeekendLesson = getVisibleWeekDays(weekdays.map((day, index) => index === 5 ? { ...day, rows: [saturdayLesson] } : day));
  const markup = renderWeekGridMarkup(withWeekendLesson, 0);
  assert.equal(withWeekendLesson.length, 6);
  assert.equal((markup.match(/class="week-day-heading/g) ?? []).length, 6);
  assert.match(markup, /data-week-day-index="5" data-grid-column="7"/);
  assert.doesNotMatch(markup, /data-week-day-index="6"/);
});

test('empty weekday in week view keeps its message instead of rendering window slots', () => {
  const markup = renderWeekGridMarkup([
    { weekday: 'пн', dayNumber: 1, rows: [], emptyLabel: 'Канікули або уроків немає' }
  ], 0);
  assert.match(markup, /Канікули або уроків немає/);
  assert.equal((markup.match(/class="week-window"/g) ?? []).length, 0);
  assert.match(markup, /data-grid-row-span="7"/);
});

test('mobile week tabs follow visible days and use visible-list indexes', () => {
  const days = getVisibleWeekDays([
    { weekday: 'пн', rows: [] }, { weekday: 'вт', rows: [] }, { weekday: 'ср', rows: [] },
    { weekday: 'чт', rows: [] }, { weekday: 'пт', rows: [] }, { weekday: 'сб', rows: [{ slotNumber: 1 }] },
    { weekday: 'нд', rows: [] }
  ]);
  const html = renderWeekMobileNavHtml(days, 5);
  assert.equal((html.match(/data-action="week-day"/g) ?? []).length, 6);
  assert.match(html, /data-day-index="5" aria-pressed="true">сб/);
  assert.doesNotMatch(html, />нд</);
});
