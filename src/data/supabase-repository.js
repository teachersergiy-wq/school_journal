import { resolveLessonWorkType } from './lesson-work-type.js';
import { lessonWindowHasMarks } from './lesson-marks.js';
import { mapSummaryMark, summaryKey } from './term-columns.js';
import { validateTopicGrade } from './topic-columns.js';
import { hasTopicMark, mapTopicMark, normalizeTopicMark, topicMarkRow, topicRanges, topicWindowRecord, validateControlWeight } from './topic-columns.js';
import { normalizeStudentName, validateClass, validateSubjectName } from './setup.js';
import { createSupabaseClient } from './supabase-client.js';
import { buildJournalGrid } from './journal-grid-model.js';
import { deriveReplacementPeriods } from './replacements.js';
import { mapDayScheduleRows, mapWeekScheduleRows } from './schedule.js';
import { mapWeeklyScheduleRow, validateScheduleRange, validateWeeklyScheduleEntries } from './weekly-schedule.js';
import { expandCalendarRange, mapBellSlotRow, mapCalendarDayRow, mapTermRow, validateBellSlots, validateTerm } from './academic-settings.js';

const relation = (value) => Array.isArray(value) ? value[0] ?? null : value ?? null;
const toArray = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};
const mapWindowStudent = (row) => {
  const assessments = toArray(row.assessments).map((assessment) => ({
    id: assessment.id, value: Number(assessment.value), kind: String(assessment.kind),
    inJournal: Boolean(assessment.in_journal) || Boolean(assessment.id && assessment.id === row.journal_assessment_id)
  }));
  const hasRecord = Boolean(row.record_id) || assessments.length > 0 || Boolean(row.journal_assessment_id);
  const record = hasRecord ? {
    id: row.record_id ?? null, isAbsent: Boolean(row.is_absent), homework: row.homework,
    hasNotebook: row.has_notebook, hasTextbook: row.has_textbook, notTakingNotes: row.not_taking_notes,
    boardRefused: row.board_refused, lateMinutes: row.late_minutes,
    behavior: toArray(row.behavior_codes), exits: toArray(row.exit_reasons).map((reason) => ({ reason })),
    assessments, journalAssessmentId: row.journal_assessment_id ?? null,
    journalValue: row.journal_value ?? null, journalKind: row.journal_kind ?? null
  } : null;
  return { id: row.student_id, fullName: row.full_name, isActive: row.is_active, record };
};
const validateLesson = ({ date, number, topic, kind = 'regular' }) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? '')) || !Number.isInteger(Number(number)) || Number(number) < 1 || Number(number) > 10) {
    throw new Error('Вкажіть дату й номер уроку від 1 до 10.');
  }
  if (kind === 'extra' && !String(topic ?? '').trim()) throw new Error('extra_topic_required');
  if (kind !== 'regular' && !String(topic ?? '').trim()) throw new Error('Вкажіть тему уроку.');
};

export class SupabaseJournalRepository {
  constructor(config = {}, client = null) {
    this.config = config;
    this.mode = 'supabase';
    this._bellSlotsByTerm = new Map();
    this.client = client ?? createSupabaseClient({
      url: config.supabaseUrl,
      anonKey: config.supabaseAnonKey
    });
  }

  async signIn(email, password) {
    return this.client.signIn(email, password);
  }

  async restoreSession() {
    return this.client.restoreSession();
  }

  async signOut() {
    return this.client.signOut();
  }

  async getQuickJournalRecord(journalId, lessonId, studentId) {
    const rows = await this.client.get('v_lesson_window', {
      select: 'lesson_date,lesson_number,lesson_status,student_id,full_name,is_active,record_id,is_absent,homework,has_notebook,has_textbook,not_taking_notes,board_refused,late_minutes,behavior_codes,exit_reasons,assessments,journal_assessment_id,journal_value,journal_kind',
      journal_id: 'eq.' + journalId, lesson_id: 'eq.' + lessonId, student_id: 'eq.' + studentId
    });
    const row = rows?.[0];
    if (!row || row.is_active === false) throw new Error('Учня або урок не знайдено.');
    return { date: row.lesson_date, number: Number(row.lesson_number), status: row.lesson_status, record: mapWindowStudent(row).record };
  }

  async saveLessonRecord(lessonId, studentId, values, behaviorMarks = []) {
    if (values.isAbsent && (values.assessments ?? []).length) {
      throw new Error('Спершу видаліть оцінки, потім позначайте учня відсутнім.');
    }
    if (values.boardRefused && (values.assessments ?? []).some((assessment) => assessment.kind === 'board')) {
      throw new Error('Спочатку видаліть оцінку за дошку, а потім позначайте відмову.');
    }
    const absent = Boolean(values.isAbsent);
    const idsByCode = new Map(behaviorMarks.map((mark) => [mark.id, mark.uuid ?? mark.id]));
    const params = {
      p_lesson_id: lessonId,
      p_student_id: studentId,
      p_is_absent: absent,
      p_homework: absent ? null : values.homework || null,
      p_has_notebook: absent ? null : values.hasNotebook,
      p_has_textbook: absent ? null : values.hasTextbook,
      p_not_taking_notes: absent ? null : values.notTakingNotes,
      p_board_refused: absent ? false : Boolean(values.boardRefused),
      p_late_minutes: absent || values.lateMinutes === '' || values.lateMinutes == null ? null : Number(values.lateMinutes),
      p_behavior_mark_ids: absent ? [] : (values.behavior ?? []).map((code) => idsByCode.get(code)).filter(Boolean),
      p_exit_reasons: absent ? [] : (values.exits ?? [])
    };
    try {
      return await this.client.rpc('save_lesson_record', params);
    } catch (error) {
      if (error?.boardConflict) throw new Error('Спочатку видаліть оцінку за дошку, а потім позначайте відмову.');
      throw new Error('Не вдалося зберегти позначки учня. Перевірте доступ і повторіть спробу.');
    }
  }

  async createAssessment({ lessonId, studentId, value, kind, boardRefused = false, isAbsent = false }) {
    if (isAbsent) throw new Error('Для відсутнього учня спочатку зніміть позначку «н».');
    if (boardRefused && kind === 'board') throw new Error('Спочатку зніміть відмову біля дошки, потім додайте оцінку за дошку.');
    if (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 12) throw new Error('Оцінка має бути від 1 до 12.');
    try {
      const rows = await this.client.insert('assessments', {
        lesson_id: lessonId, student_id: studentId, value: Number(value), kind
      });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Не вдалося зберегти оцінку.');
      return { id: row.id, value: Number(row.value), kind: String(row.kind) };
    } catch (error) {
      if (error?.boardConflict) throw new Error('Спочатку зніміть відмову біля дошки, потім додайте оцінку за дошку.');
      if (error?.message?.startsWith('Оцінка має') || error?.message?.startsWith('Не вдалося')) throw error;
      throw new Error('Не вдалося додати оцінку. Перевірте доступ і повторіть спробу.');
    }
  }

