export const SETUP_STEPS = [
  { id: 'terms', label: 'Семестри' },
  { id: 'calendar', label: 'Неробочі дні' },
  { id: 'classes', label: 'Класи й учні' },
  { id: 'journals', label: 'Журнали' },
  { id: 'bells', label: 'Розклад дзвінків' },
  { id: 'weekly', label: 'Тижневий розклад' },
  { id: 'topics', label: 'Теми уроків' },
  { id: 'generation', label: 'Формування уроків' }
];

export function defaultSetupTerm(terms, today) {
  const ordered = [...terms].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return ordered.find((term) => term.startsOn <= today && today <= term.endsOn)
    ?? ordered.find((term) => term.startsOn > today) ?? ordered.at(-1) ?? null;
}

export async function loadSetupReadiness(repo, termId = null, today = '') {
  const terms = await repo.getTerms();
  const term = termId ? terms.find((item) => item.id === termId) : defaultSetupTerm(terms, today);
  const result = { terms, term: term ?? null, journals: [], steps: SETUP_STEPS.map((step) => ({ ...step, complete: false })) };
  if (!term) return result;
  const [allClasses, allJournals, calendar, bells, schedule, counts] = await Promise.all([
    repo.getClasses(), repo.getJournals(), repo.getCalendarDays(term.startsOn, term.endsOn),
    repo.getBellScheduleForYear(term.schoolYear), repo.getWeeklyScheduleInRange(term.startsOn, term.endsOn),
    repo.getLessonPlanCounts(term.id)
  ]);
  const classes = allClasses.filter((item) => Number(item.schoolYear) === Number(term.schoolYear));
  const classIds = new Set(classes.map((item) => item.id));
  const journals = allJournals.filter((item) => classIds.has(item.classId));
  const journalIds = new Set(journals.map((item) => item.id));
  const students = await Promise.all(classes.map((item) => repo.getStudents(item.id, false)));
  const yearTerms = terms.filter((item) => Number(item.schoolYear) === Number(term.schoolYear));
  const ordered = [...yearTerms].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const bellSets = yearTerms.map((item) => bells.slotsByTerm?.[item.id] ?? []);
  const bellSignature = (slots) => JSON.stringify(slots.map((slot) => [slot.number, slot.startsAt, slot.endsAt]));
  const complete = [
    [1, 2].every((n) => yearTerms.some((item) => Number(item.number) === n && item.startsOn && item.endsOn && item.startsOn <= item.endsOn)) && ordered[0]?.endsOn < ordered[1]?.startsOn,
    calendar.length > 0,
    classes.length > 0 && students.every((list) => list.some((student) => student.isActive)),
    classes.length > 0 && classes.every((item) => journals.some((journal) => journal.classId === item.id)),
    yearTerms.length === 2 && bellSets.every((slots) => slots.length > 0) && bellSignature(bellSets[0]) === bellSignature(bellSets[1]),
    journals.length > 0 && journals.every((journal) => schedule.some((entry) => entry.weekday >= 1 && entry.weekday <= 5 && entry.journalId === journal.id)),
    journals.length > 0 && journals.every((item) => Number(counts[item.id] ?? 0) > 0),
    false
  ];
  if (complete.slice(0, 7).every(Boolean)) {
    try {
      const preview = (await repo.generateLessonsPreview(term.id)).filter((row) => journalIds.has(row.journalId));
      complete[7] = journals.every((journal) => preview.some((row) => row.journalId === journal.id && row.alreadyExist > 0 && !row.toCreate && !row.toRemove));
    } catch (error) {
      result.previewError = error.message || 'Не вдалося перевірити сформовані уроки.';
    }
  }
  result.journals = journals;
  result.steps = SETUP_STEPS.map((step, index) => ({ ...step, complete: Boolean(complete[index]) }));
  return result;
}
