export function lessonsForTerm(lessons, term) {
  if (!term) return [];
  return (lessons ?? []).filter((lesson) => lesson.date >= term.startsOn && lesson.date <= term.endsOn)
    .filter((lesson) => ['planned', 'held'].includes(lesson.status ?? 'planned'))
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.number) - Number(b.number) || String(a.id).localeCompare(String(b.id)));
}

export function initialLessonListTarget(lessons) {
  const ordered = lessonsForTerm(lessons, { startsOn: '0000-01-01', endsOn: '9999-12-31' });
  return ordered.find((lesson) => (lesson.status ?? 'planned') === 'planned')?.id
    ?? ordered.at(-1)?.id ?? null;
}

export function nextLessonId(lessons, slotsByDate, now = new Date()) {
  const ordered = lessonsForTerm(lessons, { startsOn: '0000-01-01', endsOn: '9999-12-31' });
  return ordered.find((lesson) => {
    const slot = (slotsByDate?.get?.(lesson.date) ?? []).find((item) => Number(item.number) === Number(lesson.number));
    const end = slot?.endsAt || slot?.startsAt || '23:59:59';
    const endTime = String(end).length === 5 ? end + ':00' : String(end);
    return new Date(lesson.date + 'T' + endTime).getTime() > now.getTime();
  })?.id ?? null;
}

export function canMarkLessonHeld(lessonDate, today) {
  return typeof lessonDate === 'string' && lessonDate.length === 10 && lessonDate[4] === '-' && lessonDate[7] === '-' && lessonDate <= today;
}

export function normalizeLessonHomework(value) {
  const text = String(value ?? '').trim();
  if (text.length > 500) throw new Error('Домашнє завдання має містити до 500 символів.');
  return text || null;
}

export function lessonStatusEditAction(lesson, hasMarks, today) {
  if (lesson?.status === 'planned') {
    return canMarkLessonHeld(lesson.date, today)
      ? { action: 'mark-held', label: 'Позначити проведеним', disabled: false, hint: '' }
      : { action: 'mark-held', label: 'Позначити проведеним', disabled: true, hint: 'Майбутній урок не можна позначити проведеним.' };
  }
  if (lesson?.status === 'held') {
    return hasMarks
      ? { action: 'restore-planned', label: 'Повернути в заплановані', disabled: true, hint: 'Є учнівські позначки або оцінки. Видаліть їх, перш ніж повертати урок у заплановані.' }
      : { action: 'restore-planned', label: 'Повернути в заплановані', disabled: false, hint: '' };
  }
  return null;
}
