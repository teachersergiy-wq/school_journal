import { resolveLessonWorkType } from './data/lesson-work-type.js';
import { lessonWindowHasMarks } from './data/lesson-marks.js';
import { countTermAbsences, summaryKey } from './data/term-columns.js';
import { validateTopicGrade } from './data/topic-columns.js';
import { hasTopicMark, normalizeTopicMark, topicRanges, validateControlWeight } from './data/topic-columns.js';
import { SupabaseJournalRepository } from './data/supabase-repository.js';
import { buildJournalGrid } from './data/journal-grid-model.js';
import { deriveReplacementPeriods } from './data/replacements.js';
import { localIsoDate, mapDayScheduleRows } from './data/schedule.js';
import { expandCalendarRange, validateBellSlots, validateTerm } from './data/academic-settings.js';
import { countLessonsPerJournal, validateScheduleRange, validateWeeklyScheduleEntries } from './data/weekly-schedule.js';

import { normalizeStudentName, validateClass, validateSubjectName } from './data/setup.js';

let mockAssessmentId = 1;

const behaviorMarks=[{id:'disrupts',label:'Заважає'},{id:'talks',label:'Розмовляє'},{id:'uses_phone',label:'Користується телефоном'},{id:'rude',label:'Грубість'},{id:'active',label:'Активна участь'},{id:'helps',label:'Допомагає іншим'}];
const students=Array.from({length:20},(_,i)=>({id:`student-${String(i+1).padStart(2,'0')}`,fullName:`Учень ${String(i+1).padStart(2,'0')}`}));
const setupClasses = [{ id: 'class-8a', grade: 8, letter: 'А', schoolYear: 2026 }];
const setupStudents = students.map((row) => ({ ...row, classId: 'class-8a', isActive: true }));
const setupSubjects = [{ id: 'algebra', name: 'Алгебра' }, { id: 'geometry', name: 'Геометрія' }];
const journals=[{id:'algebra-8a',classId:'class-8a',subjectId:'algebra',subject:'Алгебра',className:'8-А',schoolYear:2026,studentsCount:20},{id:'geometry-8a',classId:'class-8a',subjectId:'geometry',subject:'Геометрія',className:'8-А',schoolYear:2026,studentsCount:20}];
let mockLessonId = 0;
const mockPlanTopics = {
  'algebra-8a': ['Квадратні рівняння', 'Формули скороченого множення', 'Раціональні вирази', 'Функції', 'Корені рівнянь', 'Дискримінант', 'Графіки функцій', 'Системи рівнянь', 'Нерівності', 'Модуль', 'Степеневі вирази', 'Раціональні рівняння', 'Текстові задачі', 'Повторення', 'Контрольна робота', 'Тема плану 16', 'Тема плану 17', 'Тема плану 18'],
  'geometry-8a': ['Паралельні прямі', 'Чотирикутники', 'Подібність трикутників', 'Площі фігур']
};
const mockPlanItems = Object.fromEntries(Object.entries(mockPlanTopics).map(([journalId, topics]) => [
  journalId + ':demo-term-1', topics.map((topic, index) => ({ id: journalId + '-plan-' + index, topic, workType: null }))
]));
const mockLessonPlanLinks = new Map();
const lessons={'algebra-8a':[{id:'alg-01',date:'2026-09-02',number:1,topic:'Дійсні числа'},{id:'alg-02',date:'2026-09-04',number:2,topic:'Раціональні вирази'},{id:'alg-03',date:'2026-09-08',number:1,topic:'Степінь'},{id:'alg-04',date:'2026-09-11',number:2,topic:'Властивості степеня'},{id:'alg-05',date:'2026-09-15',number:1,topic:'Формули скороченого множення'},{id:'alg-06',date:'2026-09-18',number:1,topic:'Раціональні числа'},{id:'alg-07',date:'2026-10-02',number:1,topic:'Многочлени'},{id:'alg-08',date:'2026-10-06',number:2,topic:'Розкладання на множники'},{id:'alg-09',date:'2026-10-09',number:2,topic:'Множення коренів'},{id:'alg-10',date:'2026-10-13',number:1,topic:'Квадратні рівняння'},{id:'alg-11',date:'2026-11-04',number:1,topic:'Арифметичний квадратний корінь'},{id:'alg-12',date:'2026-11-06',number:2,topic:'Властивості коренів'},{id:'alg-13',date:'2026-11-09',number:1,topic:'Квадратні корені'},{id:'alg-14',date:'2026-11-11',number:2,topic:'Перетворення виразів'},{id:'alg-15',date:'2026-11-13',number:1,topic:'Контрольна робота'}],'geometry-8a':[{id:'geo-10',date:'2026-11-10',number:1,topic:'Паралельні прямі'},{id:'geo-12',date:'2026-11-12',number:2,topic:'Чотирикутники'}]};
const mockOutOfScheduleLessons = {
  'algebra-8a': [
    { id: 'demo-outside-algebra-2026-12-23', date: '2026-12-23', number: 5, topic: 'Додатковий урок алгебри', status: 'planned', kind: 'extra', workType: null, note: '', planItem: false, otherTeacherName: '', continuousNumber: null, effectiveTopic: 'Додатковий урок алгебри' },
    { id: 'demo-calendar-lesson-2026-11-18', date: '2026-11-18', number: 6, topic: 'Урок у неробочий день', status: 'planned', kind: 'extra', workType: null, note: '', planItem: false, otherTeacherName: '', continuousNumber: null, effectiveTopic: 'Урок у неробочий день' }
  ],
  'geometry-8a': [
    { id: 'demo-outside-geometry-2026-12-23', date: '2026-12-23', number: 5, topic: 'Додатковий урок геометрії', status: 'held', kind: 'extra', workType: null, note: '', planItem: false, otherTeacherName: '', continuousNumber: null, effectiveTopic: 'Додатковий урок геометрії' },
    { id: 'demo-weekend-lesson-2026-12-26', date: '2026-12-26', number: 7, topic: 'Урок у вихідний', status: 'planned', kind: 'extra', workType: null, note: '', planItem: false, otherTeacherName: '', continuousNumber: null, effectiveTopic: 'Урок у вихідний' }
  ]
};
for (const journalLessons of Object.values(lessons)) {
  for (const lesson of journalLessons) Object.assign(lesson, { status: 'held', kind: 'regular', workType: null, note: '', planItem: true });
}
for (const [journalId, journalLessons] of Object.entries(lessons)) {
  [...journalLessons].sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number)
    .forEach((lesson, index) => { mockLessonPlanLinks.set(lesson.id, mockPlanItems[journalId + ':demo-term-1']?.[index]?.id ?? null); });
}
const records={'alg-13':{'student-01':{isAbsent:false,homework:'done',hasNotebook:true,hasTextbook:true,notTakingNotes:false,boardRefused:false,lateMinutes:null,behavior:['active'],exits:[],assessments:[{value:11,kind:'current'}]},'student-02':{isAbsent:false,homework:'partial',hasNotebook:true,hasTextbook:false,notTakingNotes:false,boardRefused:false,lateMinutes:5,behavior:['talks'],exits:[],assessments:[]},'student-03':{isAbsent:true,homework:null,hasNotebook:null,hasTextbook:null,notTakingNotes:null,boardRefused:false,lateMinutes:null,behavior:[],exits:[],assessments:[]},'student-04':{isAbsent:false,homework:'not_done',hasNotebook:false,hasTextbook:true,notTakingNotes:true,boardRefused:true,lateMinutes:null,behavior:['uses_phone'],exits:[{reason:'toilet'}],assessments:[]},'student-05':{isAbsent:false,homework:'done',hasNotebook:true,hasTextbook:true,notTakingNotes:false,boardRefused:false,lateMinutes:null,behavior:['helps'],exits:[],assessments:[{value:9,kind:'board'}]}}};
for (const [lessonId, studentsById] of Object.entries(records)) {
  for (const [studentId, record] of Object.entries(studentsById)) {
    record.assessments.forEach((assessment, index) => { assessment.id ??= `mock-seed-${lessonId}-${studentId}-${index}`; });
  }
}

