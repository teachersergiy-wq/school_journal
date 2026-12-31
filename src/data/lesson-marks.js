export function lessonWindowHasMarks(windowData) {
  return (windowData?.students ?? []).some(({ record }) => {
    if (!record) return false;
    return record.isAbsent === true
      || record.homework != null
      || record.hasNotebook != null
      || record.hasTextbook != null
      || record.notTakingNotes != null
      || record.boardRefused === true
      || record.lateMinutes != null
      || (record.behavior?.length ?? 0) > 0
      || (record.exits?.length ?? 0) > 0
      || (record.assessments?.length ?? 0) > 0;
  });
}

export function resolveLessonMutationState(currentLesson, windowData, deleteGuard) {
  const lesson = { ...currentLesson, ...windowData.lesson };
  const restoreAllowed = ['cancelled', 'replaced'].includes(lesson.status)
    || (lesson.status === 'held' && !deleteGuard.hasMarks);
  return { lesson, restoreAllowed };
}
