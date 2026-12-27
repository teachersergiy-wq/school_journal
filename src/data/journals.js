export function parseJournalClass(className = '') {
  const match = String(className).trim().match(/^(\d+)(?:\s*[-–—]?\s*(.*))?$/u);
  return {
    grade: match ? Number(match[1]) : Number.POSITIVE_INFINITY,
    letter: (match?.[2] ?? '').trim()
  };
}

export function sortJournals(journals = []) {
  return [...journals].sort((a, b) => {
    const classA = parseJournalClass(a.className);
    const classB = parseJournalClass(b.className);
    return classA.grade - classB.grade
      || classA.letter.localeCompare(classB.letter, 'uk', { sensitivity: 'base' })
      || String(a.subject ?? '').localeCompare(String(b.subject ?? ''), 'uk', { sensitivity: 'base' })
      || String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });
}
