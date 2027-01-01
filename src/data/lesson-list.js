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
  return /^\\d{4}-\\d{2}-\\d{2}$/.test(String(lessonDate ?? '')) && lessonDate <= today;
}

export function normalizeLessonHomework(value) {
  const text = String(value ?? '').trim();
  if (text.length > 500) throw new Error('Домашнє завдання має містити до 500 символів.');
  return text || null;
}
