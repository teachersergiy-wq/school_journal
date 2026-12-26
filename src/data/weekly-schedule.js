const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateScheduleRange(from, to) {
  const start = String(from ?? ''), end = String(to ?? '');
  if (!DATE_RE.test(start) || !DATE_RE.test(end) || start > end) throw new Error('Перевірте дати дії розкладу.');
  const startDate = new Date(start + 'T00:00:00Z');
  const endDate = new Date(end + 'T00:00:00Z');
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) ||
      startDate.toISOString().slice(0, 10) !== start || endDate.toISOString().slice(0, 10) !== end) {
    throw new Error('Перевірте дати дії розкладу.');
  }
  return { from: start, to: end };
}

export function validateWeeklyScheduleEntries(input = [], journals = []) {
  if (!Array.isArray(input)) throw new Error('Розклад має бути списком уроків.');
  const knownJournals = new Map(journals.map((journal) => [String(journal.id), journal]));
  const cells = new Set(), classes = new Set();
  const entries = input.map((value) => {
    const weekday = Number(value.weekday);
    const slotNumber = Number(value.slotNumber ?? value.slot_number);
    const journalId = String(value.journalId ?? value.journal_id ?? '');
    const room = String(value.room ?? '').trim();
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) throw new Error('День тижня має бути від 1 до 7.');
    if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > 10) throw new Error('Номер уроку має бути від 1 до 10.');
    if (!journalId) throw new Error('Для кожного запису оберіть журнал.');
    if (knownJournals.size && !knownJournals.has(journalId)) throw new Error('Один із журналів більше недоступний.');
    if (room.length > 80) throw new Error('Назва кабінету має містити до 80 символів.');
    const cellKey = weekday + ':' + slotNumber;
    if (cells.has(cellKey)) throw new Error('У цьому дні й номері уроку вже є запис.');
    cells.add(cellKey);
    const journal = knownJournals.get(journalId);
    if (journal?.classId) {
      const classKey = weekday + ':' + slotNumber + ':' + journal.classId;
      if (classes.has(classKey)) throw new Error('У класі вже заплановано урок у цей день і слот.');
      classes.add(classKey);
    }
    return { weekday, slotNumber, journalId, room: room || null };
  });
  return entries.sort((a, b) => a.weekday - b.weekday || a.slotNumber - b.slotNumber);
}

export function mapWeeklyScheduleRow(row = {}) {
  return {
    id: row.id ?? null,
    weekday: Number(row.weekday),
    slotNumber: Number(row.slot_number ?? row.slotNumber),
    journalId: row.journal_id ?? row.journalId ?? '',
    room: row.room ?? '',
    validFrom: row.valid_from ?? row.validFrom ?? null,
    validTo: row.valid_to ?? row.validTo ?? null
  };
}

export function countLessonsPerJournal(entries = [], journals = []) {
  const counts = new Map(journals.map((journal) => [journal.id, 0]));
  for (const entry of entries) {
    const id = entry.journalId ?? entry.journal_id;
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return journals.map((journal) => ({ journalId: journal.id, className: journal.className, subject: journal.subject, lessonsPerWeek: counts.get(journal.id) ?? 0 }));
}

export function buildWeeklyReadiness({ entries = [], preview = [], planCounts = {}, calendarDays = [], bells = [] }) {
  const warnings = [];
  if (!entries.some((entry) => entry.weekday <= 5)) warnings.push('Для семестру ще не задано тижневий розклад.');
  if (!bells.length) warnings.push('Для цього навчального року не задано дзвінки.');
  if (!calendarDays.length) warnings.push('Для семестру не внесено неробочі дні.');
  for (const row of preview) {
    const topicCount = Number(planCounts[row.journalId] ?? 0);
    const lessonCount = Number(row.toCreate ?? 0) + Number(row.alreadyExist ?? 0);
    if (topicCount < lessonCount) warnings.push(`${row.classGrade}-${row.classLetter} · ${row.subjectName}: тем (${topicCount}) менше, ніж уроків (${lessonCount}).`);
    if (topicCount > lessonCount) warnings.push(`${row.classGrade}-${row.classLetter} · ${row.subjectName}: тем (${topicCount}) більше, ніж уроків (${lessonCount}).`);
  }
  return { warnings, lessonCount: preview.reduce((total, row) => total + Number(row.toCreate ?? 0), 0) };
}

export function validateEffectiveDate(term, from) {
  const value = String(from ?? '');
  validateScheduleRange(value, value);
  const start = String(term?.startsOn ?? '');
  const end = String(term?.endsOn ?? '');
  if (!start || !end || value < start || value > end) {
    throw new Error('Дата «Діє з» має бути в межах обраного семестру.');
  }
  return value;
}

export function getScheduleChangeDates(entries = [], from, to) {
  const changes = new Set();
  for (const entry of entries) {
    const starts = String(entry.validFrom ?? entry.valid_from ?? '');
    const ends = String(entry.validTo ?? entry.valid_to ?? '');
    if (starts > from && starts <= to) changes.add(starts + ' — початок версії');
    if (ends && ends >= from && ends <= to) changes.add(ends + ' — останній день версії');
  }
  return [...changes].sort((a, b) => a.localeCompare(b, 'uk'));
}
