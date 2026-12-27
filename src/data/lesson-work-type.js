export function resolveLessonWorkType(ownWorkType, planWorkType) {
  const own = ownWorkType ?? null;
  const inherited = planWorkType ?? null;
  return {
    ownWorkType: own,
    workType: own ?? inherited,
    workTypeSource: own !== null ? 'lesson' : inherited !== null ? 'plan' : null
  };
}
