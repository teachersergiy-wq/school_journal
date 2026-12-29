export function localIsoDate(value = new Date()) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function invalidateScheduleCache(state) {
  state.homeScheduleRows = [];
  state.homeScheduleDate = null;
  state.homeScheduleLoadingDate = null;
  state.homeScheduleError = '';
  state.weekRows = [];
  state.weekLoadedStart = null;
  state.weekLoadingStart = null;
  state.weekError = '';
}

export function shiftIsoDate(day, offset) {
  const value = new Date(String(day) + 'T12:00:00');
  if (Number.isNaN(value.getTime())) throw new Error('Некоректна дата розкладу.');
  value.setDate(value.getDate() + Number(offset));
  return localIsoDate(value);
}

export function mapDayScheduleRow(row = {}) {
  return {
    slotNumber: Number(row.slot_number ?? row.slotNumber),
    startsAt: row.starts_at ?? row.startsAt ?? null,
    endsAt: row.ends_at ?? row.endsAt ?? null,
    scheduleEntryId: row.schedule_entry_id ?? row.scheduleEntryId ?? null,
    journalId: row.journal_id ?? row.journalId ?? null,
    classId: row.class_id ?? row.classId ?? null,
    classGrade: row.class_grade ?? row.classGrade ?? null,
    classLetter: row.class_letter ?? row.classLetter ?? '',
    subjectId: row.subject_id ?? row.subjectId ?? null,
    subjectName: row.subject_name ?? row.subjectName ?? '',
    teacherId: row.teacher_id ?? row.teacherId ?? null,
    room: row.room ?? null,
    lessonId: row.lesson_id ?? row.lessonId ?? null,
    lessonStatus: row.lesson_status ?? row.lessonStatus ?? null,
    lessonKind: row.lesson_kind ?? row.lessonKind ?? null,
    lessonWorkType: row.lesson_work_type ?? row.lessonWorkType ?? null,
    continuousNumber: row.continuous_number == null && row.continuousNumber == null
      ? null : Number(row.continuous_number ?? row.continuousNumber),
    lessonTopic: row.lesson_topic ?? row.lessonTopic ?? '',
    effectiveTopic: row.effective_topic ?? row.effectiveTopic ?? '',
    lessonOtherTeacherName: row.lesson_other_teacher_name ?? row.lessonOtherTeacherName ?? '',
    overrideEntryId: row.override_entry_id ?? row.overrideEntryId ?? null,
    overrideState: row.override_state ?? row.overrideState ?? null,
    overrideNote: row.override_note ?? row.overrideNote ?? ''
  };
}

export function mapWeekScheduleRows(rows = []) {
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    ...mapDayScheduleRow(row),
    day: row.day ?? row.schedule_day ?? row.date ?? null
  })).filter((row) => row.day && Number.isInteger(row.slotNumber) && row.slotNumber > 0)
    .sort((a, b) => a.day.localeCompare(b.day) || a.slotNumber - b.slotNumber);
}

export function weekStartIso(day = localIsoDate()) {
  const value = new Date(String(day) + 'T12:00:00');
  if (Number.isNaN(value.getTime())) throw new Error('Некоректна дата тижня.');
  value.setDate(value.getDate() - ((value.getDay() + 6) % 7));
  return localIsoDate(value);
}

export function shiftIsoWeek(day, offset) {
  return shiftIsoDate(weekStartIso(day), Number(offset) * 7);
}

export function weekDayIndex(day, weekStart) {
  const current = new Date(String(day) + 'T12:00:00');
  const start = new Date(weekStartIso(weekStart) + 'T12:00:00');
  if (Number.isNaN(current.getTime())) throw new Error('Некоректна дата.');
  const index = Math.round((current.getTime() - start.getTime()) / 86400000);
  return index >= 0 && index < 7 ? index : 0;
}

export function mapDayScheduleRows(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map(mapDayScheduleRow)
    .filter((row) => Number.isInteger(row.slotNumber) && row.slotNumber > 0)
    .sort((a, b) => a.slotNumber - b.slotNumber);
}

export function formatSlotTime(startsAt, endsAt) {
  if (!startsAt || !endsAt) return '—';
  return `${String(startsAt).slice(0, 5)}–${String(endsAt).slice(0, 5)}`;
}

const STATUS_LABELS = Object.freeze({
  planned: 'Заплановано',
  held: 'Проведено',
  cancelled: 'Скасовано',
  replaced: 'Замінено'
});
const KIND_LABELS = Object.freeze({
  regular: 'Звичайний',
  extra: 'Додатковий',
  substitution: 'Заміна'
});
const WORK_TYPE_LABELS = Object.freeze({
  independent: 'Самостійна робота',
  control: 'Контрольна робота'
});

