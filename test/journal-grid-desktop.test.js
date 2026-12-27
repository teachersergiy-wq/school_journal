import test from 'node:test';
import assert from 'node:assert/strict';
import { selectJournalTerm, desktopJournalCell, renderDesktopJournalTable } from '../src/data/journal-grid-desktop.js';

const terms = [
  { id: 'first', schoolYear: 2026, startsOn: '2026-09-01', endsOn: '2026-12-25' },
  { id: 'second', schoolYear: 2026, startsOn: '2027-01-11', endsOn: '2027-05-28' },
  { id: 'next', schoolYear: 2027, startsOn: '2027-09-01', endsOn: '2027-12-25' }
];
test('selects the semester within the journal school year, including during holidays', () => {
  assert.equal(selectJournalTerm(terms, 2026, '2027-01-15').id, 'second');
  assert.equal(selectJournalTerm(terms, 2026, '2026-12-30').id, 'second');
  assert.equal(selectJournalTerm(terms, 2026, '2028-01-01').id, 'second');
  assert.equal(selectJournalTerm(terms, 2025, '2026-01-01'), null);
});
const grid = {
  lessons: [
    { id: 'a', date: '2026-09-02', number: 3, continuousNumber: 1, highlighted: true },
    { id: 'b', date: '2026-09-03', number: 5, continuousNumber: 2, status: 'planned' }
  ],
  students: [{ id: 's', number: 1, fullName: 'Учень Прикладов' }],
  cells: { 'a:s': { isAbsent: true }, 'b:s': { mark: 12 } }
};
test('future cells stay empty and absences use the journal marker', () => {
  assert.deepEqual(desktopJournalCell(grid, grid.lessons[0], 's', '2026-09-02'), { value: 'н', absent: true });
  assert.deepEqual(desktopJournalCell(grid, grid.lessons[1], 's', '2026-09-02'), { value: '', absent: false });
  assert.deepEqual(desktopJournalCell(grid, grid.lessons[1], 's', '2026-09-03'), { value: 12, absent: false });
});
test('compact table exposes date and cell actions and puts continuous numbers in the footer', () => {
  const html = renderDesktopJournalTable(grid, { today: '2026-09-02', escape: String });
  assert.match(html, /data-grid-lesson="a"/);
  assert.match(html, /data-lesson-menu-target="a"/);
  assert.match(html, /data-grid-cell="a" data-grid-student="s"/);
  assert.match(html, /journal-grid-cell is-absent/);
  assert.match(html, /is-highlighted/);
  assert.match(html, /<tfoot>.*Номер уроку.*>1<.*>2</);
  assert.doesNotMatch(html, /⋯|ур\.|12<|\d{2}:\d{2}/);
});
