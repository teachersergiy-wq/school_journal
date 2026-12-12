import test from 'node:test';
import assert from 'node:assert/strict';
import { getLessonStatusActions, getLessonWorkTypeOptions, requiresLessonStatusConfirmation } from '../src/data/lesson-status-model.js';

test('planned and held regular lessons offer the expected status actions', () => {
  assert.deepEqual(getLessonStatusActions({ status: 'planned', kind: 'regular' }), [
    { status: 'held', label: 'Позначити проведеним' },
    { status: 'cancelled', label: 'Скасувати урок' },
    { status: 'replaced', label: 'Урок замінено' }
  ]);
  assert.deepEqual(getLessonStatusActions({ status: 'held', kind: 'regular' }), [
    { status: 'cancelled', label: 'Скасувати урок' },
    { status: 'replaced', label: 'Урок замінено' }
  ]);
});

test('replaced action is unavailable for extra and substitution lessons', () => {
  for (const kind of ['extra', 'substitution']) {
    assert.deepEqual(getLessonStatusActions({ status: 'planned', kind }).map((item) => item.status), ['held', 'cancelled']);
    assert.deepEqual(getLessonStatusActions({ status: 'held', kind }).map((item) => item.status), ['cancelled']);
  }
  assert.deepEqual(getLessonStatusActions({ status: 'cancelled', kind: 'regular' }), []);
  assert.deepEqual(getLessonStatusActions({ status: 'replaced', kind: 'regular' }), []);
});

test('work-type select offers the three contract values and selects the current one', () => {
  assert.deepEqual(getLessonWorkTypeOptions(null), [
    { value: null, label: 'Звичайний', selected: true },
    { value: 'independent', label: 'Самостійна робота', selected: false },
    { value: 'control', label: 'Контрольна робота', selected: false }
  ]);
  assert.equal(getLessonWorkTypeOptions('control')[2].selected, true);
});

test('status confirmation is required only when lesson data exists', () => {
  assert.equal(requiresLessonStatusConfirmation({ recordCount: 0, assessmentCount: 0 }), false);
  assert.equal(requiresLessonStatusConfirmation({ recordCount: 2, assessmentCount: 0 }), true);
  assert.equal(requiresLessonStatusConfirmation({ recordCount: 0, assessmentCount: 1 }), true);
});

test('each lesson mutation refreshes the lesson and grid views after saving', async () => {
  const { saveOnceWithRefresh } = await import('../src/data/save-state.js');
  for (const mutation of ['status', 'workType']) {
    let saves = 0;
    let refreshes = 0;
    const result = await saveOnceWithRefresh({ pending: false, saved: false }, {
      save: async () => { saves += 1; return mutation; },
      refresh: async () => { refreshes += 1; }
    });
    assert.equal(result.status, 'refreshed');
    assert.equal(saves, 1);
    assert.equal(refreshes, 1);
  }
});
