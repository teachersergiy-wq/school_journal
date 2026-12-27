export function normalizeQuickValue(value) {
  const text = String(value ?? '').trim().toLocaleLowerCase('uk');
  if (text === '') return '';
  if (text === 'н' || text === 'y') return 'н';
  if (/^(?:[1-9]|1[0-2])$/.test(text)) return String(Number(text));
  throw new Error('Введіть оцінку від 1 до 12 або «н».');
}

export function hasOtherJournalMarks(record) {
  if (!record) return false;
  return Boolean((record.assessments ?? []).length || record.homework != null && record.homework !== ''
    || record.hasNotebook != null || record.hasTextbook != null || record.notTakingNotes != null
    || record.boardRefused || record.lateMinutes != null
    || (record.behavior ?? []).length || (record.exits ?? []).length);
}

export async function saveQuickJournalEntry(repo, { journalId, lessonId, studentId, value, today, time = new Date().toTimeString().slice(0, 5) }) {
  const next = normalizeQuickValue(value);
  const { date, number, status, record } = await repo.getQuickJournalRecord(journalId, lessonId, studentId);
  if (!date || date > today || !['planned', 'held'].includes(status)) {
    throw new Error('Майбутній або неактивний урок не можна редагувати.');
  }
  if (date === today && status === 'planned') {
    const [regular, exceptions] = await Promise.all([repo.getBellSlots(date), repo.getBellExceptions(date, date)]);
    const slots = exceptions.find((item) => item.day === date)?.slots ?? regular;
    const start = slots.find((slot) => Number(slot.number) === Number(number))?.startsAt;
    if (!start || time < start.slice(0, 5)) throw new Error('Урок ще не почався або його час не визначено.');
  }
  if (next === 'н') {
    if (record?.isAbsent) return;
    if (hasOtherJournalMarks(record)) throw new Error('У записі вже є оцінки або інші позначки. Відкрийте запис уроку.');
    await repo.saveLessonRecord(lessonId, studentId, { isAbsent: true, assessments: [] });
    return;
  }
  if (next === '') {
    if (record?.isAbsent) {
      if (hasOtherJournalMarks(record)) throw new Error('У записі є інші позначки. Відкрийте запис уроку.');
      await repo.saveLessonRecord(lessonId, studentId, { isAbsent: false, assessments: [] });
    } else if (record?.journalAssessmentId || record?.assessments?.some((item) => item.inJournal)) {
      await repo.clearJournalMark(lessonId, studentId);
    }
    return;
  }
  if (record?.isAbsent) throw new Error('Спочатку зніміть позначку «н».');
  const selected = (record?.assessments ?? []).find((item) => item.id === record?.journalAssessmentId || item.inJournal);
  const grade = Number(next);
  if (selected?.kind === 'current') {
    if (selected.value !== grade) await repo.updateAssessment({ lessonId, studentId, assessmentId: selected.id, value: grade, kind: selected.kind });
    return;
  }
  const created = await repo.createAssessment({ lessonId, studentId, value: grade, kind: 'current' });
  try {
    await repo.setJournalMark(created.id);
  } catch (error) {
    try { await repo.deleteAssessment({ lessonId, studentId, assessmentId: created.id }); }
    catch { throw new Error('Не вдалося обрати оцінку. Перевірте запис уроку: нова оцінка могла залишитися в ньому.'); }
    throw error;
  }
}

export function createQuickJournalQueue() {
  let tail = Promise.resolve(), pending = 0;
  return {
    enqueue(work) {
      pending++;
      const result = tail.then(work);
      tail = result.catch(() => {}).finally(() => { pending--; });
      return result;
    },
    get pending() { return pending; },
    whenIdle() { return tail; }
  };
}
