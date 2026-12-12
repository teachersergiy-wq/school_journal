import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJournalCsv, journalCsvFilename } from '../src/data/journal-export.js';
import { shouldCloseLessonMenu } from '../src/data/lesson-menu.js';

test('CSV includes a UTF-8 BOM, Cyrillic, empty cells and absence markers', () => {
  const csv = buildJournalCsv({
    lessons: [{ id: 'l1', date: '2026-11-03', number: 2 }, { id: 'l2', date: '2026-11-05', number: 1 }],
    students: [{ id: 's1', fullName: 'Учень 01' }, { id: 's2', fullName: 'Учень 02' }],
    cells: { 'l1:s1': { mark: 11 }, 'l2:s1': { mark: null }, 'l1:s2': { isAbsent: true } }
  });
  assert.equal(csv.charCodeAt(0), 0xFEFF);
  assert.match(csv, /Учень 01/);
  assert.match(csv, /2026-11-03 · №2/);
  assert.match(csv, /Учень 01;11;\\r\\n/);
  assert.match(csv, /;н;/);
  assert.match(csv, /Учень 02;н;/);
});

test('CSV filename follows the journal export naming contract', () => {
  assert.equal(journalCsvFilename('8-А', 'Алгебра', '2026-11-01', '2026-11-30'),
    'journal_8-А_Алгебра_2026-11-01_2026-11-30.csv');
});

test('lesson context menu closes on Escape and outside click, but not inside click', () => {
  assert.equal(shouldCloseLessonMenu({ key: 'Escape', clickedInside: true }), true);
  assert.equal(shouldCloseLessonMenu({ key: 'Enter', clickedInside: false }), true);
  assert.equal(shouldCloseLessonMenu({ key: 'Enter', clickedInside: true }), false);
});
