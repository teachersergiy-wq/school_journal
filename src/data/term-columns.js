import { validateTopicGrade, calculateTopic } from './topic-columns.js';

export function termColumns(term) {
  if (!term) return [];
  const first = [
    { field: 'absences', label: 'Пропуски' },
    { field: 'average', label: term.number === 1 ? 'сер. І семестр' : 'сер. ІІ семестр' },
    { field: 'term', label: term.number === 1 ? 'І семестр' : 'ІІ семестр' }
  ];
  return term.number === 1
    ? first
    : [...first,
      { field: 'yearAverage', label: 'сер. рік' },
      { field: 'topicYearAverage', label: 'сер. тем. рік' },
      { field: 'year', label: 'Рік' }];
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

export function roundSummaryGrade(value) {
  return value == null || !Number.isFinite(Number(value)) ? null : Math.max(1, Math.floor(Number(value) + 0.5 + 1e-9));
}

export function formatAverage(value) {
  if (value == null || !Number.isFinite(Number(value))) return '';
  return (Math.trunc(Number(value) * 100 + 1e-9) / 100).toFixed(2).replace('.', ',');
}

export function calculateSemesterSummary(studentId, term, ranges, topicData = {}) {
  let weight = 0.95, weightedSum = 0, weightSum = 0, missing = 0;
  const grades = [];
  const controls = [...(ranges?.values?.() ?? [])].map((range) => range.control)
    .filter((control) => control.date >= term.startsOn && control.date <= term.endsOn)
    .sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number || a.id.localeCompare(b.id));
  for (const control of controls) {
    const key = control.id + ':' + studentId;
    const manual = topicData.marks?.[key]?.manualTopicGrade;
    let grade = manual == null ? null : Number(manual);
    if (manual == null && control.status === 'held') {
      const range = ranges.get(control.id);
      const withWeight = { ...range, control: { ...range.control, controlWeight: topicData.weights?.[control.id] } };
      grade = calculateTopic(withWeight, studentId, topicData.records, topicData.marks?.[key]).calculated.topic;
    }
    // A not-yet-held control without a manual thematic grade is neither a grade nor a missing topic.
    if (manual == null && control.status !== 'held') continue;
    if (grade == null) { missing++; continue; }
    grades.push(grade);
    weightedSum += grade * weight;
    weightSum += weight;
    weight += 0.05;
  }
  return { average: missing >= 3 || weightSum === 0 ? null : weightedSum / weightSum, missing, grades };
}

export function calculateSummaryAverages(studentIds, terms, selectedTerm, schoolYear, ranges, topicData, marks = {}) {
  const orderedTerms = [...terms].sort((a, b) => a.number - b.number);
  const averages = {};
  for (const studentId of studentIds) {
    const byTerm = new Map(orderedTerms.map((term) => [term.id,
      calculateSemesterSummary(studentId, term, ranges, topicData)]));
    const selected = byTerm.get(selectedTerm?.id) ?? { average: null, missing: 0, grades: [] };
    const first = orderedTerms.find((term) => term.number === 1);
    const second = orderedTerms.find((term) => term.number === 2);
    const firstStats = first ? byTerm.get(first.id) : null;
    const secondStats = second ? byTerm.get(second.id) : null;
    const firstManual = first ? marks[summaryKey(studentId, { termId: first.id })] : null;
    const secondManual = second ? marks[summaryKey(studentId, { termId: second.id })] : null;
    const firstGrade = firstManual ?? roundSummaryGrade(firstStats?.average);
    const secondGrade = secondManual ?? roundSummaryGrade(secondStats?.average);
    const yearAverage = firstGrade != null && secondGrade != null
      ? (firstGrade + secondGrade * 1.05) / 2.05 : null;
    const yearManual = schoolYear == null ? null : marks[summaryKey(studentId, { termId: null, schoolYear })];
    const topicYearAverage = firstStats && secondStats && firstStats.missing < 3 && secondStats.missing < 3
      ? [...firstStats.grades, ...secondStats.grades].length
        ? [...firstStats.grades, ...secondStats.grades].reduce((sum, grade) => sum + grade, 0) /
          [...firstStats.grades, ...secondStats.grades].length
        : null
      : null;
    const termManual = selectedTerm ? marks[summaryKey(studentId, { termId: selectedTerm.id })] : null;
    averages[studentId] = {
      termAverage: selected.average,
      termGrade: termManual ?? roundSummaryGrade(selected.average),
      yearAverage,
      topicYearAverage,
      yearGrade: yearManual ?? roundSummaryGrade(yearAverage)
    };
  }
  return averages;
}
