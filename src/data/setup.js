export function normalizeStudentName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function validateClass({ grade, letter = '', schoolYear }) {
  const numericGrade = Number(grade);
  const year = Number(schoolYear);
  const normalizedLetter = String(letter ?? '').trim();
  if (!Number.isInteger(numericGrade) || numericGrade < 1 || numericGrade > 11) throw new Error('Клас має бути від 1 до 11.');
  if (normalizedLetter.length > 1) throw new Error('Літера класу має містити один символ.');
  if (!Number.isInteger(year) || year < 2000 || year > 2200) throw new Error('Оберіть навчальний рік.');
  return { grade: numericGrade, letter: normalizedLetter || null, schoolYear: year };
}

export function validateSubjectName(value) {
  const name = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!name || name.length > 100) throw new Error('Введіть назву предмета (до 100 символів).');
  return name;
}

export function parseStudentImport(input, existingNames = []) {
  const lines = String(input ?? '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const seen = new Set();
  const existing = new Set(existingNames.map((name) => normalizeStudentName(name).toLocaleLowerCase('uk')));
  return lines.map((line, index) => {
    const raw = line.trim();
    if (index === 0 && /^(full_name|name|піп|прізвище та ім.?я)$/i.test(raw.replace(/^\uFEFF/, ''))) return { line: index + 1, name: raw, status: 'header', message: 'Заголовок CSV' };
    if (!raw) return { line: index + 1, name: '', status: 'empty', message: 'Порожній рядок' };
    let name = raw;
    if (raw.includes(',')) {
      const match = raw.match(/^\s*"((?:[^"]|"")*)"\s*(?:,|$)/);
      if (!match || raw.slice(match[0].length).trim()) return { line: index + 1, name: raw, status: 'error', message: 'Очікується один ПІП у рядку' };
      name = match[1].replace(/""/g, '"');
    } else if (raw.startsWith('"') && raw.endsWith('"')) name = raw.slice(1, -1).replace(/""/g, '"');
    name = normalizeStudentName(name);
    if (!name) return { line: index + 1, name: '', status: 'empty', message: 'Порожній рядок' };
    if (name.length > 160) return { line: index + 1, name, status: 'error', message: 'ПІП задовгий (до 160 символів)' };
    const key = name.toLocaleLowerCase('uk');
    if (seen.has(key)) return { line: index + 1, name, status: 'duplicate-file', message: 'Повтор у списку' };
    seen.add(key);
    if (existing.has(key)) return { line: index + 1, name, status: 'duplicate-class', message: 'Учень уже є в класі' };
    return { line: index + 1, name, status: 'valid', message: 'Готово до додавання' };
  });
}

export function getSchoolYearOptions(years = [], selectedYear = null) {
  return years.map((row) => ({ ...row, selected: Number(row.year) === Number(selectedYear) }));
}

export function decodeStudentCsv(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1251').decode(bytes);
    } catch {
      throw new Error('Не вдалося прочитати CSV-файл у UTF-8 або Windows-1251.');
    }
  }
}