const mockCalendarDays = new Set(['2026-11-18']);
function mockGenerationSlots(term, existingLessons) {
  const latest = existingLessons.map((lesson) => lesson.date).filter(Boolean).sort().at(-1) ?? term.startsOn;
  const cursor = new Date(latest + 'T12:00:00');
  cursor.setDate(cursor.getDate() + 1);
  const dates = [];
  let skippedCalendar = 0;
  const end = new Date(term.endsOn + 'T12:00:00');
  while (cursor <= end) {
    if ([1, 3, 5].includes(cursor.getDay())) {
      const day = cursor.getFullYear() + '-' + String(cursor.getMonth() + 1).padStart(2, '0') + '-' + String(cursor.getDate()).padStart(2, '0');
      if (mockCalendarDays.has(day)) skippedCalendar += 1;
      else dates.push(day);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return { dates, skippedCalendar };
}

function configuredGenerationSlots(term, journalId, schedule, calendar, existing) {
  const dates = [];
  let skippedCalendar = 0;
  const cursor = new Date(term.startsOn + 'T12:00:00');
  const end = new Date(term.endsOn + 'T12:00:00');
  while (cursor <= end) {
    const day = localIsoDate(cursor);
    const weekday = cursor.getDay() || 7;
    for (const entry of schedule.filter((item) => item.journalId === journalId && item.weekday === weekday && item.validFrom <= day && (!item.validTo || item.validTo >= day))) {
      if (calendar.some((item) => item.day === day)) { skippedCalendar++; continue; }
      if (!existing.some((lesson) => lesson.date === day && lesson.number === entry.slotNumber)) dates.push({ day, number: entry.slotNumber });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return { dates, skippedCalendar };
}

export class MockJournalRepository {
  constructor() {
    this.mode = 'mock';
    this.settingsTerms = [
      { id: 'demo-term-2026-1', schoolYear: 2026, number: 1, name: 'І семестр', startsOn: '2026-09-01', endsOn: '2026-12-24' },
      { id: 'demo-term-2026-2', schoolYear: 2026, number: 2, name: 'ІІ семестр', startsOn: '2027-01-11', endsOn: '2027-05-28' }
    ];
    this.settingsCalendarDays = [];
    this.settingsBellSlots = new Map();
    this.settingsBellExceptions = [];
    this.weeklyScheduleEntries = [
      { weekday: 1, slotNumber: 1, journalId: 'algebra-8a', room: '204', validFrom: '2026-09-01', validTo: '2027-05-31' },
      { weekday: 1, slotNumber: 3, journalId: 'geometry-8a', room: '206', validFrom: '2026-09-01', validTo: '2027-05-31' },
      { weekday: 2, slotNumber: 2, journalId: 'algebra-8a', room: '204', validFrom: '2026-09-01', validTo: '2027-05-31' },
      { weekday: 3, slotNumber: 1, journalId: 'geometry-8a', room: '206', validFrom: '2026-09-01', validTo: '2027-05-31' },
      { weekday: 3, slotNumber: 3, journalId: 'algebra-8a', room: '204', validFrom: '2026-09-01', validTo: '2027-05-31' },
      { weekday: 4, slotNumber: 2, journalId: 'algebra-8a', room: '204', validFrom: '2026-09-01', validTo: '2027-05-31' },
      { weekday: 4, slotNumber: 4, journalId: 'geometry-8a', room: '206', validFrom: '2026-09-01', validTo: '2027-05-31' },
      { weekday: 5, slotNumber: 1, journalId: 'algebra-8a', room: '204', validFrom: '2026-09-01', validTo: '2027-05-31' }
    ];
    this.settingsId = 0;
  }
  async signIn(email, password) {
    if (!email || !password) throw Error('Введіть електронну пошту та пароль.');
    return { id: 'demo-owner', email, displayName: 'Учитель', role: 'owner' };
  }
  async restoreSession() { return null; }
  async signOut() {}
  async getSchoolYears() { return [{ year: 2026, label: '2026–2027' }, { year: 2027, label: '2027–2028' }]; }
  async getClasses() { return setupClasses.map((item) => ({ ...item })); }
  async createClass(values) {
    const item = validateClass(values);
    if (setupClasses.some((row) => row.grade === item.grade && row.letter === item.letter && row.schoolYear === item.schoolYear)) throw new Error('Такий клас у цьому навчальному році вже існує.');
    const row = { id: 'demo-class-' + (++mockLessonId), ...item };
    setupClasses.push(row);
    return { ...row };
  }
  async updateClass(id, values) {
    const item = validateClass(values);
    const row = setupClasses.find((entry) => entry.id === id);
    if (!row) throw new Error('Клас не знайдено.');
    if (setupClasses.some((entry) => entry.id !== id && entry.grade === item.grade && entry.letter === item.letter && entry.schoolYear === item.schoolYear)) throw new Error('Такий клас у цьому навчальному році вже існує.');
    Object.assign(row, item);
    return { ...row };
  }
  async getStudents(classId, includeInactive = true) { return setupStudents.filter((row) => row.classId === classId && (includeInactive || row.isActive)).map((row) => ({ ...row })); }
  async createStudents(classId, names) {
    const clean = names.map(normalizeStudentName).filter(Boolean);
    if (!setupClasses.some((row) => row.id === classId)) throw new Error('Клас не знайдено.');
    const keys = new Set();
    for (const name of clean) {
      const key = name.toLocaleLowerCase('uk');
      if (name.length > 160 || keys.has(key) || setupStudents.some((row) => row.classId === classId && row.fullName.toLocaleLowerCase('uk') === key)) throw new Error('Список містить некоректні або повторні ПІП.');
      keys.add(key);
    }
    const rows = clean.map((fullName) => ({ id: 'demo-student-' + (++mockLessonId), classId, fullName, isActive: true }));
    setupStudents.push(...rows);
    const journal = journals.find((item) => item.classId === classId);
    if (journal) journal.studentsCount = setupStudents.filter((row) => row.classId === classId && row.isActive).length;
    return rows.map((row) => ({ ...row }));
  }
  async updateStudent(id, fullName) {
    const name = normalizeStudentName(fullName);
    const row = setupStudents.find((entry) => entry.id === id);
    if (!row || !name || name.length > 160) throw new Error('Перевірте ПІП учня.');
    if (setupStudents.some((entry) => entry.id !== id && entry.classId === row.classId && entry.fullName.toLocaleLowerCase('uk') === name.toLocaleLowerCase('uk'))) throw new Error('Учень із таким ПІП уже є в класі.');
    row.fullName = name;
    return { ...row };
  }
  async deactivateStudent(id) {
    const row = setupStudents.find((entry) => entry.id === id);
    if (!row) throw new Error('Учня не знайдено.');
    row.isActive = false;
    return { ...row };
  }
  async getSubjects() { return setupSubjects.map((row) => ({ ...row })); }
  async createSubject(value) {
    const name = validateSubjectName(value);
    if (setupSubjects.some((row) => row.name.toLocaleLowerCase('uk') === name.toLocaleLowerCase('uk'))) throw new Error('Предмет із такою назвою вже існує.');
    const row = { id: 'demo-subject-' + (++mockLessonId), name };
    setupSubjects.push(row);
    return { ...row };
  }
  async createJournal(classId, subjectId) {
    const klass = setupClasses.find((row) => row.id === classId);
    const subject = setupSubjects.find((row) => row.id === subjectId);
    if (!klass || !subject) throw new Error('Оберіть клас і предмет.');
    if (journals.some((row) => row.classId === classId && row.subjectId === subjectId)) throw new Error('Журнал для цього класу й предмета вже існує.');
    const className = String(klass.grade) + (klass.letter ? '-' + klass.letter : '');
    const row = { id: 'demo-journal-' + (++mockLessonId), classId, subjectId, subject: subject.name, className, studentsCount: setupStudents.filter((student) => student.classId === classId && student.isActive).length };
    journals.push(row);
    lessons[row.id] = [];
    return { ...row };
  }
  async getJournals() { return journals; }
  async syncHeldLessons() {}
  async getKnownTeacherNames() {
    return [...new Set(Object.values(lessons).flat().map((lesson) => lesson.otherTeacherName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uk'));
  }

  async getReplacementPeriods(day) {
    return deriveReplacementPeriods([], day);
  }
  async getReplacementReport(tab, from, to) {
    const rows = [];
    for (const journal of journals) {
      const items = this.getNumberedLessons(journal.id);
      for (const lesson of items) {
        const matches = tab === 'replaced'
          ? lesson.status === 'replaced'
          : lesson.kind === 'substitution';
        if (!matches || lesson.date < from || lesson.date > to) continue;
        const match = String(journal.className).match(/^(\d+)(?:-(.+))?$/);
        rows.push({
          lessonId: lesson.id, journalId: journal.id, date: lesson.date,
          slotNumber: Number(lesson.number), startsAt: null, endsAt: null,
          classGrade: match ? Number(match[1]) : null, classLetter: match?.[2] ?? '',
          subjectName: journal.subject, topic: lesson.effectiveTopic || lesson.topic || '',
          otherTeacherName: lesson.otherTeacherName ?? '', status: lesson.status, note: lesson.note ?? ''
        });
      }
    }
    return rows.sort((a, b) => a.date.localeCompare(b.date) || a.slotNumber - b.slotNumber);
  }
  async setLessonReplaced(lessonId, otherTeacherName = '', note = '') {
    const lesson = Object.values(lessons).flat().find((item) => item.id === lessonId);
    if (!lesson) throw new Error('Урок не знайдено.');
    if (lesson.kind !== 'regular' && lesson.status !== 'replaced') {
      const error = new Error('lesson_not_replaceable');
      error.code = 'lesson_not_replaceable';
      throw error;
    }
    lesson.status = 'replaced';
    lesson.planItem = false;
    if (String(otherTeacherName ?? '').trim()) lesson.otherTeacherName = String(otherTeacherName).trim();
    if (note !== null && note !== undefined) lesson.note = String(note).trim();
    return { id: lessonId, status: 'replaced', otherTeacherName: lesson.otherTeacherName ?? '', note: lesson.note ?? '' };
  }
  async addSubstitutionLesson({ classId, subjectId, date, number, topic, otherTeacherName, note = '' }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? '')) || !Number.isInteger(Number(number)) || Number(number) < 1 || Number(number) > 10) {
      throw new Error('Вкажіть дату й номер уроку від 1 до 10.');
    }
    if (!String(topic ?? '').trim()) throw new Error('Введіть тему заміни.');
    const teacher = String(otherTeacherName ?? '').trim();
    if (!teacher || teacher.length > 120) throw new Error('Укажіть ПІП учителя, якого замінюєте (до 120 символів).');
    const classJournal = journals.find((item) => item.classId === classId);
    const subjectJournal = journals.find((item) => item.subjectId === subjectId);
    if (!classJournal || !subjectJournal) throw new Error('Оберіть клас і предмет.');
    let journal = journals.find((item) => item.classId === classId && item.subjectId === subjectId);
    if (!journal) {
      journal = {
        id: 'demo-journal-' + (++mockLessonId), classId, subjectId,
        subject: subjectJournal.subject, className: classJournal.className, studentsCount: classJournal.studentsCount
      };
      journals.push(journal);
      lessons[journal.id] = [];
    }
    const items = lessons[journal.id] ?? (lessons[journal.id] = []);
    if (items.some((item) => item.date === date && Number(item.number) === Number(number))) {
      throw new Error('У цьому журналі вже є урок на цю дату в цей час за розкладом.');
    }
    const lesson = {
      id: 'demo-substitution-' + Date.now() + '-' + (++mockLessonId),
      date, number: Number(number), topic: String(topic).trim(), status: 'planned',
      kind: 'substitution', workType: null, note: String(note ?? '').trim(),
      otherTeacherName: teacher, planItem: false
    };
    items.push(lesson);
    return { id: lesson.id, journalId: journal.id };
  }
  async getDaySchedule(day, teacherId = null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day ?? ''))) throw new Error('Некоректна дата розкладу.');
    const dateValue = new Date(day + 'T12:00:00');
    if (Number.isNaN(dateValue.getTime())) return [];
    const bells = [null, ['08:30:00', '09:15:00'], ['09:25:00', '10:10:00'], ['10:20:00', '11:05:00'], ['11:15:00', '12:00:00']];
    const hasRegularSchedule = day >= '2026-09-01' && day <= '2027-05-31' &&
      dateValue.getDay() !== 0 && dateValue.getDay() !== 6 && !mockCalendarDays.has(day);
    const weekday = ((dateValue.getDay() + 6) % 7) + 1;
    const entries = hasRegularSchedule ? this.weeklyScheduleEntries
      .filter((entry) => entry.weekday === weekday && entry.validFrom <= day && (!entry.validTo || entry.validTo >= day))
      .map((entry) => ({ slot: entry.slotNumber, journalId: entry.journalId, room: entry.room })) : [];
    const rows = entries.map((entry) => {
      const journal = journals.find((item) => item.id === entry.journalId);
      if (!journal) return null;
      const items = lessons[journal.id] ?? [];
      const existing = items.find((item) => item.date === day && Number(item.number) === entry.slot);
      const lesson = existing ?? {
        id: 'demo-day-' + day + '-' + journal.id + '-' + entry.slot, date: day, number: entry.slot,
        topic: '', status: day < localIsoDate() ? 'held' : 'planned', kind: 'regular', workType: null,
        note: '', otherTeacherName: '', planItem: true, isVirtual: true
      };
      const numbered = existing
        ? this.getNumberedLessons(journal.id).find((item) => item.id === lesson.id) ?? lesson
        : { ...lesson, continuousNumber: null, effectiveTopic: mockPlanTopics[journal.id]?.[items.filter((item) => item.planItem === true && item.date <= day).length] ?? '' };
      const bell = bells[entry.slot];
      return {
        slotNumber: entry.slot, startsAt: bell?.[0] ?? null, endsAt: bell?.[1] ?? null,
        scheduleEntryId: 'demo-schedule-' + dateValue.getDay() + '-' + entry.slot,
        journalId: journal.id, classId: journal.classId, classGrade: 8, classLetter: 'А',
        subjectId: journal.subjectId, subjectName: journal.subject, teacherId: teacherId ?? 'demo-owner',
        room: entry.room, lessonId: lesson.id, lessonStatus: numbered.status, lessonKind: numbered.kind,
        lessonWorkType: numbered.workType ?? null, continuousNumber: numbered.continuousNumber ?? null,
        lessonTopic: numbered.topic ?? '', effectiveTopic: numbered.effectiveTopic ?? numbered.topic ?? '',
        lessonOtherTeacherName: numbered.otherTeacherName ?? '', overrideEntryId: null, overrideState: null, overrideNote: ''
      };
    }).filter(Boolean);
    const scheduledKeys = new Set(entries.map((entry) => entry.journalId + ':' + entry.slot));
    for (const journal of journals) {
      const numberedLessons = [
        ...this.getNumberedLessons(journal.id),
        ...(mockOutOfScheduleLessons[journal.id] ?? [])
      ];
      for (const lesson of numberedLessons.filter((item) => item.date === day &&
        !scheduledKeys.has(journal.id + ':' + Number(item.number)))) {
        const bell = bells[Number(lesson.number)];
        rows.push({
          slotNumber: Number(lesson.number), startsAt: bell?.[0] ?? null, endsAt: bell?.[1] ?? null,
          scheduleEntryId: null, journalId: journal.id, classId: journal.classId,
          classGrade: 8, classLetter: 'А', subjectId: journal.subjectId, subjectName: journal.subject,
          teacherId: teacherId ?? 'demo-owner', room: null, lessonId: lesson.id,
          lessonStatus: lesson.status, lessonKind: lesson.kind, lessonWorkType: lesson.workType ?? null,
          continuousNumber: lesson.continuousNumber ?? null, lessonTopic: lesson.topic ?? '',
          effectiveTopic: lesson.effectiveTopic ?? lesson.topic ?? '', lessonOtherTeacherName: lesson.otherTeacherName ?? '',
          overrideEntryId: null, overrideState: null, overrideNote: ''
        });
      }
    }
    return mapDayScheduleRows(rows);
  }
  async getWeekSchedule(weekStart, teacherId = null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(weekStart ?? ''))) throw new Error('Некоректна дата тижня.');
    const start = new Date(weekStart + 'T12:00:00');
    if (Number.isNaN(start.getTime()) || start.getDay() !== 1) throw new Error('Початок тижня має бути понеділком.');
    const result = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const day = new Date(start); day.setDate(start.getDate() + offset);
      const iso = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
      const rows = await this.getDaySchedule(iso, teacherId);
      result.push(...rows.map((row) => ({ ...row, day: iso })));
    }
    return result;
  }
  async getWeeklyScheduleForDate(day) {
    validateScheduleRange(day, day);
    return this.weeklyScheduleEntries
      .filter((entry) => entry.validFrom <= day && (!entry.validTo || entry.validTo >= day))
      .map((entry) => ({ ...entry }));
  }
  async getWeeklyScheduleInRange(from, to) {
    const range = validateScheduleRange(from, to);
    return this.weeklyScheduleEntries.filter((entry) =>
      entry.validFrom <= range.to && (!entry.validTo || entry.validTo >= range.from)
    ).map((entry) => ({ ...entry }));
  }
  async setWeeklySchedule(from, to, input) {
    const range = validateScheduleRange(from, to);
    const entries = validateWeeklyScheduleEntries(input, journals);
    const dayBefore = (value) => { const date = new Date(value + 'T12:00:00'); date.setDate(date.getDate() - 1); return localIsoDate(date); };
    const dayAfter = (value) => { const date = new Date(value + 'T12:00:00'); date.setDate(date.getDate() + 1); return localIsoDate(date); };
    const next = [];
    for (const entry of this.weeklyScheduleEntries) {
      if ((entry.validTo && entry.validTo < range.from) || entry.validFrom > range.to) { next.push(entry); continue; }
      if (entry.validFrom < range.from) next.push({ ...entry, validTo: dayBefore(range.from) });
      if (entry.validFrom <= range.to && (!entry.validTo || entry.validTo > range.to)) next.push({ ...entry, validFrom: dayAfter(range.to) });
    }
    this.weeklyScheduleEntries = [...next, ...entries.map((entry) => ({ ...entry, validFrom: range.from, validTo: range.to }))];
    return entries.length;
  }
  async getLessonPlanCounts(termId) {
    if (!this.settingsTerms.some((term) => term.id === termId)) throw new Error('Семестр не знайдено.');
    const counts = {};
    for (const journal of journals) counts[journal.id] = (mockPlanItems[journal.id + ':' + termId] ?? []).length;
    return counts;
  }
  async getBellSlots() {
    return Array.from({ length: 10 }, (_, index) => ({ number: index + 1, startsAt: null, endsAt: null }));
  }
  async getBellSlotsForDates(days = []) {
    const slots = await this.getBellSlots();
    return new Map([...new Set(days)].map((day) => [day, slots]));
  }
  getNumberedLessons(journalId) {
    const items = lessons[journalId] ?? [];
    const ordered = [...items].sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
    let next = 0;
    const positions = new Map();
    return ordered.map((lesson) => {
      const numbered = ['planned', 'held'].includes(lesson.status) && lesson.kind === 'regular';
      const term = this.settingsTerms.find((item) => lesson.date >= item.startsOn && lesson.date <= item.endsOn);
      const termId = term?.id === 'demo-term-2026-1' ? 'demo-term-1'
        : term?.id === 'demo-term-2026-2' ? 'demo-term-2'
        : term?.id ?? (lesson.date <= '2026-12-31' ? 'demo-term-1' : 'demo-term-2');
      const configuredKey = journalId + ':' + term?.id;
      const planItems = mockPlanItems[configuredKey] ?? mockPlanItems[journalId + ':' + termId] ?? [];
      const position = positions.get(termId) ?? 0;
      const usesPlan = lesson.kind === 'regular' && lesson.planItem === true && ['planned', 'held'].includes(lesson.status);
      const fixedId = lesson.status === 'held' ? mockLessonPlanLinks.get(lesson.id) ?? null : null;
      const planItem = usesPlan ? (planItems.find((item) => item.id === fixedId) ?? planItems[position]) : null;
      const planItemId = planItem?.id ?? fixedId;
      if (usesPlan) {
        positions.set(termId, position + 1);
        if (lesson.status === 'held' && planItemId) mockLessonPlanLinks.set(lesson.id, planItemId);
      }
      const topic = lesson.topic ?? '';
      return {
        ...lesson,
        ...resolveLessonWorkType(lesson.workType, planItem?.workType),
        planItemId,
        continuousNumber: numbered ? ++next : null,
        effectiveTopic: lesson.status === 'planned' && usesPlan ? topic.trim() || planItem?.topic || '' : topic
      };
    });
  }
  async getJournalSequence(journalId, termId = null, options = {}) {
    await this.syncHeldLessons(journalId);
    const terms = options.configured ? this.settingsTerms.map((term) => ({ ...term })) : [
      { id: 'demo-term-1', name: 'I семестр', startsOn: '2026-09-01', endsOn: '2026-12-31' },
      { id: 'demo-term-2', name: 'II семестр', startsOn: '2027-01-01', endsOn: '2027-05-31' }
    ];
    const slotsByDate = await this.getBellSlotsForDates((lessons[journalId] ?? []).map((lesson) => lesson.date));
    const all = this.getNumberedLessons(journalId).map((lesson) => {
      const term = terms.find((item) => lesson.date >= item.startsOn && lesson.date <= item.endsOn);
      const slot = (slotsByDate.get(lesson.date) ?? []).find((item) => item.number === Number(lesson.number));
      return { ...lesson, startsAt: slot?.startsAt ?? null, endsAt: slot?.endsAt ?? null, termId: term?.id ?? null };
    });
    const selected = terms.find((term) => term.id === termId);
    const filtered = selected ? all.filter((lesson) => lesson.date >= selected.startsOn && lesson.date <= selected.endsOn) : all;
    const usedPlanItems = new Set(all.filter((lesson) => lesson.status === 'held').map((lesson) => lesson.planItemId).filter(Boolean));
    const planItems = terms.flatMap((term) => (mockPlanItems[journalId + ':' + term.id] ?? []).map((item, index) => ({
      id: item.id, termId: term.id, position: index + 1, topic: item.topic,
      workType: item.workType ?? null, inUse: usedPlanItems.has(item.id)
    }))).filter((item) => !selected || item.termId === selected.id);
    return { lessons: filtered, terms, planItems };
  }
  async previewGenerateLessons(termId) {
    const terms = [
      { id: 'demo-term-1', name: 'I семестр', startsOn: '2026-09-01', endsOn: '2026-12-31' },
      { id: 'demo-term-2', name: 'II семестр', startsOn: '2027-01-01', endsOn: '2027-05-31' }
    ];
    const configuredTerm = this.settingsTerms.find((item) => item.id === termId);
    const term = configuredTerm ?? terms.find((item) => item.id === termId);
    if (!term) throw new Error('Оберіть семестр для формування уроків.');
    return journals.map((journal) => {
      const existing = (lessons[journal.id] ?? []).filter((lesson) =>
        lesson.kind === 'regular' && lesson.date >= term.startsOn && lesson.date <= term.endsOn
      );
      const planCount = configuredTerm ? (mockPlanItems[journal.id + ':' + termId] ?? []).length
        : term.id === 'demo-term-1' ? (mockPlanTopics[journal.id] ?? []).length : 0;
      const schedule = configuredTerm
        ? configuredGenerationSlots(term, journal.id, this.weeklyScheduleEntries, this.settingsCalendarDays, existing)
        : mockGenerationSlots(term, existing);
      const match = String(journal.className).match(/^(\d+)-(.+)$/);
      return {
        journalId: journal.id,
        classGrade: match ? Number(match[1]) : null,
        classLetter: match?.[2] ?? '',
        subjectName: journal.subject,
        toCreate: configuredTerm ? schedule.dates.length : Math.min(Math.max(planCount - existing.length, 0), schedule.dates.length),
        alreadyExist: existing.length,
        skippedCalendar: schedule.skippedCalendar,
        toRemove: 0,
        keptWithData: 0
      };
    });
  }
  async generateLessons(termId) {
    const preview = await this.previewGenerateLessons(termId);
    let created = 0, skippedExists = 0, skippedCalendar = 0, removed = 0, keptWithData = 0;
    const term = this.settingsTerms.find((item) => item.id === termId) ?? (termId === 'demo-term-1'
      ? { startsOn: '2026-09-01', endsOn: '2026-12-31' }
      : { startsOn: '2027-01-01', endsOn: '2027-05-31' });
    for (const row of preview) {
      const items = lessons[row.journalId] ?? (lessons[row.journalId] = []);
      const existing = items.filter((lesson) =>
        lesson.kind === 'regular' && lesson.date >= term.startsOn && lesson.date <= term.endsOn
      );
      const configured = this.settingsTerms.some((item) => item.id === termId);
      const schedule = configured ? configuredGenerationSlots(term, row.journalId, this.weeklyScheduleEntries, this.settingsCalendarDays, existing) : mockGenerationSlots(term, existing);
      for (const slot of schedule.dates.slice(0, row.toCreate)) {
        items.push({
          id: 'demo-generated-' + (++mockLessonId), date: configured ? slot.day : slot, number: configured ? slot.number : 1, topic: '',
          status: 'planned', kind: 'regular', workType: null, note: '',
          planItem: true, otherTeacherName: ''
        });
        created += 1;
      }
      skippedExists += row.alreadyExist;
      skippedCalendar += row.skippedCalendar;
      removed += row.toRemove;
      keptWithData += row.keptWithData;
    }
    return { created, skippedExists, skippedCalendar, removed, keptWithData };
  }
  async saveLessonPlan(journalId, termId, items) {
    const key = journalId + ':' + termId;
    const current = mockPlanItems[key] ?? [];
    const used = new Set(this.getNumberedLessons(journalId)
      .filter((lesson) => lesson.status === 'held')
      .map((lesson) => lesson.planItemId).filter(Boolean));
    if (current.some((item) => used.has(item.id) && !items.some((next) => next.id === item.id))) {
      const error = new Error('plan_item_in_use');
      error.code = 'plan_item_in_use';
      throw error;
    }
    const nextItems = items.map((item) => {
      const existing = item.id ? current.find((entry) => entry.id === item.id) : null;
      return { id: existing?.id ?? 'mock-plan-' + (++mockLessonId), topic: String(item.topic ?? '').trim(), workType: item.workType ?? null };
    });
    if (nextItems.some((item) => !item.topic)) throw new Error('Заповніть тему кожного пункту плану.');
    mockPlanItems[key] = nextItems;
    if (termId === 'demo-term-1') mockPlanTopics[journalId] = nextItems.map((item) => item.topic);
    return { saved: nextItems.length };
  }
  async getLessons(id, includeInactive = false) {
    return this.getNumberedLessons(id)
      .filter((lesson) => includeInactive || ['planned', 'held'].includes(lesson.status))
      .sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number);
  }
  async saveLessonHomework(lessonId, value) {
    const lesson = Object.values(lessons).flat().find((item) => item.id === lessonId);
    if (!lesson) throw new Error('Урок не знайдено.');
    const text = String(value ?? '').trim();
    if (text.length > 500) throw new Error('Домашнє завдання має містити до 500 символів.');
    lesson.homeworkText = text || null;
    return { id: lessonId, homeworkText: lesson.homeworkText };
  }
  async createLesson(journalId, { date, number, topic, kind = 'regular', otherTeacherName = '', note = '' }) {
    const items = lessons[journalId];
    if (!items) throw new Error('Журнал не знайдено.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? '')) || !Number.isInteger(Number(number)) || Number(number) < 1 || Number(number) > 10) {
      throw new Error('Вкажіть дату й номер уроку від 1 до 10.');
    }
    if (kind === 'extra' && !String(topic ?? '').trim()) { const error = new Error('extra_topic_required'); error.code = 'extra_topic_required'; throw error; }
    if (kind === 'substitution' && !String(topic ?? '').trim()) throw new Error('Вкажіть тему уроку.');
    if (kind === 'substitution' && !String(otherTeacherName).trim()) throw new Error('Укажіть ПІП учителя, якого замінюєте.');
    if (!['regular', 'extra', 'substitution'].includes(kind)) throw new Error('Оберіть вид уроку.');
    if (items.some((lesson) => lesson.date === date && lesson.number === Number(number))) {
      throw new Error('У цьому журналі вже є урок на цю дату в цей час за розкладом.');
    }
    const lesson = { id: `demo-${Date.now()}-${++mockLessonId}`, date, number: Number(number), topic: String(topic ?? '').trim(),
      status: 'planned', kind, workType: null, note: String(note ?? '').trim(), planItem: kind === 'regular',
      otherTeacherName: kind === 'substitution' ? String(otherTeacherName).trim() : '' };
    items.push(lesson);
    return { ...lesson };
  }
  async updateLesson(lessonId, { date, number, topic, kind, otherTeacherName = '', note = '' }) {
    const entry = Object.entries(lessons).find(([, items]) => items.some((lesson) => lesson.id === lessonId));
    if (!entry) throw new Error('Урок не знайдено.');
    const [, items] = entry;
    const lesson = items.find((item) => item.id === lessonId);
    const nextKind = kind ?? lesson.kind;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? '')) || !Number.isInteger(Number(number)) || Number(number) < 1 || Number(number) > 10) {
      throw new Error('Вкажіть дату й номер уроку від 1 до 10.');
    }
    if (nextKind === 'extra' && !String(topic ?? '').trim()) { const error = new Error('extra_topic_required'); error.code = 'extra_topic_required'; throw error; }
    if (nextKind === 'substitution' && !String(topic ?? '').trim()) throw new Error('Вкажіть тему уроку.');
    if (nextKind === 'substitution' && !String(otherTeacherName).trim()) throw new Error('Укажіть ПІП учителя, якого замінюєте.');
    if (kind !== undefined && (lesson.kind === 'substitution' || kind === 'substitution') && lesson.kind !== kind) {
      const error = new Error('kind_not_switchable'); error.code = 'kind_not_switchable'; throw error;
    }
    if (items.some((item) => item.id !== lessonId && item.date === date && item.number === Number(number))) {
      throw new Error('У цьому журналі вже є урок на цю дату в цей час за розкладом.');
    }
    const nextPlanItem = lesson.status === 'planned' ? nextKind === 'regular' : lesson.planItem === true;
    Object.assign(lesson, { date, number: Number(number), topic: String(topic ?? '').trim(), note: String(note ?? '').trim(), kind: nextKind, planItem: nextPlanItem });
    lesson.otherTeacherName = nextKind === 'substitution' ? String(otherTeacherName).trim() : '';
    return { ...lesson };
  }
  async getLessonDeleteGuard(lessonId) {
    const lesson = Object.values(lessons).flat().find((item) => item.id === lessonId)
      ?? Object.values(mockOutOfScheduleLessons).flat().find((item) => item.id === lessonId);
    if (!lesson) throw new Error('Урок не знайдено.');
    const studentRecords = Object.values(records[lessonId] ?? {});
    const assessmentCount = studentRecords.reduce((total, record) => total + (record.assessments?.length ?? 0), 0);
    return { status: lesson.status ?? 'planned', recordCount: studentRecords.length, assessmentCount, topicMarkCount: 0,
      hasMarks: lessonWindowHasMarks({ students: students.map((student) => ({ record: records[lessonId]?.[student.id] ?? null })) }) };
  }
  async deleteLesson(lessonId) {
    const entry = Object.entries(lessons).find(([, items]) => items.some((lesson) => lesson.id === lessonId));
    if (!entry) throw new Error('Урок не знайдено.');
    const guard = await this.getLessonDeleteGuard(lessonId);
    if (guard.status === 'held' || guard.hasMarks) {
      const error = new Error('lesson_delete_forbidden: проведений урок або урок із позначками не можна видалити. Скасуйте урок замість видалення.');
      error.code = 'lesson_delete_forbidden';
      throw error;
    }
    const [, items] = entry;
    items.splice(items.findIndex((lesson) => lesson.id === lessonId), 1);
    delete records[lessonId];
    return { id: lessonId };
  }
  async restoreLesson(lessonId) {
    const lesson = Object.values(lessons).flat().find((item) => item.id === lessonId);
    if (!lesson) throw new Error('Урок не знайдено.');
    if (!['cancelled', 'replaced', 'held'].includes(lesson.status)) {
      const error = new Error('lesson_restore_forbidden: цей урок не можна повернути.');
      error.code = 'lesson_restore_forbidden';
      throw error;
    }
    if (lesson.status === 'held') {
      const guard = await this.getLessonDeleteGuard(lessonId);
      if (guard.hasMarks) {
        const error = new Error('lesson_restore_forbidden: проведений урок із позначками не можна повернути в заплановані.');
        error.code = 'lesson_restore_forbidden';
        throw error;
      }
      lesson.planItem = false;
    }
    const hasMarks = (await this.getLessonDeleteGuard(lessonId)).hasMarks;
    const restoredStatus = ['cancelled', 'replaced'].includes(lesson.status)
      && hasMarks && lesson.date < localIsoDate() ? 'held' : 'planned';
    lesson.status = restoredStatus;
    lesson.otherTeacherName = '';
    lesson.statusFromOverride = false;
    return { id: lessonId, status: restoredStatus };
  }

  async markLessonHeld(lessonId) {
    const lesson = Object.values(lessons).flat().find((item) => item.id === lessonId);
    if (!lesson) throw new Error('Не вдалося позначити урок проведеним. Перевірте доступ і повторіть спробу.');
    if (lesson.date > localIsoDate()) {
      const error = new Error('lesson_hold_future: майбутній урок не можна позначити проведеним.');
      error.code = 'lesson_hold_future';
      throw error;
    }
    const planned = this.getNumberedLessons(Object.keys(lessons).find((journalId) => lessons[journalId].some((item) => item.id === lessonId)))
      .find((item) => item.id === lessonId);
    if (lesson.planItem === true && !String(lesson.topic ?? '').trim()) lesson.topic = planned?.effectiveTopic ?? '';
    lesson.status = 'held';
    return { id: lessonId, status: 'held' };
  }
  async setLessonStatus(lessonId, status, note = '') {
    const lesson = Object.values(lessons).flat().find((item) => item.id === lessonId);
    if (!lesson) throw new Error('Урок не знайдено.');
    if (!['cancelled', 'replaced'].includes(status) || (status === 'replaced' && lesson.kind !== 'regular') || String(note ?? '').length > 300) {
      throw new Error('Не вдалося змінити статус уроку. Перевірте дані та права доступу.');
    }
    if (status === 'cancelled' || status === 'replaced') {
      const journalId = Object.keys(lessons).find((id) => lessons[id].some((item) => item.id === lessonId));
      const planned = this.getNumberedLessons(journalId).find((item) => item.id === lessonId);
      if (lesson.planItem === true && !String(lesson.topic ?? '').trim()) lesson.topic = planned?.effectiveTopic ?? '';
      lesson.planItem = false;
    }
    lesson.status = status;
    lesson.note = String(note ?? '').trim();
    return { id: lessonId, status, note: lesson.note };
  }
  async setLessonWorkType(lessonId, workType) {
    const lesson = Object.values(lessons).flat().find((item) => item.id === lessonId);
    if (!lesson) throw new Error('Урок не знайдено.');
    if (![null, 'independent', 'control'].includes(workType)) {
      throw new Error('Не вдалося змінити тип уроку. Перевірте дані та права доступу.');
    }
    lesson.workType = workType;
    return { id: lessonId, workType };
  }
  async getQuickJournalRecord(journalId, lessonId, studentId) {
    const window = await this.getLessonWindow(lessonId, journalId);
    const student = window.students.find((item) => item.id === studentId && item.isActive !== false);
    if (!student) throw new Error('Учня або урок не знайдено.');
    return { date: window.lesson.date, number: window.lesson.number, status: window.lesson.status, record: student.record };
  }
  async saveLessonRecord(lessonId, studentId, values) {
    const record = records[lessonId]?.[studentId];
    const currentAssessments = record?.assessments ?? values.assessments ?? [];
    if (values.isAbsent && currentAssessments.length) {
      throw new Error('Спершу видаліть оцінки, потім позначайте учня відсутнім.');
    }
    if (values.boardRefused && currentAssessments.some((assessment) => assessment.kind === 'board')) {
      throw new Error('Спочатку видаліть оцінку за дошку, а потім позначайте відмову.');
    }
    const assessments = record?.assessments ?? [];
    if (!records[lessonId]) records[lessonId] = {};
    records[lessonId][studentId] = values.isAbsent
      ? { isAbsent: true, homework: null, hasNotebook: null, hasTextbook: null, notTakingNotes: null, boardRefused: false, lateMinutes: null, behavior: [], exits: [], assessments }
      : { ...values, assessments };
  }
  async createAssessment({ lessonId, studentId, value, kind, boardRefused = false, isAbsent = false }) {
    const assessment = { value, kind };
    const existingRecord = records[lessonId]?.[studentId];
    if (isAbsent || existingRecord?.isAbsent) throw new Error('Для відсутнього учня спочатку зніміть позначку «н».');
    if ((boardRefused || existingRecord?.boardRefused) && assessment.kind === 'board') throw new Error('Спочатку зніміть відмову біля дошки, потім додайте оцінку за дошку.');
    if (!Number.isInteger(Number(assessment.value)) || Number(assessment.value) < 1 || Number(assessment.value) > 12) throw new Error('Оцінка має бути від 1 до 12.');
    if (!records[lessonId]) records[lessonId] = {};
    const record = existingRecord ?? { isAbsent: false, behavior: [], exits: [], assessments: [] };
    record.assessments ??= [];
    const created = { id: `mock-assessment-${mockAssessmentId++}`, value: Number(assessment.value), kind: assessment.kind };
    record.assessments.push(created);
    records[lessonId][studentId] = record;
    return { ...created };
  }
  async updateAssessment({ lessonId, studentId, assessmentId, value, kind, boardRefused = false, isAbsent = false }) {
    const changes = { value, kind };
    const existingRecord = records[lessonId]?.[studentId];
    if (isAbsent || existingRecord?.isAbsent) throw new Error('Для відсутнього учня спочатку зніміть позначку «н».');
    if ((boardRefused || existingRecord?.boardRefused) && changes.kind === 'board') throw new Error('Спочатку зніміть відмову біля дошки, потім додайте оцінку за дошку.');
    if (!Number.isInteger(Number(changes.value)) || Number(changes.value) < 1 || Number(changes.value) > 12) throw new Error('Оцінка має бути від 1 до 12.');
    const assessment = records[lessonId]?.[studentId]?.assessments?.find((item) => item.id === assessmentId);
    if (!assessment) throw new Error('Оцінку не знайдено.');
    Object.assign(assessment, { value: Number(changes.value), kind: changes.kind });
  }
  async deleteAssessment({ lessonId, studentId, assessmentId }) {
    const record = records[lessonId]?.[studentId];
    if (!record) return;
    record.assessments = (record.assessments ?? []).filter((item) => item.id !== assessmentId);
  }

  async setJournalMark(assessmentId) {
    for (const lessonRecords of Object.values(records)) {
      for (const record of Object.values(lessonRecords ?? {})) {
        const assessment = (record.assessments ?? []).find((item) => item.id === assessmentId);
        if (!assessment) continue;
        if (record.isAbsent) throw new Error('Для відсутнього учня не можна обрати оцінку.');
        for (const item of record.assessments) item.inJournal = item.id === assessmentId;
        return;
      }
    }
    throw new Error('Оцінку не знайдено.');
  }
  async clearJournalMark(lessonId, studentId) {
    const record = records[lessonId]?.[studentId];
    for (const assessment of record?.assessments ?? []) assessment.inJournal = false;
  }
  async getSummaryJournalData(journalId, term, schoolYear) {
    const absences = {}, marks = {};
    const all = this.getNumberedLessons(journalId);
    for (const student of students) {
      const entries = {};
      for (const lesson of all) entries[lesson.id + ':' + student.id] = records[lesson.id]?.[student.id] ?? {};
      absences[student.id] = countTermAbsences(all, entries, student.id, term);
    }
    for (const [key, value] of this.summaryMarks ?? []) {
      if (key.startsWith(journalId + ':')) marks[key.slice(journalId.length + 1)] = value;
    }
    return { absences, marks };
  }
  async saveSummaryMark(journalId, studentId, scope, input) {
    const value = validateTopicGrade(input);
    this.summaryMarks ??= new Map();
    const key = journalId + ':' + summaryKey(studentId, scope);
    if (value == null) this.summaryMarks.delete(key);
    else this.summaryMarks.set(key, value);
    return value;
  }
  async getTopicJournalData(journalId, lessons) {
    const allowed = new Set(lessons.map((lesson) => lesson.id));
    const result = { records: {}, marks: {}, weights: {} };
    for (const [lessonId, students] of Object.entries(records)) {
      if (!allowed.has(lessonId)) continue;
      for (const [studentId, record] of Object.entries(students))
        result.records[lessonId + ':' + studentId] = structuredClone(record);
    }
    for (const [key, mark] of this.topicMarks ?? []) if (allowed.has(key.split(':')[0])) result.marks[key] = { ...mark };
    for (const [id, weight] of this.topicWeights ?? []) if (allowed.has(id)) result.weights[id] = weight;
    return result;
  }
  async saveTopicMark(lessonId, studentId, input) {
    const mark = normalizeTopicMark(input);
    if (!Object.keys(lessons).some((id) => topicRanges(this.getNumberedLessons(id)).has(lessonId)))
      throw Error('Оберіть контрольний урок.');
    this.topicMarks ??= new Map();
    const key = lessonId + ':' + studentId;
    if (hasTopicMark(mark)) this.topicMarks.set(key, { ...mark });
    else this.topicMarks.delete(key);
    return mark;
  }
  async saveControlWeight(lessonId, value) {
    const weight = validateControlWeight(value);
    if (!Object.keys(lessons).some((id) => topicRanges(this.getNumberedLessons(id)).has(lessonId)))
      throw Error('Оберіть контрольний урок.');
    this.topicWeights ??= new Map();
    this.topicWeights.set(lessonId, weight);
    return weight;
  }
  async getJournalGrid({ journalId, from, to }) {
    const items = this.getNumberedLessons(journalId).filter((lesson) => lesson.date >= from && lesson.date <= to && ['planned', 'held'].includes(lesson.status));
    const rows = [];
    for (const lesson of items) for (const student of students) {
      const record = records[lesson.id]?.[student.id] ?? {};
      const assessments = (record.assessments ?? []).map((assessment, index) => ({
        id: assessment.id ?? `mock-${lesson.id}-${student.id}-${index}`,
        value: assessment.value, kind: assessment.kind, in_journal: Boolean(assessment.inJournal)
      }));
      const selected = assessments.find((assessment) => assessment.in_journal);
      rows.push({ lesson_id: lesson.id, journal_id: journalId, lesson_date: lesson.date,
        lesson_number: lesson.number, lesson_continuous_number: lesson.continuousNumber, topic: lesson.effectiveTopic ?? lesson.topic, lesson_status: lesson.status,
        lesson_kind: lesson.kind, lesson_other_teacher_name: lesson.otherTeacherName ?? '', lesson_work_type: lesson.workType, lesson_note: lesson.note,
        student_id: student.id, full_name: student.fullName, is_active: true,
        is_absent: Boolean(record.isAbsent), assessments, journal_value: selected?.value ?? null });
    }
    return buildJournalGrid(rows, items);
  }
  async getLessonWindow(lessonId, journalId) {
    const journal = journals.find((x) => x.id === journalId);
    let lesson = this.getNumberedLessons(journalId).find((x) => x.id === lessonId)
      ?? (mockOutOfScheduleLessons[journalId] ?? []).find((x) => x.id === lessonId);
    if (!lesson && journal && String(lessonId).startsWith('demo-day-')) {
      const match = String(lessonId).match(/^demo-day-(\d{4}-\d{2}-\d{2})-(.+)-(\d+)$/);
      if (match && match[2] === journalId) {
        const day = match[1], number = Number(match[3]);
        const topicIndex = (lessons[journalId] ?? []).filter((item) => item.planItem === true && item.date <= day).length;
        lesson = { id: lessonId, date: day, number, topic: '', status: day < localIsoDate() ? 'held' : 'planned',
          kind: 'regular', workType: null, note: '', otherTeacherName: '', planItem: true,
          continuousNumber: null, effectiveTopic: mockPlanTopics[journalId]?.[topicIndex] ?? '' };
      }
    }
    if (!journal || !lesson) throw Error('Урок не знайдено.');
    return {
      journal, lesson: { ...lesson }, behaviorMarks,
      students: students.map((student) => ({
        ...student,
        record: records[lessonId]?.[student.id] ? structuredClone(records[lessonId][student.id]) : null
      }))
    };
  }
  async getTerms() { return this.settingsTerms.map((term) => ({ ...term })); }
  async saveTerm(values) {
    const term = validateTerm(values, this.settingsTerms);
    if (term.id) {
      const index = this.settingsTerms.findIndex((item) => item.id === term.id);
      if (index < 0) throw new Error('Семестр не знайдено.');
      this.settingsTerms[index] = term;
      return { ...term };
    }
    const saved = { ...term, id: 'demo-term-' + (++this.settingsId) };
    this.settingsTerms.push(saved);
    this.settingsTerms.sort((a, b) => a.schoolYear - b.schoolYear || a.number - b.number);
    return { ...saved };
  }
  async getCalendarDays(from = null, to = null) {
    return this.settingsCalendarDays.filter((row) => (!from || row.day >= from) && (!to || row.day <= to)).map((row) => ({ ...row }));
  }
  async saveCalendarDaysRange(values) {
    const rows = expandCalendarRange(values);
    for (const row of rows) {
      const index = this.settingsCalendarDays.findIndex((item) => item.day === row.day);
      if (index < 0) this.settingsCalendarDays.push({ ...row });
      else this.settingsCalendarDays[index] = { ...row };
    }
    this.settingsCalendarDays.sort((a, b) => a.day.localeCompare(b.day));
    return rows.map((row) => ({ ...row }));
  }
  async deleteCalendarDay(day) {
    this.settingsCalendarDays = this.settingsCalendarDays.filter((row) => row.day !== day);
  }
  async getBellScheduleForYear(schoolYear) {
    const terms = this.settingsTerms.filter((term) => term.schoolYear === Number(schoolYear)).sort((a, b) => a.number - b.number);
    const slots = (this.settingsBellSlots.get(Number(schoolYear)) ?? []).map((slot) => ({ ...slot }));
    return { terms: terms.map((term) => ({ ...term })), slots, slotsByTerm: Object.fromEntries(terms.map((term) => [term.id, slots.map((slot) => ({ ...slot }))])) };
  }
  async saveBellScheduleForYear(schoolYear, values) {
    const terms = this.settingsTerms.filter((term) => term.schoolYear === Number(schoolYear));
    if (terms.length !== 2) throw new Error('Спершу створіть обидва семестри навчального року.');
    const slots = validateBellSlots(values);
    this.settingsBellSlots.set(Number(schoolYear), slots.map((slot) => ({ ...slot })));
    return slots.map((slot) => ({ ...slot }));
  }
  async getBellExceptions(from = null, to = null) {
    return this.settingsBellExceptions.filter((item) => (!from || item.day >= from) && (!to || item.day <= to)).map((item) => ({ ...item, slots: item.slots.map((slot) => ({ ...slot })) }));
  }
  async saveBellException(values) {
    const day = String(values.day ?? ''), name = String(values.name ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Вкажіть дату скороченого дня.');
    if (name.length > 100) throw new Error('Назва має містити до 100 символів.');
    const slots = validateBellSlots(values.slots);
    const item = { day, name, slots };
    const index = this.settingsBellExceptions.findIndex((row) => row.day === day);
    if (index < 0) this.settingsBellExceptions.push(item);
    else this.settingsBellExceptions[index] = item;
    this.settingsBellExceptions.sort((a, b) => a.day.localeCompare(b.day));
    return { ...item, slots: slots.map((slot) => ({ ...slot })) };
  }
  async deleteBellException(day) { this.settingsBellExceptions = this.settingsBellExceptions.filter((item) => item.day !== day); }
  async generateLessonsPreview(termId) {
    if (!this.settingsTerms.some((term) => term.id === termId)) throw new Error('Семестр не знайдено.');
    return this.previewGenerateLessons(termId);
  }
}

export { SupabaseJournalRepository };

export function createRepository(config = globalThis.window?.SCHOOL_JOURNAL_CONFIG ?? {}) {
  return config.dataSource === 'supabase'
    ? new SupabaseJournalRepository(config)
    : new MockJournalRepository();
}

// Synthetic grid examples: absences, multiple assessments, and explicit journal selections.
records['alg-13']['student-01'].assessments = [
  { id: 'demo-a1', value: 11, kind: 'current', inJournal: true },
  { id: 'demo-a2', value: 10, kind: 'independent', inJournal: false }
];
records['alg-13']['student-02'].assessments = [
  { id: 'demo-a3', value: 8, kind: 'current', inJournal: true },
  { id: 'demo-a4', value: 9, kind: 'control', inJournal: false }
];
records['alg-11'] ??= {};
for (const studentId of ['student-03', 'student-06', 'student-12']) {
  records['alg-11'][studentId] = { isAbsent: true, assessments: [], behavior: [], exits: [] };
}
records['alg-11']['student-04'] = { isAbsent: false, assessments: [
  { id: 'demo-a5', value: 12, kind: 'independent', inJournal: true },
  { id: 'demo-a6', value: 10, kind: 'current', inJournal: false }
] };
