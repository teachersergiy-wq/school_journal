export function getLessonStatusActions(lesson) {
  const status = lesson?.status ?? 'planned';
  if (status !== 'planned' && status !== 'held') return [];
  const actions = [];
  if (status === 'planned') actions.push({ status: 'held', label: 'Позначити проведеним' });
  actions.push({ status: 'cancelled', label: 'Скасувати урок' });
  if ((lesson?.kind ?? 'regular') === 'regular') actions.push({ status: 'replaced', label: 'Мене замінили' });
  return actions;
}

export function getLessonWorkTypeOptions(workType) {
  return [
    { value: null, label: 'Без власного типу' },
    { value: 'independent', label: 'Самостійна робота' },
    { value: 'control', label: 'Контрольна робота' }
  ].map((option) => ({ ...option, selected: option.value === (workType ?? null) }));
}

export function getLessonWorkTypePresentation(lesson = {}) {
  const own = Object.hasOwn(lesson, 'ownWorkType') ? lesson.ownWorkType : lesson.workType;
  const inherited = lesson.workTypeSource === 'plan'
    ? getLessonWorkTypeOptions(lesson.workType).find((option) => option.selected)?.label
    : null;
  return {
    options: getLessonWorkTypeOptions(own),
    hint: (inherited ? 'Тип успадковано з плану: ' + inherited + '. ' : '') +
      'Без власного типу використовується тип із плану, якщо він заданий.'
  };
}

export function requiresLessonStatusConfirmation(impact = {}) {
  return Number(impact.recordCount ?? 0) > 0 || Number(impact.assessmentCount ?? 0) > 0;
}
