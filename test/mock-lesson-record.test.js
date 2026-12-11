import test from 'node:test';
import assert from 'node:assert/strict';
import { MockJournalRepository } from '../src/data.js';

test('mock lesson window marks and assessments persist through repository reloads', async () => {
  const repository = new MockJournalRepository();
  const values = {
    isAbsent: false, homework: 'done', hasNotebook: true, hasTextbook: false,
    notTakingNotes: true, boardRefused: false, lateMinutes: 3,
    behavior: ['talks', 'active'], exits: ['phone'], assessments: []
  };
  await repository.saveLessonRecord('alg-11', 'student-01', values);
  const saved = await repository.getLessonWindow('alg-11', 'algebra-8a');
  assert.deepEqual(saved.students[0].record, { ...values, assessments: [] });

  const assessment = await repository.createAssessment({ lessonId: 'alg-11', studentId: 'student-01', value: 12, kind: 'control' });
  await repository.updateAssessment({ lessonId: 'alg-11', studentId: 'student-01', assessmentId: assessment.id, value: 10, kind: 'independent' });
  const reloaded = await repository.getLessonWindow('alg-11', 'algebra-8a');
  assert.deepEqual(reloaded.students[0].record.assessments, [{ id: assessment.id, value: 10, kind: 'independent' }]);
  await repository.deleteAssessment({ lessonId: 'alg-11', studentId: 'student-01', assessmentId: assessment.id });
  assert.deepEqual((await repository.getLessonWindow('alg-11', 'algebra-8a')).students[0].record.assessments, []);
});


test('mock repository selects and clears the teacher-chosen journal assessment', async () => {
  const repository = new MockJournalRepository();
  const first = await repository.createAssessment({
    lessonId: 'alg-12', studentId: 'student-18', value: 8, kind: 'current'
  });
  const second = await repository.createAssessment({
    lessonId: 'alg-12', studentId: 'student-18', value: 11, kind: 'thematic'
  });
  const cell = async () => {
    const record = (await repository.getLessonWindow('alg-12', 'algebra-8a')).students
      .find((item) => item.id === 'student-18').record;
    const selected = record.assessments.find((item) => item.inJournal);
    return { isAbsent: Boolean(record.isAbsent), mark: record.isAbsent ? 'н' : selected?.value ?? null };
  };
  assert.deepEqual(await cell(), { isAbsent: false, mark: null });

  await repository.setJournalMark(first.id);
  assert.deepEqual(await cell(), { isAbsent: false, mark: 8 });
  await repository.setJournalMark(second.id);
  const saved = await repository.getLessonWindow('alg-12', 'algebra-8a');
  const student = saved.students.find((item) => item.id === 'student-18');
  assert.equal(student.record.assessments.filter((item) => item.inJournal).length, 1);
  assert.equal(student.record.assessments.find((item) => item.inJournal).id, second.id);
  assert.deepEqual(await cell(), { isAbsent: false, mark: 11 });

  await repository.clearJournalMark('alg-12', 'student-18');
  assert.deepEqual(await cell(), { isAbsent: false, mark: null });
});

test('mock repository enforces absence and board-refusal rules in both directions', async () => {
  const repository = new MockJournalRepository();
  const lessonId = 'alg-10';
  const studentId = 'student-17';
  const assessment = await repository.createAssessment({
    lessonId, studentId, value: 7, kind: 'current'
  });
  await assert.rejects(
    repository.saveLessonRecord(lessonId, studentId, {
      isAbsent: true, assessments: [assessment]
    }),
    /Спершу видаліть оцінки, потім позначайте учня відсутнім\./
  );
  await repository.deleteAssessment({ lessonId, studentId, assessmentId: assessment.id });
  await repository.saveLessonRecord(lessonId, studentId, { isAbsent: true, assessments: [] });
  const absentRecord = (await repository.getLessonWindow(lessonId, 'algebra-8a')).students.find((item) => item.id === studentId).record;
  assert.equal(absentRecord.isAbsent, true);
  await assert.rejects(
    repository.createAssessment({ lessonId, studentId, value: 9, kind: 'current', isAbsent: true }),
    /Для відсутнього учня спочатку зніміть позначку «н»/
  );

  const boardStudent = 'student-16';
  await repository.saveLessonRecord(lessonId, boardStudent, {
    isAbsent: false, boardRefused: true, assessments: []
  });
  await assert.rejects(
    repository.createAssessment({
      lessonId, studentId: boardStudent, value: 10, kind: 'board', boardRefused: true
    }),
    /Спочатку зніміть відмову біля дошки/
  );
  await repository.saveLessonRecord(lessonId, boardStudent, {
    isAbsent: false, boardRefused: false, assessments: []
  });
  const boardGrade = await repository.createAssessment({
    lessonId, studentId: boardStudent, value: 10, kind: 'board'
  });
  await assert.rejects(
    repository.saveLessonRecord(lessonId, boardStudent, {
      isAbsent: false, boardRefused: true, assessments: [boardGrade]
    }),
    /Спочатку видаліть оцінку за дошку/
  );
});

test('mock lesson window returns a copy so a newly created assessment is not added twice', async () => {
  const repository = new MockJournalRepository();
  const lessonId = 'alg-13';
  const studentId = 'student-01';
  const windowData = await repository.getLessonWindow(lessonId, 'algebra-8a');
  const windowRecord = windowData.students.find((student) => student.id === studentId).record;

  const created = await repository.createAssessment({
    lessonId, studentId, value: 10, kind: 'current'
  });

  // Mirrors the UI update after createAssessment: the returned window record
  // is updated optimistically before the next refresh.
  windowRecord.assessments.push(created);

  const refreshedRecord = (await repository.getLessonWindow(lessonId, 'algebra-8a'))
    .students.find((student) => student.id === studentId).record;
  assert.equal(refreshedRecord.assessments.filter((item) => item.id === created.id).length, 1);
});