export function getScheduleStatusLabel(status) {
  return STATUS_LABELS[status] ?? '';
}

export function getScheduleKindLabel(kind) {
  return KIND_LABELS[kind] ?? '';
}

export function getScheduleCardModel(row) {
  const item = mapDayScheduleRow(row);
  const display = getScheduleDisplayModel(item);
  const className = [item.classGrade, item.classLetter].filter((value) => value !== null && value !== '').join('-');
  return {
    ...display,
    title: [className, item.subjectName].filter(Boolean).join(' · ') || 'Урок за розкладом',
    roomLabel: item.room ? 'Кабінет ' + item.room : '',
    workType: display.workType,
    workTypeTitle: WORK_TYPE_LABELS[display.workType] ?? '',
    statusLabel: display.statusLabel || 'Слот розкладу',
    time: item.startsAt || item.endsAt ? formatSlotTime(item.startsAt, item.endsAt) : 'Урок ' + item.slotNumber,
    topicText: !item.lessonId ? '' : (display.topic || (display.continuousNumber == null ? 'Тему ще не вказано' : ''))
  };
}

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

export function renderScheduleCardHtml(row, source = 'home') {
  const model = getScheduleCardModel(row);
  const isPlanned = (row.lessonStatus ?? row.lesson_status) === 'planned';
  const status = isPlanned && source !== 'journal-week' ? '' : `<span class="day-schedule-badge status-${escapeHtml(row.lessonStatus ?? row.lesson_status ?? 'planned')}">${escapeHtml(model.statusLabel)}</span>`;
  const kind = model.kindLabel && (model.kindLabel !== 'Звичайний' || source === 'journal-week')
    ? `<span class="day-schedule-badge kind-badge">${escapeHtml(model.kindLabel)}</span>` : '';
  const workType = source !== 'week' && model.workTypeTitle
    ? `<span class="day-schedule-badge work-type-badge">${escapeHtml(model.workTypeTitle)}</span>` : '';
  const workTypeClass = model.workType === 'independent' ? 'work-type-independent'
    : model.workType === 'control' ? 'work-type-control' : '';
  const override = model.hasDayOverride ? '<span class="day-schedule-badge override-badge">День змінено</span>' : '';
  const outsideSchedule = model.isOutsideSchedule ? '<span class="day-schedule-badge outside-schedule-badge">Поза розкладом</span>' : '';
  const number = model.continuousNumber == null ? '' : `<span class="day-schedule-number">№${escapeHtml(model.continuousNumber)}</span>`;
  const topic = source !== 'week' && (number || model.topicText)
    ? `<p class="day-schedule-topic">${number}${escapeHtml(model.topicText)}</p>` : '';
  const otherTeacher = model.otherTeacherName ? `<span class="day-schedule-other">Заміна за ${escapeHtml(model.otherTeacherName)}</span>` : '';
  const accessibleTitle = model.workTypeTitle ? `${model.title}, ${model.workTypeTitle}` : model.title;
  const tag = row.lessonId ? 'button' : 'article';
  const attrs = row.lessonId
    ? `type="button" data-${source}-lesson="${escapeHtml(row.lessonId)}" data-${source}-journal="${escapeHtml(row.journalId)}" aria-label="Відкрити урок: ${escapeHtml(accessibleTitle)}" title="${escapeHtml(accessibleTitle)}"`
    : `aria-label="${escapeHtml(accessibleTitle)}" title="${escapeHtml(accessibleTitle)}"`;
  const timeParts = model.time.split('–');
  const time = source === 'week' ? '' : `<span class="day-schedule-time">${timeParts.length === 2
    ? timeParts.map((part) => `<span>${escapeHtml(part)}</span>`).join('')
    : escapeHtml(model.time)}</span>`;
  const room = model.roomLabel ? `<span class="day-schedule-room">${escapeHtml(model.roomLabel)}</span>` : '';
  return `<${tag} class="day-schedule-card ${model.isUnnumbered ? 'is-unnumbered' : ''} ${workTypeClass}" ${attrs}>
    ${time}<span class="day-schedule-main">
      <span class="day-schedule-title">${escapeHtml(model.title)}</span>${room}
      ${topic}${otherTeacher}<span class="day-schedule-badges">${status}${outsideSchedule}${kind}${workType}${override}</span>
    </span>${row.lessonId ? '<span class="day-schedule-chevron" aria-hidden="true">›</span>' : ''}
  </${tag}>`;
}

