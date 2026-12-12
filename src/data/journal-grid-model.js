export function isHighlightedLesson(workType) {
  return workType === 'independent' || workType === 'control';
}

export function workTypeLabel(workType) {
  if (workType === 'independent') return 'самостійна робота';
  if (workType === 'control') return 'контрольна робота';
  return '';
}

export function filterVisibleLessons(grid, { today, showFuture = false } = {}) {
  const lessons = (grid?.lessons ?? []).filter((lesson) => {
    if (lesson.status === 'held') return true;
    if (lesson.status !== 'planned') return false;
    return showFuture || String(lesson.date ?? '') <= String(today ?? '');
  });
  return { ...grid, lessons };
}

export function getJournalCell(row) {
  const isAbsent = Boolean(row?.is_absent);
  return { isAbsent, mark: isAbsent ? 'н' : row?.journal_value ?? null };
}

export function buildJournalGrid(rows = []) {
  const lessons = new Map();
  const students = new Map();
  const cells = {};
  for (const row of rows) {
    if (!row?.lesson_id || !row?.student_id) continue;
    const lesson = lessons.get(row.lesson_id) ?? {
      id: row.lesson_id, date: row.lesson_date, number: Number(row.lesson_number),
      topic: row.topic ?? '', status: row.lesson_status ?? 'planned',
      kind: row.lesson_kind ?? 'regular', workType: row.lesson_work_type ?? null,
      note: row.lesson_note ?? '', highlighted: false
    };
    lesson.highlighted = isHighlightedLesson(lesson.workType);
    lessons.set(row.lesson_id, lesson);
    if (row.is_active !== false) students.set(row.student_id, {
      id: row.student_id, fullName: String(row.full_name ?? '')
    });
    cells[`${row.lesson_id}:${row.student_id}`] = getJournalCell(row);
  }
  const orderedStudents = [...students.values()].sort((a, b) =>
    a.fullName.localeCompare(b.fullName, 'uk') || a.id.localeCompare(b.id)
  ).map((student, index) => ({ ...student, number: index + 1 }));
  return {
    lessons: [...lessons.values()].sort((a, b) =>
      a.date.localeCompare(b.date) || a.number - b.number || a.id.localeCompare(b.id)
    ),
    students: orderedStudents,
    cells
  };
}

export function filterJournalGridByMonth(grid, month) {
  return { ...grid, lessons: grid.lessons.filter((lesson) => lesson.date?.slice(0, 7) === month) };
}
