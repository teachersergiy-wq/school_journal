const pad = (value) => String(value).padStart(2, '0');

export function localIsoDate(value = new Date()) {
  return value.getFullYear() + '-' + pad(value.getMonth() + 1) + '-' + pad(value.getDate());
}

function academicYearStart(day) {
  const year = Number(String(day).slice(0, 4));
  return String(String(day).slice(5, 7) >= '09' ? year : year - 1) + '-09-01';
}

function fallbackPeriods(day) {
  const yearStart = academicYearStart(day);
  const year = Number(yearStart.slice(0, 4));
  const nextYear = String(year + 1);
  const firstSemesterEnd = yearStart.slice(0, 4) + '-01-31';
  const secondSemesterStart = nextYear + '-02-01';
  const semester = day <= firstSemesterEnd
    ? { from: yearStart, to: firstSemesterEnd }
    : { from: secondSemesterStart, to: nextYear + '-08-31' };
  return { semester, schoolYear: { from: yearStart, to: nextYear + '-08-31' } };
}

export function deriveReplacementPeriods(terms = [], day = localIsoDate()) {
  const fallback = fallbackPeriods(day);
  const current = (terms ?? []).find((term) => term.starts_on <= day && term.ends_on >= day);
  const yearStart = academicYearStart(day);
  const nextYear = String(Number(yearStart.slice(0, 4)) + 1) + '-09-01';
  const yearTerms = (terms ?? []).filter((term) => term.starts_on >= yearStart && term.starts_on < nextYear)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  return {
    semester: current ? { from: current.starts_on, to: current.ends_on } : fallback.semester,
    schoolYear: yearTerms.length
      ? { from: yearTerms[0].starts_on, to: yearTerms.at(-1).ends_on }
      : fallback.schoolYear
  };
}

export function getReplacementRange(period, { today = localIsoDate(), periods = {}, from = '', to = '' } = {}) {
  if (period === 'custom') return { from, to };
  if (period === 'semester' || period === 'school_year') {
    const key = period === 'semester' ? 'semester' : 'schoolYear';
    return periods[key] ?? fallbackPeriods(today)[key];
  }
  const month = today.slice(0, 7);
  const [year, monthNumber] = month.split('-').map(Number);
  return { from: month + '-01', to: month + '-' + pad(new Date(year, monthNumber, 0).getDate()) };
}

const quote = (value) => {
  const text = String(value ?? '');
  return /[;"\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};

export function buildReplacementsCsv(rows = []) {
  const header = ['Дата', 'Час', 'Клас', 'Предмет', 'Тема', 'ПІП'];
  const body = rows.map((row) => {
    const time = row.startsAt && row.endsAt
      ? String(row.slotNumber) + ' урок · ' + String(row.startsAt).slice(0, 5) + '–' + String(row.endsAt).slice(0, 5)
      : String(row.slotNumber) + ' урок';
    const className = String(row.classGrade ?? '') + (row.classLetter ? '-' + row.classLetter : '');
    return [row.date, time, className, row.subjectName, row.topic, row.otherTeacherName];
  });
  return '\uFEFF' + [header, ...body].map((row) => row.map(quote).join(';')).join('\r\n');
}

export function replacementsCsvFilename(tab, from, to) {
  return 'replacements_' + (tab === 'replaced' ? 'replaced' : 'made') + '_' + from + '_' + to + '.csv';
}