export function getScheduleDisplayModel(row) {
  const item = mapDayScheduleRow(row);
  return {
    time: formatSlotTime(item.startsAt, item.endsAt),
    statusLabel: getScheduleStatusLabel(item.lessonStatus),
    kindLabel: getScheduleKindLabel(item.lessonKind),
    workType: item.lessonWorkType,
    continuousNumber: item.lessonKind === 'regular' ? item.continuousNumber : null,
    isUnnumbered: Boolean(item.lessonId) && (item.lessonKind !== 'regular' || item.continuousNumber == null),
    topic: item.effectiveTopic || item.lessonTopic || '',
    otherTeacherName: item.lessonKind === 'substitution' ? item.lessonOtherTeacherName : '',
    hasDayOverride: Boolean(item.overrideEntryId || item.overrideState),
    isOutsideSchedule: Boolean(item.lessonId) && item.scheduleEntryId == null && item.overrideEntryId == null
  };
}


export function renderDayScheduleSlotsHtml(rows = [], source = 'home') {
  const groups = new Map();
  for (const row of rows) {
    const slot = Number(row.slotNumber ?? row.slot_number);
    if (!Number.isInteger(slot) || slot < 1) continue;
    if (!groups.has(slot)) groups.set(slot, []);
    groups.get(slot).push(row);
  }
  const lastSlot = Math.max(0, ...groups.keys());
  return Array.from({ length: lastSlot }, (_, index) => {
    const slot = index + 1;
    const items = groups.get(slot) ?? [];
    return items.length
      ? items.map((row) => renderScheduleCardHtml(row, source)).join('')
      : `<article class="day-schedule-window" aria-label="Урок ${slot}: вікно"><span>Урок ${slot}</span><strong>вікно</strong></article>`;
  }).join('');
}

export function renderWeekSlotCellsHtml(rows = [], dayIndex = 0, mobileDay = 0, maxSlot = 7) {
  const groups = new Map();
  for (const row of rows) {
    const slot = Number(row.slotNumber ?? row.slot_number);
    if (!Number.isInteger(slot) || slot < 1) continue;
    if (!groups.has(slot)) groups.set(slot, []);
    groups.get(slot).push(row);
  }
  const lastSlot = Math.max(7, Number(maxSlot) || 7, ...groups.keys());
  return Array.from({ length: lastSlot }, (_, index) => {
    const slot = index + 1;
    const items = groups.get(slot) ?? [];
    const body = items.length
      ? items.map((row) => renderScheduleCardHtml(row, 'week')).join('')
      : '<div class="week-window" aria-label="вікно">вікно</div>';
    return `<div class="week-slot-cell ${dayIndex === mobileDay ? '' : 'is-mobile-hidden'}" data-week-day-index="${dayIndex}" data-grid-column="${dayIndex + 2}" data-grid-row="${slot + 1}">${body}</div>`;
  }).join('');
}

export function getVisibleWeekDays(days = []) {
  return days.filter((day, index) => index < 5 || (day.rows ?? []).length > 0);
}

export function resolveWeekMobileDay(dayIndex, visibleDays = [], loaded = false) {
  const selected = Math.max(0, Number(dayIndex) || 0);
  if (!loaded) return selected;
  return Math.min(selected, Math.max(0, visibleDays.length - 1));
}

export function renderWeekMobileNavHtml(days = [], mobileDay = 0) {
  return `<nav class="week-mobile-nav" aria-label="День тижня">${days.map((day, index) =>
    `<button type="button" data-action="week-day" data-day-index="${index}" aria-pressed="${mobileDay === index}">${escapeHtml(day.weekday)}</button>`
  ).join('')}</nav>`;
}

export function renderWeekGridMarkup(days = [], mobileDay = 0) {
  const maxSlot = Math.max(7, ...days.flatMap((day) => (day.rows ?? []).map((row) => Number(row.slotNumber ?? row.slot_number) || 0)));
  const headings = days.map((day, index) =>
    `<div class="week-day-heading ${index === mobileDay ? '' : 'is-mobile-hidden'}" data-week-day-index="${index}" data-grid-column="${index + 2}" data-grid-row="1"><strong>${escapeHtml(day.weekday)}</strong><span>${escapeHtml(day.dayNumber)}</span></div>`
  ).join('');
  const labels = Array.from({ length: maxSlot }, (_, index) =>
    `<div class="week-slot-label" data-grid-column="1" data-grid-row="${index + 2}" aria-label="Урок ${index + 1}">${index + 1}</div>`
  ).join('');
  const cells = days.map((day, index) => {
    if (!(day.rows ?? []).length) {
      return `<div class="week-day-empty ${index === mobileDay ? '' : 'is-mobile-hidden'}" data-week-day-index="${index}" data-grid-column="${index + 2}" data-grid-row="2" data-grid-row-span="${maxSlot}">${escapeHtml(day.emptyLabel || 'Канікули або уроків немає')}</div>`;
    }
    return renderWeekSlotCellsHtml(day.rows, index, mobileDay, maxSlot);
  }).join('');
  return headings + labels + cells;
}