  async updateAssessment({ lessonId, studentId, assessmentId, value, kind, boardRefused = false, isAbsent = false }) {
    if (isAbsent) throw new Error('Для відсутнього учня спочатку зніміть позначку «н».');
    if (boardRefused && kind === 'board') throw new Error('Спочатку зніміть відмову біля дошки, потім додайте оцінку за дошку.');
    if (!Number.isInteger(Number(value)) || Number(value) < 1 || Number(value) > 12) throw new Error('Оцінка має бути від 1 до 12.');
    try {
      const rows = await this.client.patch('assessments', {
        id: 'eq.' + assessmentId, lesson_id: 'eq.' + lessonId, student_id: 'eq.' + studentId
      }, { value: Number(value), kind });
      if (Array.isArray(rows) && rows.length === 0) throw new Error('Оцінку не знайдено.');
    } catch (error) {
      if (error?.boardConflict) throw new Error('Спочатку зніміть відмову біля дошки, потім додайте оцінку за дошку.');
      if (error?.message?.startsWith('Оцінку не знайдено')) throw error;
      throw new Error('Не вдалося змінити оцінку. Перевірте доступ і повторіть спробу.');
    }
  }

  async deleteAssessment({ lessonId, studentId, assessmentId }) {
    try {
      const rows = await this.client.delete('assessments', {
        id: 'eq.' + assessmentId, lesson_id: 'eq.' + lessonId, student_id: 'eq.' + studentId
      });
      if (Array.isArray(rows) && rows.length === 0) throw new Error('Оцінку не знайдено.');
    } catch {
      throw new Error('Не вдалося видалити оцінку. Перевірте доступ і повторіть спробу.');
    }
  }

  async setJournalMark(assessmentId) {
    try {
      return await this.client.rpc('set_journal_mark', { p_assessment_id: assessmentId });
    } catch {
      throw new Error('Не вдалося обрати оцінку для клітинки журналу. Перевірте доступ і повторіть спробу.');
    }
  }

  async clearJournalMark(lessonId, studentId) {
    try {
      return await this.client.rpc('clear_journal_mark', {
        p_lesson_id: lessonId, p_student_id: studentId
      });
    } catch {
      throw new Error('Не вдалося очистити клітинку журналу. Перевірте доступ і повторіть спробу.');
    }
  }

  async getSchoolYears() {
    const terms = await this.client.get('terms', { select: 'starts_on,ends_on', order: 'starts_on.asc' });
    const years = [...new Set((terms ?? []).map((term) => { const date = String(term.starts_on ?? ''); const year = Number(date.slice(0, 4)); const month = Number(date.slice(5, 7)); return Number.isFinite(year) && month < 8 ? year - 1 : year; }).filter(Number.isFinite))];
    return years.map((year) => ({ year, label: year + '–' + (year + 1) }));
  }
  async getClasses() {
    const rows = await this.client.get('classes', { select: 'id,grade,letter,school_year', order: 'school_year.desc,grade.asc,letter.asc' });
    return (rows ?? []).map((row) => ({ id: row.id, grade: Number(row.grade), letter: row.letter ?? '', schoolYear: Number(row.school_year) }));
  }
  async createClass(values) {
    const item = validateClass(values);
    const all = await this.getClasses();
    if (all.some((row) => row.grade === item.grade && row.letter === item.letter && row.schoolYear === item.schoolYear)) throw new Error('Такий клас у цьому навчальному році вже існує.');
    try {
      const rows = await this.client.insert('classes', { grade: item.grade, letter: item.letter, school_year: item.schoolYear });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Не вдалося створити клас.');
      return { id: row.id, grade: Number(row.grade), letter: row.letter ?? '', schoolYear: Number(row.school_year) };
    } catch (error) { if (error?.message?.startsWith('Не вдалося')) throw error; throw new Error('Не вдалося створити клас. Перевірте доступ і повторіть спробу.'); }
  }
  async updateClass(id, values) {
    const item = validateClass(values);
    const all = await this.getClasses();
    if (all.some((row) => row.id !== id && row.grade === item.grade && row.letter === item.letter && row.schoolYear === item.schoolYear)) throw new Error('Такий клас у цьому навчальному році вже існує.');
    try {
      const rows = await this.client.patch('classes', { id: 'eq.' + id }, { grade: item.grade, letter: item.letter, school_year: item.schoolYear });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Клас не знайдено.');
      return { id: row.id, grade: Number(row.grade), letter: row.letter ?? '', schoolYear: Number(row.school_year) };
    } catch (error) { if (error?.message?.startsWith('Клас не знайдено')) throw error; throw new Error('Не вдалося змінити клас. Перевірте доступ і повторіть спробу.'); }
  }
  async getStudents(classId, includeInactive = true) {
    const rows = await this.client.get('students', { select: 'id,class_id,full_name,is_active', class_id: 'eq.' + classId, ...(includeInactive ? {} : { is_active: 'eq.true' }), order: 'full_name.asc' });
    return (rows ?? []).map((row) => ({ id: row.id, classId: row.class_id, fullName: row.full_name, isActive: Boolean(row.is_active) }));
  }
  async createStudents(classId, names) {
    const clean = names.map(normalizeStudentName);
    if (!clean.length || clean.some((name) => !name || name.length > 160)) throw new Error('Перевірте список учнів.');
    const seen = new Set();
    for (const name of clean) {
      const key = name.toLocaleLowerCase('uk');
      if (seen.has(key)) throw new Error('Список містить повторні ПІП.');
      seen.add(key);
    }
    const existing = await this.getStudents(classId);
    if (existing.some((row) => seen.has(row.fullName.toLocaleLowerCase('uk')))) throw new Error('Учень із таким ПІП уже є в класі.');
    try {
      const rows = await this.client.insert('students', clean.map((full_name) => ({ class_id: classId, full_name, is_active: true })));
      return (rows ?? []).map((row) => ({ id: row.id, classId: row.class_id, fullName: row.full_name, isActive: Boolean(row.is_active) }));
    } catch { throw new Error('Не вдалося додати учнів. Перевірте доступ і повторіть спробу.'); }
  }
  async updateStudent(id, fullName) {
    const name = normalizeStudentName(fullName);
    if (!name || name.length > 160) throw new Error('Введіть коректний ПІП (до 160 символів).');
    try {
      const rows = await this.client.patch('students', { id: 'eq.' + id }, { full_name: name });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Учня не знайдено.');
      return { id: row.id, classId: row.class_id, fullName: row.full_name, isActive: Boolean(row.is_active) };
    } catch (error) { if (error?.message?.startsWith('Учня не знайдено')) throw error; throw new Error('Не вдалося змінити ПІП. Перевірте доступ і повторіть спробу.'); }
  }
  async deactivateStudent(id) {
    try {
      const rows = await this.client.patch('students', { id: 'eq.' + id }, { is_active: false });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Учня не знайдено.');
      return { id: row.id, classId: row.class_id, fullName: row.full_name, isActive: false };
    } catch (error) { if (error?.message?.startsWith('Учня не знайдено')) throw error; throw new Error('Не вдалося деактивувати учня. Перевірте доступ і повторіть спробу.'); }
  }
  async getSubjects() {
    const rows = await this.client.get('subjects', { select: 'id,name', order: 'name.asc' });
    return (rows ?? []).map((row) => ({ id: row.id, name: row.name }));
  }
  async createSubject(value) {
    const name = validateSubjectName(value);
    const all = await this.getSubjects();
    if (all.some((row) => row.name.toLocaleLowerCase('uk') === name.toLocaleLowerCase('uk'))) throw new Error('Предмет із такою назвою вже існує.');
    try {
      const rows = await this.client.insert('subjects', { name });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Не вдалося створити предмет.');
      return { id: row.id, name: row.name };
    } catch { throw new Error('Не вдалося створити предмет. Перевірте доступ і повторіть спробу.'); }
  }
  async createJournal(classId, subjectId) {
    const user = await this.client.restoreSession();
    if (!user?.id) throw new Error('Увійдіть, щоб створити журнал.');
    const existing = await this.client.get('journals', { select: 'id', class_id: 'eq.' + classId, subject_id: 'eq.' + subjectId, teacher_id: 'eq.' + user.id });
    if ((existing ?? []).length) throw new Error('Журнал для цього класу й предмета вже існує.');
    try {
      const rows = await this.client.insert('journals', { class_id: classId, subject_id: subjectId, teacher_id: user.id });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Не вдалося створити журнал.');
      return { id: row.id, classId: row.class_id, subjectId: row.subject_id };
    } catch { throw new Error('Не вдалося створити журнал. Перевірте доступ і повторіть спробу.'); }
  }

