export function getLessonImpact(windowData) {
  const students = Array.isArray(windowData?.students) ? windowData.students : [];
  return {
    recordCount: students.filter((student) => Boolean(student.record)).length,
    assessmentCount: students.reduce((total, student) => total + (student.record?.assessments?.length ?? 0), 0)
  };
}
