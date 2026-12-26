const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const validDate = (value) => {
  if (!DATE_RE.test(String(value ?? ''))) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const dayNumber = (value) => Math.floor(Date.parse(value + 'T00:00:00Z') / 86400000);
const cleanTime = (value) => String(value ?? '').slice(0, 5);

export function validateTerm(input, existing = []) {
  const term = {
    id: input.id || null,
    schoolYear: Number(input.schoolYear),
    number: Number(input.number),
    name: String(input.name ?? '').trim(),
    startsOn: String(input.startsOn ?? ''),
    endsOn: String(input.endsOn ?? '')
  };
  if (!Number.isInteger(term.schoolYear) || term.schoolYear < 2000 || term.schoolYear > 2200) throw new Error('Вкажіть коректний рік початку навчального року.');
  if (![1, 2].includes(term.number)) throw new Error('Номер семестру має бути 1 або 2.');
  if (!term.name || term.name.length > 80) throw new Error('Вкажіть назву семестру до 80 символів.');
  if (!validDate(term.startsOn) || !validDate(term.endsOn) || term.startsOn > term.endsOn) throw new Error('Перевірте дати семестру.');
  for (const other of existing) {
    if (other.id === term.id) continue;
    if (Number(other.schoolYear) === term.schoolYear && Number(other.number) === term.number) throw new Error('Такий семестр уже існує в цьому навчальному році.');
    if (term.startsOn <= other.endsOn && term.endsOn >= other.startsOn) throw new Error('Дати семестру перетинаються з іншим семестром.');
  }
  return term;
}

export function expandCalendarRange({ from, to = from, kind, name }) {
  const start = String(from ?? ''), end = String(to || from || '');
  const label = String(name ?? '').trim();
  if (!validDate(start) || !validDate(end) || start > end) throw new Error('Перевірте початкову й кінцеву дати.');
  if (dayNumber(end) - dayNumber(start) > 370) throw new Error('Діапазон не може перевищувати 371 день.');
  if (!['holiday', 'break', 'other'].includes(kind)) throw new Error('Оберіть тип неробочого дня.');
  if (!label || label.length > 100) throw new Error('Вкажіть назву до 100 символів.');
  const rows = [];
  for (let n = dayNumber(start); n <= dayNumber(end); n += 1) {
    rows.push({ day: new Date(n * 86400000).toISOString().slice(0, 10), kind, name: label });
  }
  return rows;
}

export function validateBellSlots(input) {
  const slots = (input ?? []).map((slot, index) => ({
    number: Number(slot.number ?? index + 1),
    startsAt: cleanTime(slot.startsAt ?? slot.starts_at),
    endsAt: cleanTime(slot.endsAt ?? slot.ends_at)
  }));
  if (!slots.length || slots.length > 10) throw new Error('Додайте від 1 до 10 уроків.');
  slots.sort((a, b) => a.number - b.number);
  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index];
    if (slot.number !== index + 1) throw new Error('Номери уроків мають іти послідовно від 1.');
    if (!TIME_RE.test(slot.startsAt) || !TIME_RE.test(slot.endsAt) || slot.startsAt >= slot.endsAt) throw new Error('Для кожного уроку вкажіть коректний час початку й кінця.');
    if (index && slots[index - 1].endsAt > slot.startsAt) throw new Error('Час уроків не може перетинатися.');
  }
  return slots;
}

export function mapTermRow(row) {
  return { id: row.id, schoolYear: Number(row.school_year), number: Number(row.number), name: row.name, startsOn: row.starts_on, endsOn: row.ends_on };
}
export function mapCalendarDayRow(row) {
  return { day: row.day, kind: row.kind, name: row.name ?? '' };
}
export function mapBellSlotRow(row) {
  return { number: Number(row.slot_number), startsAt: cleanTime(row.starts_at), endsAt: cleanTime(row.ends_at) };
}
