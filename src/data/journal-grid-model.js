export function isHighlightedLesson(assessments) {
  return (Array.isArray(assessments) ? assessments : []).some((item) =>
    item?.kind === 'independent' || item?.kind === 'control'
  );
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
    const assessments = Array.isArray(row.assessments) ? row.assessments : [];
    const lesson = lessons.get(row.lesson_id) ?? {
      id: row.lesson_id, date: row.lesson_date, number: Number(row.lesson_number),
      topic: row.topic ?? '', highlighted: false
    };
    lesson.highlighted ||= isHighlightedLesson(assessments);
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
