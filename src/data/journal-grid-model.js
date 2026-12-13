export function isHighlightedLesson(workType) {
  return workType !== null && workType !== undefined;
}

export function workTypeLabel(workType) {
  if (workType === 'independent') return 'самостійна';
  if (workType === 'control') return 'контрольна';
  return '';
}

export function filterVisibleLessons(grid, { today, showFuture = false } = {}) {
  const lessons = (grid?.lessons ?? []).filter((lesson) => {
    if (lesson.status === 'cancelled' || lesson.status === 'replaced') return false;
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

export function buildJournalGrid(rows = [], lessonMetadata = []) {
  const metadata = new Map((lessonMetadata ?? []).filter((lesson) => lesson?.id).map((lesson) => [lesson.id, lesson]));
  const lessons = new Map();
  const students = new Map();
  const cells = {};

  for (const source of metadata.values()) {
    const lesson = {
      id: source.id,
      date: source.date,
      number: Number(source.number),
      continuousNumber: source.continuousNumber == null ? null : Number(source.continuousNumber),
      otherTeacherName: source.otherTeacherName ?? '',
      topic: source.effectiveTopic ?? source.topic ?? '',
      status: source.status ?? 'planned',
      kind: source.kind ?? 'regular',
      workType: source.workType ?? null,
      note: source.note ?? '',
      highlighted: isHighlightedLesson(source.workType)
    };
    lessons.set(source.id, lesson);
  }

  for (const row of rows) {
    if (!row?.lesson_id || !row?.student_id) continue;
    const source = metadata.get(row.lesson_id);
    const lesson = lessons.get(row.lesson_id) ?? {
      id: row.lesson_id,
      date: row.lesson_date,
      number: Number(row.lesson_number),
      continuousNumber: row.lesson_continuous_number == null ? null : Number(row.lesson_continuous_number),
      otherTeacherName: row.lesson_other_teacher_name ?? '',
      topic: '',
      status: 'planned',
      kind: 'regular',
      workType: null,
      note: '',
      highlighted: false
    };
    lesson.date = row.lesson_date ?? lesson.date;
    lesson.number = row.lesson_number == null ? lesson.number : Number(row.lesson_number);
    lesson.continuousNumber = row.lesson_continuous_number === undefined ? lesson.continuousNumber : row.lesson_continuous_number == null ? null : Number(row.lesson_continuous_number);
    lesson.otherTeacherName = row.lesson_other_teacher_name === undefined ? lesson.otherTeacherName : row.lesson_other_teacher_name ?? '';
    lesson.topic = row.topic ?? lesson.topic ?? source?.effectiveTopic ?? source?.topic ?? '';
    lesson.status = row.lesson_status === undefined ? lesson.status : row.lesson_status;
    lesson.kind = row.lesson_kind === undefined ? lesson.kind : row.lesson_kind;
    lesson.workType = row.lesson_work_type === undefined ? lesson.workType : row.lesson_work_type;
    lesson.note = row.lesson_note === undefined ? lesson.note : row.lesson_note;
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
    lessons: [...lessons.values()].filter((lesson) => !['cancelled', 'replaced'].includes(lesson.status)).sort((a, b) =>
      a.date.localeCompare(b.date) || a.number - b.number || a.id.localeCompare(b.id)
    ),
    students: orderedStudents,
    cells
  };
}

export function filterJournalGridByMonth(grid, month) {
  return { ...grid, lessons: grid.lessons.filter((lesson) => lesson.date?.slice(0, 7) === month) };
}
export function getJournalGridEmptyState(grid, visibleLessons = []) {
  if (!(grid?.lessons ?? []).length) {
    return {
      title: 'У цьому місяці уроків немає',
      description: 'Оберіть інший місяць або поверніться до списку уроків.'
    };
  }
  if (!visibleLessons.length) {
    return {
      title: 'Немає уроків для показу',
      description: 'Усі уроки цього місяця приховані поточними фільтрами. Увімкніть «Показати майбутні», якщо хочете побачити заплановані уроки, або перевірте їхній статус.'
    };
  }
  if (!(grid?.students ?? []).length) {
    return {
      title: 'Немає активних учнів',
      description: 'У журналі поки немає учнів, для яких можна показати клітинки.'
    };
  }
  return {
    title: 'Журнал поки порожній',
    description: 'Коли в журналі з’являться уроки та учні, тут буде таблиця оцінок.'
  };
}
