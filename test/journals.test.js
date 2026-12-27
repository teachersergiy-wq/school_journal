import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJournalClass, sortJournals } from '../src/data/journals.js';

const journals = [
  { id: 'g8', className: '8-А', subject: 'Геометрія' },
  { id: 'a9', className: '9-А', subject: 'Алгебра' },
  { id: 'm5b', className: '5-Б', subject: 'Математика' },
  { id: 'm6', className: '6-А', subject: 'Математика' },
  { id: 'a7', className: '7-А', subject: 'Алгебра' },
  { id: 'g8b', className: '8-А', subject: 'Алгебра' },
  { id: 'm5a', className: '5-А', subject: 'Математика' }
];

test('parses numeric grade and class letter from journal class labels', () => {
  assert.deepEqual(parseJournalClass('8-А'), { grade: 8, letter: 'А' });
  assert.deepEqual(parseJournalClass('10-Б'), { grade: 10, letter: 'Б' });
  assert.deepEqual(parseJournalClass('11'), { grade: 11, letter: '' });
});

test('sorts individual journals by numeric grade, letter, then Ukrainian subject alphabetically', () => {
  assert.deepEqual(sortJournals(journals).map((journal) => journal.id), [
    'm5a', 'm5b', 'm6', 'a7', 'g8b', 'g8', 'a9'
  ]);
});

test('does not mutate the repository journal array', () => {
  const original = [...journals];
  sortJournals(journals);
  assert.deepEqual(journals, original);
});
