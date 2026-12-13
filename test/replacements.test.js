import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReplacementsCsv,
  deriveReplacementPeriods,
  getReplacementRange,
  replacementsCsvFilename
} from '../src/data/replacements.js';

test('replacement ranges use current month, actual term dates, and school-year bounds', () => {
  const periods = deriveReplacementPeriods([
    { starts_on: '2026-09-01', ends_on: '2027-01-15' },
    { starts_on: '2027-01-16', ends_on: '2027-05-31' }
  ], '2027-03-10');
  assert.deepEqual(periods, {
    semester: { from: '2027-01-16', to: '2027-05-31' },
    schoolYear: { from: '2026-09-01', to: '2027-05-31' }
  });
  assert.deepEqual(getReplacementRange('month', { today: '2027-03-10' }), {
    from: '2027-03-01', to: '2027-03-31'
  });
  assert.deepEqual(getReplacementRange('semester', { today: '2027-03-10', periods }), periods.semester);
  assert.deepEqual(getReplacementRange('school_year', { today: '2027-03-10', periods }), periods.schoolYear);
  assert.deepEqual(getReplacementRange('custom', { from: '2027-02-01', to: '2027-02-10' }), {
    from: '2027-02-01', to: '2027-02-10'
  });
});

test('replacement CSV includes BOM, semicolon quoting, and the required filename', () => {
  const csv = buildReplacementsCsv([{
    date: '2027-03-10', slotNumber: 3, startsAt: '10:30:00', endsAt: '11:15:00',
    classGrade: 8, classLetter: 'А', subjectName: 'Алгебра',
    topic: 'Тема; "важлива"', otherTeacherName: 'Учитель Тестовий'
  }]);
  assert.ok(csv.startsWith('\\uFEFFДата;Час;Клас;Предмет;Тема;ПІП'));
  assert.match(csv, /3 урок · 10:30–11:15/);
  assert.match(csv, /"Тема; ""важлива"""/);
  assert.equal(replacementsCsvFilename('replaced', '2027-03-01', '2027-03-31'),
    'replacements_replaced_2027-03-01_2027-03-31.csv');
});
