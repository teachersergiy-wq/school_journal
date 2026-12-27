import { validateTopicGrade } from './topic-columns.js';

export function termColumns(term) {
  if (!term) return [];
  const first = [{ field: 'absences', label: 'Пропуски' }, { field: 'average', label: 'сер.' }];
  return term.number === 1
    ? [...first, { field: 'term', label: 'І семестр' }]
    : [...first, { field: 'term', label: 'ІІ семестр' }, { field: 'yearAverage', label: 'сер.' }, { field: 'year', label: 'Рік' }];
}

export function countTermAbsences(lessons, records, studentId, term) {
  if (!term) return 0;
  return lessons.filter((lesson) => lesson.date >= term.startsOn && lesson.date <= term.endsOn &&
    ['planned', 'held'].includes(lesson.status) && records[lesson.id + ':' + studentId]?.isAbsent).length;
}

export function summaryScope(field, term, schoolYear) {
  if (field === 'term' && term?.id) return { termId: term.id, schoolYear: null };
  if (field === 'year' && schoolYear != null && Number.isInteger(Number(schoolYear))) return { termId: null, schoolYear: Number(schoolYear) };
  throw Error('Оберіть період підсумку.');
}

export function mapSummaryMark(row) {
  return { studentId: row.student_id, termId: row.term_id ?? null,
    schoolYear: row.school_year == null ? null : Number(row.school_year), value: Number(row.value) };
}

export function summaryKey(studentId, scope) {
  return studentId + ':' + (scope.termId ? 'term:' + scope.termId : 'year:' + scope.schoolYear);
}