  async getJournals() {
    const [rows, studentRows] = await Promise.all([
      this.client.get('journals', {
        select: 'id,class_id,subject_id,classes(grade,letter,school_year),subjects(name)'
      }),
      this.client.get('students', {
        select: 'class_id',
        is_active: 'eq.true'
      })
    ]);
    const counts = new Map();
    for (const student of studentRows ?? []) {
      counts.set(student.class_id, (counts.get(student.class_id) ?? 0) + 1);
    }
    return (rows ?? []).map((row) => {
      const klass = relation(row.classes);
      const subject = relation(row.subjects);
      const className = klass
        ? String(klass.grade) + (klass.letter ? '-' + klass.letter : '')
        : '';
      return {
        id: row.id,
        classId: row.class_id,
        subjectId: row.subject_id,
        subject: subject?.name ?? '',
        className,
        schoolYear: klass?.school_year ?? null,
        studentsCount: counts.get(row.class_id) ?? 0
      };
    });
  }

  async syncHeldLessons(journalId) {
    try {
      await this.client.rpc('sync_held_lessons', { p_journal_id: journalId ?? null });
    } catch {
      // A failed best-effort sync must never block opening the journal.
    }
  }


  async getReplacementPeriods(day) {
    try {
      const terms = await this.client.get('terms', {
        select: 'starts_on,ends_on',
        order: 'starts_on.asc'
      });
      return deriveReplacementPeriods(terms ?? [], day);
    } catch {
      return deriveReplacementPeriods([], day);
    }
  }

  async getReplacementReport(tab, from, to) {
    const rpc = tab === 'replaced' ? 'get_lessons_replaced' : 'get_substitutions_made';
    try {
      const rows = await this.client.rpc(rpc, { p_from: from, p_to: to });
      return (rows ?? []).map((row) => ({
        lessonId: row.lesson_id,
        journalId: row.journal_id,
        date: row.lesson_date,
        slotNumber: Number(row.slot_number),
        startsAt: row.starts_at ?? null,
        endsAt: row.ends_at ?? null,
        classGrade: row.class_grade == null ? null : Number(row.class_grade),
        classLetter: row.class_letter ?? '',
        subjectName: row.subject_name ?? '',
        topic: row.topic ?? '',
        otherTeacherName: row.other_teacher_name ?? '',
        status: row.status,
        note: row.note ?? ''
      }));
    } catch {
      throw new Error('Не вдалося завантажити звіт замін. Перевірте доступ і повторіть спробу.');
    }
  }

  async setLessonReplaced(lessonId, otherTeacherName = '', note = '') {
    try {
      await this.client.rpc('set_lesson_replaced', {
        p_lesson_id: lessonId,
        p_other_teacher_name: String(otherTeacherName ?? '').trim() || null,
        p_note: note == null ? null : String(note).trim()
      });
      return { id: lessonId, status: 'replaced' };
    } catch (error) {
      if (String(error?.message ?? '').includes('lesson_not_replaceable')) {
        throw new Error('Замінити можна лише звичайний (плановий) урок.');
      }
      throw new Error('Не вдалося позначити урок як замінений. Перевірте доступ і повторіть спробу.');
    }
  }

