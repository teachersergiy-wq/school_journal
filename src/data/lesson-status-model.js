export function getLessonStatusActions(lesson) {
  const status = lesson?.status ?? 'planned';
  if (status !== 'planned' && status !== 'held') return [];
  const actions = [];
  if (status === 'planned') actions.push({ status: 'held', label: 'Позначити проведеним' });
  actions.push({ status: 'cancelled', label: 'Скасувати урок' });
  if ((lesson?.kind ?? 'regular') === 'regular') actions.push({ status: 'replaced', label: 'Урок замінено' });
  return actions;
}

export function requiresLessonStatusConfirmation(impact = {}) {
  return Number(impact.recordCount ?? 0) > 0 || Number(impact.assessmentCount ?? 0) > 0;
}
