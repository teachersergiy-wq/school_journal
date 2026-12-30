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
