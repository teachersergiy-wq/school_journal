const quote = (value) => {
  const text = String(value ?? '');
  return /[;"\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};

export function buildJournalCsv(grid) {
  const lessons = [...(grid?.lessons ?? [])].filter((lesson) => !['cancelled', 'replaced'].includes(lesson.status)).sort((a, b) =>
    String(a.date).localeCompare(String(b.date)) || Number(a.number) - Number(b.number)
  );
  const students = [...(grid?.students ?? [])].sort((a, b) =>
    Number(a.number ?? 0) - Number(b.number ?? 0) || String(a.id).localeCompare(String(b.id))
  );
  const header = ['Учень', ...lessons.map((lesson) => lesson.date + ' · ' + (lesson.continuousNumber != null ? '№' + lesson.continuousNumber : lesson.kind === 'extra' ? 'дод.' : lesson.kind === 'substitution' ? 'зам.' : '№' + lesson.number))];
  const rows = students.map((student) => [
    student.fullName,
    ...lessons.map((lesson) => {
      const cell = grid?.cells?.[lesson.id + ':' + student.id] ?? {};
      return cell.isAbsent ? 'н' : cell.mark ?? '';
    })
  ]);
  return '\uFEFF' + [header, ...rows].map((row) => row.map(quote).join(';')).join('\r\n');
}

export function journalCsvFilename(className, subject, from, to) {
  const safe = (value) => String(value ?? '').trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '');
  return 'journal_' + safe(className) + '_' + safe(subject) + '_' + from + '_' + to + '.csv';
}
