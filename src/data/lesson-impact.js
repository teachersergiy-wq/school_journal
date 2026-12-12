export function getLessonImpact(windowData, mode = 'supabase') {
  const students = Array.isArray(windowData?.students) ? windowData.students : [];
  return {
    recordCount: students.filter((student) => Boolean(student.record) && (mode === 'mock' || Boolean(student.record.id))).length,
    assessmentCount: students.reduce((total, student) => total + (student.record?.assessments?.length ?? 0), 0)
  };
}