  async addSubstitutionLesson({ classId, subjectId, date, number, topic, otherTeacherName, note = '' }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? '')) || !Number.isInteger(Number(number)) || Number(number) < 1 || Number(number) > 10) {
      throw new Error('Вкажіть дату й урок за розкладом від 1 до 10.');
    }
    if (!String(topic ?? '').trim()) throw new Error('Введіть тему заміни.');
    const teacher = String(otherTeacherName ?? '').trim();
    if (!teacher || teacher.length > 120) throw new Error('Укажіть ПІП учителя, якого замінюєте (до 120 символів).');
    try {
      const lessonId = await this.client.rpc('add_substitution_lesson', {
        p_class_id: classId,
        p_subject_id: subjectId,
        p_date: date,
        p_slot: Number(number),
        p_topic: String(topic).trim(),
        p_other_teacher_name: teacher,
        p_note: String(note ?? '').trim() || null
      });
      return { id: lessonId };
    } catch (error) {
      if (String(error?.message ?? '').includes('journal_not_allowed')) {
        throw new Error('Немає дозволу створити журнал для цього класу й предмета.');
      }
      if (error?.code === '23505') {
        throw new Error('У цьому журналі вже є урок на цю дату в цей час за розкладом.');
      }
      throw new Error('Не вдалося додати заміну. Перевірте дані та права доступу.');
    }
  }

  async getKnownTeacherNames() {
    try {
      const rows = await this.client.get('lessons', {
        select: 'other_teacher_name',
        other_teacher_name: 'not.is.null',
        order: 'other_teacher_name.asc'
      });
      return [...new Set((rows ?? []).map((row) => String(row.other_teacher_name ?? '').trim()).filter(Boolean))];
    } catch {
      return [];
    }
  }

  async getBellSlotsForDates(days = []) {
    const dates = [...new Set((days ?? []).filter(Boolean))];
    const fallback = () => Array.from({ length: 10 }, (_, index) => ({ number: index + 1, startsAt: null, endsAt: null }));
    const result = new Map();
    if (!dates.length) return result;
    try {
      const minDate = [...dates].sort()[0], maxDate = [...dates].sort().at(-1);
      const terms = await this.client.get('terms', {
        select: 'id,starts_on,ends_on',
        starts_on: 'lte.' + maxDate,
        ends_on: 'gte.' + minDate,
        order: 'starts_on.asc'
      });
      const termIds = (terms ?? []).map((term) => term.id);
      const rows = termIds.length ? await this.client.get('bell_slots', {
        select: 'term_id,slot_number,starts_at,ends_at',
        term_id: 'in.(' + termIds.join(',') + ')',
        order: 'slot_number.asc'
      }) : [];
      const byTerm = new Map();
      for (const row of rows ?? []) {
        if (!byTerm.has(row.term_id)) byTerm.set(row.term_id, []);
        byTerm.get(row.term_id).push({ number: Number(row.slot_number), startsAt: row.starts_at, endsAt: row.ends_at });
      }
      for (const day of dates) {
        const term = (terms ?? []).find((item) => item.starts_on <= day && item.ends_on >= day);
        const slots = term ? byTerm.get(term.id) : null;
        result.set(day, slots?.length ? slots : fallback());
      }
    } catch {
      for (const day of dates) result.set(day, fallback());
    }
    return result;
  }

  async getDaySchedule(day, teacherId = null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day ?? ''))) throw new Error('Некоректна дата розкладу.');
    await this.syncHeldLessons(null);
    try {
      const rows = await this.client.rpc('get_day_schedule', { p_day: day, p_teacher_id: teacherId });
      return mapDayScheduleRows(rows ?? []);
    } catch {
      throw new Error('Не вдалося завантажити розклад на день. Перевірте доступ і повторіть спробу.');
    }
  }

  async getWeekSchedule(weekStart, teacherId = null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(weekStart ?? ''))) throw new Error('Некоректна дата тижня.');
    await this.syncHeldLessons(null);
    try {
      const rows = await this.client.rpc('get_week_schedule', { p_week_start: weekStart, p_teacher_id: teacherId });
      return mapWeekScheduleRows(rows ?? []);
    } catch {
      throw new Error('Не вдалося завантажити розклад на тиждень. Перевірте доступ і повторіть спробу.');
    }
  }

  async getWeeklyScheduleForDate(day) {
    try { validateScheduleRange(day, day); } catch { throw new Error('Некоректна дата розкладу.'); }
    try {
      const rows = await this.client.get('schedule_entries', {
        select: 'id,weekday,slot_number,journal_id,room,valid_from,valid_to',
        valid_from: 'lte.' + day,
        or: '(valid_to.is.null,valid_to.gte.' + day + ')',
        order: 'weekday.asc,slot_number.asc'
      });
      return (rows ?? []).map(mapWeeklyScheduleRow);
    } catch {
      throw new Error('Не вдалося завантажити тижневий розклад. Перевірте доступ і повторіть спробу.');
    }
  }

  async getWeeklyScheduleInRange(from, to) {
    const range = validateScheduleRange(from, to);
    try {
      const rows = await this.client.get('schedule_entries', {
        select: 'id,weekday,slot_number,journal_id,room,valid_from,valid_to',
        valid_from: 'lte.' + range.to,
        or: '(valid_to.is.null,valid_to.gte.' + range.from + ')',
        order: 'valid_from.asc,weekday.asc,slot_number.asc'
      });
      return (rows ?? []).map(mapWeeklyScheduleRow);
    } catch {
      throw new Error('Не вдалося перевірити записи розкладу в межах семестру.');
    }
  }

  async setWeeklySchedule(from, to, input) {
    const range = validateScheduleRange(from, to);
    const entries = validateWeeklyScheduleEntries(input);
    try {
      return await this.client.rpc('set_weekly_schedule', {
        p_from: range.from, p_to: range.to,
        p_entries: entries.map((entry) => ({
          weekday: entry.weekday, slot_number: entry.slotNumber,
          journal_id: entry.journalId, ...(entry.room ? { room: entry.room } : {})
        }))
      });
    } catch (error) {
      if (error?.code === '23P01') throw new Error('Дати розкладу перетинаються з іншим записом цього вчителя.');
      if (error?.code === '23505') throw new Error('У цьому класі вже є інший урок у вибраному слоті.');
      throw new Error(error?.message || 'Не вдалося зберегти тижневий розклад. Перевірте доступ і повторіть спробу.');
    }
  }

  async getLessonPlanCounts(termId) {
    if (!termId) throw new Error('Оберіть семестр.');
    const rows = await this.client.get('lesson_plan_items', {
      select: 'journal_id', term_id: 'eq.' + termId
    });
    const counts = {};
    for (const row of rows ?? []) counts[row.journal_id] = (counts[row.journal_id] ?? 0) + 1;
    return counts;
  }

  async getBellSlots(day) {
    const schedules = await this.getBellSlotsForDates([day]);
    return schedules.get(day) ?? Array.from({ length: 10 }, (_, index) => ({ number: index + 1, startsAt: null, endsAt: null }));
  }

  async getJournalSequence(journalId, termId = null) {
    await this.syncHeldLessons(journalId);
    const [sequenceRows, terms, planRows, lessonRows] = await Promise.all([
      this.client.rpc('get_journal_sequence', { p_journal_id: journalId, p_term_id: null }),
      this.client.get('terms', { select: 'id,name,starts_on,ends_on', order: 'starts_on.asc' }),
      this.client.get('lesson_plan_items', { select: 'id,term_id,position,topic,work_type', journal_id: 'eq.' + journalId, order: 'term_id.asc,position.asc' }),
      this.client.get('lessons', { select: 'id,other_teacher_name,plan_item_id', journal_id: 'eq.' + journalId })
    ]);
    const dates = [...new Set((sequenceRows ?? []).map((row) => row.lesson_date))];
    const slotsByDate = await this.getBellSlotsForDates(dates);
    const teachers = new Map((lessonRows ?? []).map((row) => [row.id, row.other_teacher_name ?? '']));
    const planTypes = new Map((planRows ?? []).map((row) => [row.id, row.work_type]));
    const lessons = (sequenceRows ?? []).map((row) => {
      const slot = (slotsByDate.get(row.lesson_date) ?? []).find((item) => item.number === Number(row.slot_number));
      return {
        id: row.lesson_id,
        date: row.lesson_date,
        number: Number(row.slot_number),
        continuousNumber: row.continuous_number == null ? null : Number(row.continuous_number),
        startsAt: row.starts_at ?? slot?.startsAt ?? null,
        endsAt: slot?.endsAt ?? null,
        topic: row.topic ?? '',
        effectiveTopic: row.effective_topic ?? '',
        status: row.status ?? 'planned',
        kind: row.kind ?? 'regular',
        ...resolveLessonWorkType(row.work_type, planTypes.get(row.plan_item_id)),
        planItemId: row.plan_item_id ?? null,
        planPosition: row.plan_position == null ? null : Number(row.plan_position),
        otherTeacherName: teachers.get(row.lesson_id) ?? ''
      };
    });
    const allTerms = (terms ?? []).map((term) => ({
      id: term.id, name: term.name, startsOn: term.starts_on, endsOn: term.ends_on
    }));
    const selected = allTerms.find((term) => term.id === termId);
    const filteredLessons = selected
      ? lessons.filter((lesson) => lesson.date >= selected.startsOn && lesson.date <= selected.endsOn)
      : lessons;
    const usedPlanItems = new Set((lessonRows ?? []).map((lesson) => lesson.plan_item_id).filter(Boolean));
    const planItems = (planRows ?? []).map((item) => ({
      id: item.id, termId: item.term_id, position: Number(item.position), topic: item.topic ?? '',
      workType: item.work_type ?? null, inUse: usedPlanItems.has(item.id)
    })).filter((item) => !selected || item.termId === selected.id);
    return { lessons: filteredLessons, terms: allTerms, planItems };
  }

  async saveLessonPlan(journalId, termId, items) {
    if (!journalId || !termId || !Array.isArray(items)) throw new Error('Оберіть семестр і перевірте список тем.');
    const payload = items.map((item) => ({
      ...(item.id ? { id: item.id } : {}),
      topic: String(item.topic ?? '').trim(),
      work_type: item.workType ?? null
    }));
    if (payload.some((item) => !item.topic)) throw new Error('Заповніть тему кожного пункту плану.');
    try {
      await this.client.rpc('save_lesson_plan', { p_journal_id: journalId, p_term_id: termId, p_items: payload });
      return { saved: payload.length };
    } catch (error) {
      if (String(error?.message ?? '').includes('plan_item_in_use') || error?.code === 'plan_item_in_use') {
        const friendly = new Error('Цю тему вже використано в уроці. Залиште її в плані; за потреби змініть лише текст або тип роботи.');
        friendly.code = 'plan_item_in_use';
        throw friendly;
      }
      throw new Error('Не вдалося зберегти план уроків. Перевірте дані й права доступу.');
    }
  }

  async previewGenerateLessons(termId) {
    if (!termId) throw new Error('Оберіть семестр для формування уроків.');
    const rows = await this.client.rpc('generate_lessons_preview', { p_term_id: termId });
    return (rows ?? []).map((row) => ({
      journalId: row.journal_id,
      classGrade: row.class_grade == null ? null : Number(row.class_grade),
      classLetter: row.class_letter ?? '',
      subjectName: row.subject_name ?? '',
      toCreate: Number(row.to_create ?? 0),
      alreadyExist: Number(row.already_exist ?? 0),
      skippedCalendar: Number(row.skipped_calendar ?? 0),
      toRemove: Number(row.to_remove ?? 0),
      keptWithData: Number(row.kept_with_data ?? 0)
    }));
  }

  async generateLessons(termId) {
    if (!termId) throw new Error('Оберіть семестр для формування уроків.');
    const rows = await this.client.rpc('generate_lessons', { p_term_id: termId });
    const result = Array.isArray(rows) ? (rows[0] ?? {}) : (rows ?? {});
    return {
      created: Number(result.created ?? 0),
      skippedExists: Number(result.skipped_exists ?? 0),
      skippedCalendar: Number(result.skipped_calendar ?? 0),
      removed: Number(result.removed ?? 0),
      keptWithData: Number(result.kept_with_data ?? 0)
    };
  }

  async getLessons(journalId, includeInactive = false) {
    await this.syncHeldLessons(journalId);
    const [rows, numberRows, sequence, planRows] = await Promise.all([
      this.client.get('lessons', {
        select: 'id,lesson_date,lesson_number,topic,status,kind,work_type,note,other_teacher_name,homework_text',
        journal_id: 'eq.' + journalId,
        order: 'lesson_date.desc,lesson_number.desc'
      }),
      this.client.get('v_lesson_numbers', {
        select: 'lesson_id,continuous_number',
        journal_id: 'eq.' + journalId
      }),
      this.client.rpc('get_journal_sequence', { p_journal_id: journalId, p_term_id: null }),
      this.client.get('lesson_plan_items', { select: 'id,work_type', journal_id: 'eq.' + journalId })
    ]);
    const planTypes = new Map((planRows ?? []).map((row) => [row.id, row.work_type]));
    const numbers = new Map((numberRows ?? []).map((row) => [row.lesson_id, row.continuous_number]));
    const topics = new Map((sequence ?? []).map((row) => [row.lesson_id, row]));
    return (rows ?? []).filter((row) => includeInactive || ['planned', 'held'].includes(row.status ?? 'planned')).map((row) => {
      const seq = topics.get(row.id);
      const number = numbers.get(row.id);
      return {
        id: row.id,
        date: row.lesson_date,
        number: Number(row.lesson_number),
        continuousNumber: number == null ? null : Number(number),
        topic: row.topic ?? '',
        effectiveTopic: seq?.effective_topic ?? row.topic ?? '',
        status: row.status ?? 'planned',
        kind: row.kind ?? 'regular',
        ...resolveLessonWorkType(row.work_type, planTypes.get(seq?.plan_item_id)),
        planItemId: seq?.plan_item_id ?? null,
        note: row.note ?? '',
        otherTeacherName: row.other_teacher_name ?? '',
        homeworkText: row.homework_text ?? null
      };
    });
  }

  async saveLessonHomework(lessonId, value) {
    const homeworkText = String(value ?? '').trim();
    if (homeworkText.length > 500) throw new Error('Домашнє завдання має містити до 500 символів.');
    try {
      const rows = await this.client.patch('lessons', { id: 'eq.' + lessonId }, {
        homework_text: homeworkText || null
      });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Урок не знайдено.');
      return { id: lessonId, homeworkText: row.homework_text ?? null };
    } catch (error) {
      if (error?.message?.startsWith('Урок не знайдено')) throw error;
      throw new Error('Не вдалося зберегти домашнє завдання. Перевірте з’єднання та повторіть спробу.');
    }
  }

  async createLesson(journalId, { date, number, topic, kind = 'regular', otherTeacherName = '', note = '' }) {
    try {
      validateLesson({ date, number, topic, kind });
      if (kind === 'substitution' && !String(otherTeacherName).trim()) throw new Error('Укажіть ПІП учителя, якого замінюєте.');
      if (kind !== 'regular' && kind !== 'extra' && kind !== 'substitution') throw new Error('Оберіть вид уроку.');
      const rows = await this.client.insert('lessons', {
        journal_id: journalId,
        lesson_date: date,
        lesson_number: Number(number),
        topic: String(topic ?? '').trim(),
        kind,
        other_teacher_name: kind === 'substitution' ? String(otherTeacherName).trim() : null,
        note: String(note ?? '').trim() || null
      });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Не вдалося додати урок. Спробуйте ще раз.');
      return {
        id: row.id,
        date: row.lesson_date,
        number: Number(row.lesson_number),
        topic: row.topic ?? '',
        kind: row.kind ?? kind,
        otherTeacherName: row.other_teacher_name ?? (kind === 'substitution' ? String(otherTeacherName).trim() : ''),
        note: row.note ?? String(note ?? '').trim()
      };
    } catch (error) {
      if (error?.code === '23505') throw new Error('У цьому журналі вже є урок на цю дату в цей час за розкладом.');
      if (error?.message?.startsWith('Вкажіть') || String(error?.message ?? '').includes('extra_topic_required')) throw error;
      if (error?.message?.startsWith('Не вдалося')) throw error;
      throw new Error('Не вдалося додати урок. Перевірте дані та права доступу.');
    }
  }

  async updateLesson(lessonId, { date, number, topic, kind, otherTeacherName = '', note = '' }) {
    try {
      validateLesson({ date, number, topic, kind });
      if (kind === 'substitution' && !String(otherTeacherName).trim()) throw new Error('Укажіть ПІП учителя, якого замінюєте.');
      const changes = { lesson_date: date, lesson_number: Number(number), topic: String(topic ?? '').trim(), note: String(note ?? '').trim() || null };
      if (kind !== undefined) {
        changes.kind = kind;
        changes.other_teacher_name = kind === 'substitution' ? String(otherTeacherName).trim() || null : null;
      }
      const rows = await this.client.patch('lessons', { id: 'eq.' + lessonId }, changes);
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Урок не знайдено.');
      return {
        id: row.id ?? lessonId,
        date: row.lesson_date ?? date,
        number: Number(row.lesson_number ?? number),
        topic: row.topic ?? String(topic ?? '').trim(),
        kind: row.kind ?? kind ?? 'regular',
        otherTeacherName: row.other_teacher_name ?? (kind === 'substitution' ? String(otherTeacherName).trim() : ''),
        note: row.note ?? String(note ?? '').trim()
      };
    } catch (error) {
      if (error?.code === '23505') throw new Error('У цьому журналі вже є урок на цю дату в цей час за розкладом.');
      if (error?.message?.startsWith('Вкажіть') || error?.message?.startsWith('Урок не знайдено') || String(error?.message ?? '').includes('kind_not_switchable') || String(error?.message ?? '').includes('extra_topic_required')) throw error;
      throw new Error('Не вдалося змінити урок. Перевірте дані та права доступу.');
    }
  }

  async getLessonDeleteGuard(lessonId) {
    const [windowData, topicMarkRows] = await Promise.all([
      this.getLessonWindow(lessonId),
      this.client.get('topic_marks', { select: 'id', lesson_id: 'eq.' + lessonId })
    ]);
    const recordCount = windowData.students.filter((student) => student.record).length;
    const assessmentCount = windowData.students.reduce((total, student) => total + (student.record?.assessments?.length ?? 0), 0);
    const topicMarkCount = topicMarkRows?.length ?? 0;
    const hasMarks = lessonWindowHasMarks(windowData) || topicMarkCount > 0;
    return { status: windowData.lesson.status ?? 'planned', recordCount, assessmentCount, topicMarkCount, hasMarks };
  }

  async deleteLesson(lessonId) {
    try {
      const guard = await this.getLessonDeleteGuard(lessonId);
      if (guard.status === 'held' || guard.hasMarks) {
        const error = new Error('lesson_delete_forbidden: проведений урок або урок із позначками не можна видалити. Скасуйте урок замість видалення.');
        error.code = 'lesson_delete_forbidden';
        throw error;
      }
      const rows = await this.client.delete('lessons', { id: 'eq.' + lessonId });
      if (Array.isArray(rows) && rows.length === 0) throw new Error('Урок не знайдено.');
      return { id: lessonId };
    } catch (error) {
      if (error?.message?.startsWith('Урок не знайдено') || error?.code === 'lesson_delete_forbidden') throw error;
      if (String(error?.message ?? '').includes('lesson_delete_forbidden')) {
        const blocked = new Error('lesson_delete_forbidden: проведений урок або урок із позначками не можна видалити. Скасуйте урок замість видалення.');
        blocked.code = 'lesson_delete_forbidden';
        throw blocked;
      }
      throw new Error('Не вдалося видалити урок. Перевірте доступ і повторіть спробу.');
    }
  }

  async restoreLesson(lessonId) {
    try {
      const status = await this.client.rpc('restore_lesson', { p_lesson_id: lessonId });
      return { id: lessonId, status: status ?? 'planned' };
    } catch (error) {
      if (String(error?.message ?? '').includes('lesson_restore_forbidden')) {
        const blocked = new Error('lesson_restore_forbidden: цей урок не можна повернути в заплановані.');
        blocked.code = 'lesson_restore_forbidden';
        throw blocked;
      }
      throw new Error('Не вдалося повернути урок у заплановані. Перевірте доступ і повторіть спробу.');
    }
  }

  async markLessonHeld(lessonId) {
    try {
      await this.client.rpc('mark_lesson_held', { p_lesson_id: lessonId });
      return { id: lessonId, status: 'held' };
    } catch {
      throw new Error('Не вдалося позначити урок проведеним. Перевірте доступ і повторіть спробу.');
    }
  }

  async setLessonStatus(lessonId, status, note = '') {
    if (!['cancelled', 'replaced'].includes(status) || String(note ?? '').length > 300) {
      throw new Error('Не вдалося змінити статус уроку. Перевірте дані та права доступу.');
    }
    try {
      const rows = await this.client.patch('lessons', { id: 'eq.' + lessonId }, {
        status, note: String(note ?? '').trim() || null
      });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Урок не знайдено.');
      return { id: row.id ?? lessonId, status: row.status ?? status, note: row.note ?? String(note ?? '').trim() };
    } catch (error) {
      if (error?.message?.startsWith('Урок не знайдено')) throw error;
      throw new Error('Не вдалося змінити статус уроку. Перевірте дані та права доступу.');
    }
  }

  async setLessonWorkType(lessonId, workType) {
    if (![null, 'independent', 'control'].includes(workType)) {
      throw new Error('Не вдалося змінити тип уроку. Перевірте дані та права доступу.');
    }
    try {
      const rows = await this.client.patch('lessons', { id: 'eq.' + lessonId }, { work_type: workType });
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (!row) throw new Error('Урок не знайдено.');
      return { id: row.id ?? lessonId, workType: row.work_type ?? workType };
    } catch (error) {
      if (error?.message?.startsWith('Урок не знайдено')) throw error;
      throw new Error('Не вдалося змінити тип уроку. Перевірте дані та права доступу.');
    }
  }

  async getSummaryJournalData(journalId, term, schoolYear, yearTerms = [term]) {
    const absences = {}, marks = {};
    for (let offset = 0; ; offset += 1000) {
      const rows = await this.client.get('v_lesson_window', {
        select: 'lesson_id,student_id,is_absent,lesson_status', journal_id: 'eq.' + journalId,
        lesson_date: 'gte.' + term.startsOn, and: '(lesson_date.lte.' + term.endsOn + ')',
        order: 'lesson_id.asc,student_id.asc', limit: 1000, offset
      });
      for (const row of rows ?? []) if (row.is_absent && ['planned', 'held'].includes(row.lesson_status)) {
        const key = row.student_id;
        absences[key] ??= new Set(); absences[key].add(row.lesson_id);
      }
      if (!Array.isArray(rows) || rows.length < 1000) break;
    }
    const termIds = (yearTerms ?? [term]).map((item) => item.id).filter(Boolean);
    const scopeFilters = [];
    if (termIds.length) scopeFilters.push('term_id.in.(' + termIds.join(',') + ')');
    if (schoolYear != null) scopeFilters.push('school_year.eq.' + schoolYear);
    for (let offset = 0; ; offset += 1000) {
      const rows = await this.client.get('summary_marks', {
        select: 'student_id,term_id,school_year,value', journal_id: 'eq.' + journalId,
        ...(scopeFilters.length ? { or: '(' + scopeFilters.join(',') + ')' } : {}),
        order: 'student_id.asc,term_id.asc,school_year.asc', limit: 1000, offset
      });
      for (const row of rows ?? []) {
        const mark = mapSummaryMark(row);
        marks[summaryKey(mark.studentId, mark)] = mark.value;
      }
      if (!Array.isArray(rows) || rows.length < 1000) break;
    }
    return { absences: Object.fromEntries(Object.entries(absences).map(([id, set]) => [id, set.size])), marks };
  }

  async saveSummaryMark(journalId, studentId, scope, input) {
    const value = validateTopicGrade(input);
    const query = { journal_id: 'eq.' + journalId, student_id: 'eq.' + studentId,
      term_id: scope.termId ? 'eq.' + scope.termId : 'is.null',
      school_year: scope.schoolYear == null ? 'is.null' : 'eq.' + scope.schoolYear };
    if (value == null) await this.client.delete('summary_marks', query);
    else {
      const existing = await this.client.get('summary_marks', { ...query, select: 'id' });
      if (existing?.length) await this.client.patch('summary_marks', { id: 'eq.' + existing[0].id }, { value });
      else await this.client.insert('summary_marks', { journal_id: journalId, student_id: studentId,
        term_id: scope.termId, school_year: scope.schoolYear, value });
    }
    return value;
  }

  async getTopicJournalData(journalId, lessons) {
    const controls = [...topicRanges(lessons).keys()];
    const records = {}, marks = {}, weights = {};
    if (!controls.length) return { records, marks, weights };
    for (let offset = 0; ; offset += 1000) {
      const rows = await this.client.get('v_lesson_window', {
        select: 'lesson_id,student_id,is_absent,homework,has_notebook,not_taking_notes,board_refused,behavior_codes,assessments,journal_assessment_id,journal_value,journal_kind',
        journal_id: 'eq.' + journalId, order: 'lesson_id.asc,student_id.asc', limit: 1000, offset
      });
      for (const row of rows ?? []) records[row.lesson_id + ':' + row.student_id] = topicWindowRecord(row);
      if (!Array.isArray(rows) || rows.length < 1000) break;
    }
    for (let i = 0; i < controls.length; i += 100) {
      const ids = 'in.(' + controls.slice(i, i + 100).join(',') + ')';
      const lessons = await this.client.get('lessons', { select: 'id,control_weight', id: ids });
      for (let offset = 0; ; offset += 1000) {
        const rows = await this.client.get('topic_marks', {
          select: 'lesson_id,student_id,manual_notebook_grade,manual_behavior_grade,manual_homework_grade,manual_topic_grade,makeup_grade',
          lesson_id: ids, order: 'lesson_id.asc,student_id.asc', limit: 1000, offset
        });
        for (const row of rows ?? []) marks[row.lesson_id + ':' + row.student_id] = mapTopicMark(row);
        if (!Array.isArray(rows) || rows.length < 1000) break;
      }
      for (const row of lessons ?? []) weights[row.id] = row.control_weight == null ? null : Number(row.control_weight);
    }
    return { records, marks, weights };
  }

  async saveTopicMark(lessonId, studentId, input) {
    const mark = normalizeTopicMark(input);
    if (!hasTopicMark(mark)) {
      await this.client.delete('topic_marks', { lesson_id: 'eq.' + lessonId, student_id: 'eq.' + studentId });
    } else {
      await this.client.upsert('topic_marks', { lesson_id: lessonId, student_id: studentId, ...topicMarkRow(mark) },
        { on_conflict: 'lesson_id,student_id' });
    }
    return mark;
  }

  async saveControlWeight(lessonId, value) {
    const controlWeight = validateControlWeight(value);
    const rows = await this.client.patch('lessons', { id: 'eq.' + lessonId }, { control_weight: controlWeight });
    if (!rows?.length) throw Error('Не вдалося зберегти вагу контрольної.');
    return controlWeight;
  }

  async getJournalGrid({ journalId, from, to }) {
    await this.syncHeldLessons(journalId);
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await this.client.get('v_lesson_window', {
        select: 'lesson_id,journal_id,lesson_date,lesson_number,topic,lesson_status,lesson_work_type,lesson_kind,lesson_continuous_number,lesson_other_teacher_name,student_id,full_name,is_active,is_absent,assessments,journal_value',
        journal_id: 'eq.' + journalId,
        lesson_date: 'gte.' + from,
        and: '(lesson_date.lte.' + to + ')',
        order: 'lesson_date.asc,lesson_number.asc,full_name.asc,student_id.asc',
        limit: 1000,
        offset
      });
      rows.push(...(page ?? []));
      if (!Array.isArray(page) || page.length < 1000) break;
    }
    const metadata = await this.getLessons(journalId);
    return buildJournalGrid(rows, metadata.filter((lesson) => lesson.date >= from && lesson.date <= to));
  }

  async getLessonWindow(lessonId) {
    const [lessonRows, rows, marks] = await Promise.all([
      this.client.get('lessons', {
        select: 'id,journal_id,lesson_date,lesson_number,topic,status,kind,work_type,note,other_teacher_name,homework_text',
        id: 'eq.' + lessonId
      }),
      this.client.get('v_lesson_window', {
        select: 'lesson_id,journal_id,lesson_date,lesson_number,topic,lesson_status,lesson_work_type,lesson_kind,lesson_continuous_number,lesson_other_teacher_name,student_id,full_name,is_active,record_id,is_absent,homework,has_notebook,has_textbook,not_taking_notes,board_refused,late_minutes,behavior_codes,exit_reasons,assessments,journal_assessment_id,journal_value,journal_kind',
        lesson_id: 'eq.' + lessonId,
        order: 'full_name.asc'
      }),
      this.client.get('behavior_marks', {
        select: 'id,code,label',
        is_active: 'eq.true',
        order: 'code.asc'
      })
    ]);
    const lessonRow = Array.isArray(lessonRows) ? lessonRows[0] : lessonRows;
    if (!lessonRow) throw new Error('Урок не знайдено.');
    const sequenceRows = await this.client.rpc('get_journal_sequence', { p_journal_id: lessonRow.journal_id, p_term_id: null });
    const behaviorMarks = (marks ?? []).map((mark) => ({
      id: mark.code,
      ...(mark.id ? { uuid: mark.id } : {}),
      label: mark.label
    }));
    const students = (rows ?? []).map(mapWindowStudent);
    const sequenceLesson = Array.isArray(sequenceRows) ? sequenceRows.find((row) => row.lesson_id === lessonId) : null;
    const planRows = sequenceLesson?.plan_item_id ? await this.client.get('lesson_plan_items', { select: 'id,work_type', id: 'eq.' + sequenceLesson.plan_item_id }) : [];
    const planWorkType = (planRows ?? [])[0]?.work_type ?? null;
    const windowLesson = (rows ?? [])[0];
    return {
      journal: { id: lessonRow.journal_id ?? windowLesson?.journal_id ?? null },
      lesson: {
        id: lessonRow.id,
        date: lessonRow.lesson_date,
        number: Number(lessonRow.lesson_number),
        topic: lessonRow.topic ?? '',
        effectiveTopic: sequenceLesson?.effective_topic ?? windowLesson?.effective_topic ?? lessonRow.topic ?? '',
        status: lessonRow.status ?? 'planned',
        ...resolveLessonWorkType(lessonRow.work_type, planWorkType),
        planItemId: sequenceLesson?.plan_item_id ?? null,
        kind: lessonRow.kind ?? 'regular',
        continuousNumber: sequenceLesson?.continuous_number == null
          ? (windowLesson?.lesson_continuous_number == null ? null : Number(windowLesson.lesson_continuous_number))
          : Number(sequenceLesson.continuous_number),
        otherTeacherName: lessonRow.other_teacher_name ?? '',
        note: lessonRow.note ?? '',
        homeworkText: lessonRow.homework_text ?? null
      },
      behaviorMarks,
      students
    };
  }
  async getTerms() {
    const rows = await this.client.get('terms', { select: 'id,school_year,number,name,starts_on,ends_on', order: 'school_year.asc,number.asc' });
    return (rows ?? []).map(mapTermRow);
  }
  async saveTerm(values) {
    const term = validateTerm(values, await this.getTerms());
    const row = { school_year: term.schoolYear, number: term.number, name: term.name, starts_on: term.startsOn, ends_on: term.endsOn };
    const rows = term.id ? await this.client.patch('terms', { id: 'eq.' + term.id }, row) : await this.client.insert('terms', row);
    return mapTermRow(rows?.[0] ?? { id: term.id, ...row });
  }
  async getCalendarDays(from = null, to = null) {
    const query = { select: 'day,kind,name', order: 'day.asc' };
    if (from && to) query.and = '(day.gte.' + from + ',day.lte.' + to + ')';
    else if (from) query.day = 'gte.' + from;
    else if (to) query.day = 'lte.' + to;
    return (await this.client.get('calendar_days', query) ?? []).map(mapCalendarDayRow);
  }
  async saveCalendarDaysRange(values) {
    const rows = expandCalendarRange(values);
    await this.client.upsert('calendar_days', rows, { on_conflict: 'day' });
    return rows.map(mapCalendarDayRow);
  }
  async deleteCalendarDay(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day ?? ''))) throw new Error('Некоректна дата.');
    return this.client.delete('calendar_days', { day: 'eq.' + day });
  }
  async getBellScheduleForYear(schoolYear) {
    const terms = (await this.getTerms()).filter((term) => term.schoolYear === Number(schoolYear)).sort((a, b) => a.number - b.number);
    if (!terms.length) return { terms, slots: [], slotsByTerm: {} };
    const rows = await this.client.get('bell_slots', { select: 'term_id,slot_number,starts_at,ends_at', term_id: 'in.(' + terms.map((term) => term.id).join(',') + ')', order: 'slot_number.asc' });
    const byTerm = new Map();
    for (const row of rows ?? []) { if (!byTerm.has(row.term_id)) byTerm.set(row.term_id, []); byTerm.get(row.term_id).push(mapBellSlotRow(row)); }
    return { terms, slots: byTerm.get(terms[0].id) ?? [], slotsByTerm: Object.fromEntries(byTerm) };
  }
  async saveBellScheduleForYear(schoolYear, values) {
    const slots = validateBellSlots(values);
    const terms = (await this.getTerms()).filter((term) => term.schoolYear === Number(schoolYear));
    if (terms.length !== 2 || !terms.some((term) => term.number === 1) || !terms.some((term) => term.number === 2)) throw new Error('Спершу створіть обидва семестри навчального року.');
    const rows = terms.flatMap((term) => slots.map((slot) => ({ term_id: term.id, slot_number: slot.number, starts_at: slot.startsAt, ends_at: slot.endsAt })));
    await this.client.upsert('bell_slots', rows, { on_conflict: 'term_id,slot_number' });
    await this.client.delete('bell_slots', { term_id: 'in.(' + terms.map((term) => term.id).join(',') + ')', slot_number: 'gt.' + slots.length });
    return slots;
  }
  async getBellExceptions(from = null, to = null) {
    const query = { select: 'day,name', order: 'day.asc' };
    if (from && to) query.and = '(day.gte.' + from + ',day.lte.' + to + ')';
    else if (from) query.day = 'gte.' + from;
    else if (to) query.day = 'lte.' + to;
    const rows = await this.client.get('bell_day_exceptions', query);
    if (!rows?.length) return [];
    const days = rows.map((row) => row.day);
    const slots = await this.client.get('bell_day_exception_slots', { select: 'day,slot_number,starts_at,ends_at', day: 'in.(' + days.join(',') + ')', order: 'slot_number.asc' });
    return rows.map((row) => ({ day: row.day, name: row.name ?? '', slots: (slots ?? []).filter((slot) => slot.day === row.day).map(mapBellSlotRow) }));
  }
  async saveBellException(values) {
    const day = String(values.day ?? ''), name = String(values.name ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Вкажіть дату скороченого дня.');
    if (name.length > 100) throw new Error('Назва має містити до 100 символів.');
    const slots = validateBellSlots(values.slots);
    await this.client.upsert('bell_day_exceptions', { day, name: name || null }, { on_conflict: 'day' });
    await this.client.upsert('bell_day_exception_slots', slots.map((slot) => ({ day, slot_number: slot.number, starts_at: slot.startsAt, ends_at: slot.endsAt })), { on_conflict: 'day,slot_number' });
    await this.client.delete('bell_day_exception_slots', { day: 'eq.' + day, slot_number: 'gt.' + slots.length });
    return { day, name, slots };
  }
  async deleteBellException(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day ?? ''))) throw new Error('Некоректна дата.');
    return this.client.delete('bell_day_exceptions', { day: 'eq.' + day });
  }
  async generateLessonsPreview(termId) {
    if (!termId) throw new Error('Оберіть семестр для попереднього перегляду.');
    const rows = await this.client.rpc('generate_lessons_preview', { p_term_id: termId });
    return (rows ?? []).map((row) => ({ journalId: row.journal_id, classGrade: Number(row.class_grade), classLetter: row.class_letter, subjectName: row.subject_name, toCreate: Number(row.to_create ?? 0), alreadyExist: Number(row.already_exist ?? 0), skippedCalendar: Number(row.skipped_calendar ?? 0), toRemove: Number(row.to_remove ?? 0), keptWithData: Number(row.kept_with_data ?? 0) }));
  }

}
