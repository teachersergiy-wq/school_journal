import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSetupTerm, loadSetupReadiness, SETUP_STEPS } from '../src/data/setup-readiness.js';
import { MockJournalRepository } from '../src/data.js';

const terms = [
  { id: 'first', number: 1, schoolYear: 2026, startsOn: '2026-09-01', endsOn: '2026-12-24' },
  { id: 'second', number: 2, schoolYear: 2026, startsOn: '2027-01-11', endsOn: '2027-05-28' }
];
function repository(overrides = {}) {
  return {
    async getTerms() { return terms; },
    async getClasses() { return [{ id: 'c', schoolYear: 2026 }, { id: 'old', schoolYear: 2025 }]; },
    async getJournals() { return [{ id: 'j', classId: 'c' }, { id: 'old-j', classId: 'old' }]; },
    async getStudents(id) { return id === 'c' ? [{ id: 's', isActive: true }] : []; },
    async getCalendarDays() { return [{ day: '2027-03-08' }]; },
    async getBellScheduleForYear() { const slots = [{ number: 1, startsAt: '08:30', endsAt: '09:15' }]; return { slots, slotsByTerm: { first: slots, second: slots } }; },
    async getWeeklyScheduleInRange() { return [{ weekday: 1, journalId: 'j' }]; },
    async getLessonPlanCounts() { return { j: 4 }; },
    async generateLessonsPreview() { return [{ journalId: 'j', alreadyExist: 4, toCreate: 0, toRemove: 0 }]; },
    ...overrides
  };
}

test('selects current or next semester and preserves the required step order', async () => {
  assert.equal(defaultSetupTerm(terms, '2026-12-30').id, 'second');
  const result = await loadSetupReadiness(repository(), 'second');
  assert.deepEqual(result.steps.map((step) => step.id), ['terms', 'calendar', 'classes', 'journals', 'bells', 'weekly', 'topics', 'generation']);
  assert.ok(result.steps.every((step) => step.complete));
  assert.deepEqual(result.journals.map((item) => item.id), ['j']);
  assert.deepEqual(SETUP_STEPS.map((step) => step.id), result.steps.map((step) => step.id));
});

test('missing active students, topics or schedule keep the corresponding steps incomplete', async () => {
  let previews = 0;
  const result = await loadSetupReadiness(repository({
    async getStudents() { return [{ isActive: false }]; },
    async getWeeklyScheduleInRange() { return [{ weekday: 6, journalId: 'j' }]; },
    async getLessonPlanCounts() { return {}; },
    async generateLessonsPreview() { previews++; return []; }
  }), 'second');
  for (const id of ['classes', 'weekly', 'topics', 'generation']) assert.equal(result.steps.find((step) => step.id === id).complete, false);
  assert.equal(previews, 0);
});

test('pending generation and preview failure remain visible', async () => {
  const pending = await loadSetupReadiness(repository({ async generateLessonsPreview() { return [{ journalId: 'j', alreadyExist: 2, toCreate: 2 }]; } }), 'second');
  assert.equal(pending.steps.at(-1).complete, false);
  const failed = await loadSetupReadiness(repository({ async generateLessonsPreview() { throw new Error('offline'); } }), 'second');
  assert.equal(failed.previewError, 'offline');
  assert.equal(failed.steps.at(-1).complete, false);
});

test('bells must be present and match in both semesters of the school year', async () => {
  const result = await loadSetupReadiness(repository({ async getBellScheduleForYear() {
    return { slots: [{ number: 1, startsAt: '08:30', endsAt: '09:15' }], slotsByTerm: { first: [{ number: 1, startsAt: '08:30', endsAt: '09:15' }] } };
  } }), 'second');
  assert.equal(result.steps.find((step) => step.id === 'bells').complete, false);
});

test('mock readiness follows semester-specific saved data', async () => {
  const repo = new MockJournalRepository();
  const [first, second] = await repo.getTerms();
  const before = await loadSetupReadiness(repo, second.id);
  assert.equal(before.steps.find((step) => step.id === 'bells').complete, false);
  await repo.saveBellScheduleForYear(2026, [{ number: 1, startsAt: '08:30', endsAt: '09:15' }]);
  await repo.saveCalendarDaysRange({ from: '2027-03-08', to: '2027-03-08', kind: 'holiday', name: 'Тестове свято' });
  await repo.saveLessonPlan('algebra-8a', second.id, [{ topic: 'Тестова тема' }]);
  await repo.saveLessonPlan('geometry-8a', second.id, [{ topic: 'Інша тестова тема' }]);
  const sequence = await repo.getJournalSequence('algebra-8a', null, { configured: true });
  assert.ok(sequence.terms.some((term) => term.id === second.id));
  assert.ok(sequence.planItems.some((item) => item.termId === second.id && item.topic === 'Тестова тема'));
  const after = await loadSetupReadiness(repo, second.id);
  for (const id of ['calendar', 'bells', 'weekly', 'topics']) assert.equal(after.steps.find((step) => step.id === id).complete, true);
  const firstResult = await loadSetupReadiness(repo, first.id);
  assert.equal(firstResult.steps.find((step) => step.id === 'topics').complete, false);
});
