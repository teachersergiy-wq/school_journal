export const topicFields = {
  notebook: 'manualNotebookGrade',
  behavior: 'manualBehaviorGrade',
  homework: 'manualHomeworkGrade',
  topic: 'manualTopicGrade',
  makeup: 'makeupGrade'
};

export function validateTopicGrade(value) {
  if (value == null || String(value).trim() === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 12) throw Error('Введіть цілу оцінку від 1 до 12.');
  return n;
}

export function validateControlWeight(value) {
  if (value == null || String(value).trim() === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 99.9 || Math.abs(n * 10 - Math.round(n * 10)) > 1e-8)
    throw Error('Вага має бути більшою за 0, до 99,9, з однією десятковою цифрою.');
  return n;
}

export function normalizeTopicMark(mark = {}) {
  return Object.fromEntries(Object.values(topicFields).map((field) => [field, validateTopicGrade(mark[field])]));
}

export function hasTopicMark(mark) {
  return Object.values(topicFields).some((field) => mark?.[field] != null);
}

const whole = (n) => Math.max(1, Math.floor(n + 0.5 + 1e-9));

export function topicRanges(lessons) {
  const regular = lessons.filter((l) => l.kind === 'regular' && ['planned', 'held'].includes(l.status))
    .sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number || a.id.localeCompare(b.id));
  const ranges = new Map();
  let start = 0;
  regular.forEach((lesson, index) => {
    if (lesson.workType !== 'control') return;
    ranges.set(lesson.id, { control: lesson, lessons: regular.slice(start, index + 1) });
    start = index + 1;
  });
  return ranges;
}

export function calculateTopic(range, studentId, records = {}, manual = {}) {
  const mark = normalizeTopicMark(manual);
  const control = range.control;
  const attended = range.lessons.map((lesson) => ({ lesson, record: records[lesson.id + ':' + studentId] ?? {} }))
    .filter(({ lesson, record }) => lesson.status === 'held' && !record.isAbsent);
  const n = attended.length;
  let notebook = 0, writing = 0, homework = 0, quiet = 0, sum = 0, count = 0;
  const components = [];
  for (const { lesson, record } of attended) {
    notebook += record.hasNotebook === false ? 0 : 1;
    writing += record.notTakingNotes === true ? 0 : 1;
    homework += record.homework === 'not_done' ? 0 : record.homework === 'partial' ? 0.5 : 1;
    quiet += (record.behavior?.length || record.boardRefused) ? 0 : 1;
    // The journal cell on the control lesson is the control grade, regardless of assessment kind.
    // It must never also contribute to the ordinary lesson-grade sum.
    if (lesson.id === control.id) continue;
    const selected = record.assessments?.find((a) => a.inJournal);
    const grade = selected?.value ?? record.journalValue;
    if (grade != null && selected?.kind !== 'control' && record.journalKind !== 'control') {
      const numericGrade = Number(grade);
      sum += numericGrade; count++;
      components.push({ lessonId: lesson.id, date: lesson.date,
        number: lesson.continuousNumber, grade: numericGrade, weight: 1, type: 'lesson' });
    }
  }
  const controlRecord = records[control.id + ':' + studentId] ?? {};
  const controlCell = controlRecord.assessments?.find((a) => a.inJournal)?.value
    ?? controlRecord.journalValue ?? null;
  const controls = (controlRecord.assessments ?? []).filter((a) => a.kind === 'control');
  const original = control.status === 'held' && !controlRecord.isAbsent
    ? controlCell ?? (controls.find((a) => a.inJournal) ?? controls[0])?.value ?? null : null;
  const controlGrade = control.status === 'held' ? mark.makeupGrade ?? original : null;
  const weight = Number(control.controlWeight ?? 1.5);
  if (controlGrade != null && control.status === 'held') components.push({
    lessonId: control.id, date: control.date, number: control.continuousNumber,
    grade: Number(controlGrade), weight, type: mark.makeupGrade != null ? 'makeup' : 'control'
  });
  const weightedSum = sum + (controlGrade != null && control.status === 'held' ? weight * Number(controlGrade) : 0);
  const weightSum = count + (controlGrade != null && control.status === 'held' ? weight : 0);
  const average = control.status !== 'held' || !n ? null : controlGrade != null ? weightedSum / weightSum
    : count ? sum / count : null;
  const reason = control.status !== 'held' ? 'Контрольна ще не проведена.'
    : average == null ? (!n && range.lessons.some((lesson) => lesson.status === 'held')
      ? 'Учень відсутній на всіх проведених уроках теми.'
      : controlRecord.isAbsent ? 'н — учень відсутній на контрольній; інших оцінок для середньої немає.'
        : 'Немає оцінок, які враховуються.') : null;
  const calculated = {
    notebook: n ? whole(4 * (notebook + writing + homework) / n) : null,
    behavior: n ? whole(12 * quiet / n) : null,
    homework: n ? whole(12 * homework / n) : null,
    average,
    topic: average == null ? null : whole(average)
  };
  const values = { ...calculated };
  for (const key of ['notebook', 'behavior', 'homework', 'topic'])
    values[key] = mark[topicFields[key]] ?? calculated[key];
  return { calculated, values, manual: mark, n,
    breakdown: { components, weightedSum, weightSum, average, reason } };
}

export function mapTopicMark(row) {
  return {
    manualNotebookGrade: row?.manual_notebook_grade ?? null,
    manualBehaviorGrade: row?.manual_behavior_grade ?? null,
    manualHomeworkGrade: row?.manual_homework_grade ?? null,
    manualTopicGrade: row?.manual_topic_grade ?? null,
    makeupGrade: row?.makeup_grade ?? null
  };
}

export function topicMarkRow(mark) {
  const m = normalizeTopicMark(mark);
  return { manual_notebook_grade: m.manualNotebookGrade, manual_behavior_grade: m.manualBehaviorGrade,
    manual_homework_grade: m.manualHomeworkGrade, manual_topic_grade: m.manualTopicGrade, makeup_grade: m.makeupGrade };
}

export function topicWindowRecord(row) {
  const assessments = typeof row.assessments === 'string' ? JSON.parse(row.assessments) : row.assessments ?? [];
  return { isAbsent: Boolean(row.is_absent), homework: row.homework, hasNotebook: row.has_notebook,
    notTakingNotes: row.not_taking_notes, boardRefused: row.board_refused,
    behavior: Array.isArray(row.behavior_codes) ? row.behavior_codes : [],
    journalValue: row.journal_value, journalKind: row.journal_kind,
    assessments: assessments.map((a) => ({ value: Number(a.value), kind: a.kind,
      inJournal: Boolean(a.in_journal || (a.id && a.id === row.journal_assessment_id)) })) };
}
