import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { getLessonStatusActions, getLessonWorkTypeOptions, requiresLessonStatusConfirmation } from '../src/data/lesson-status-model.js';
import { captureLessonDrafts, captureLessonFocus, resetLessonManagementState, restoreLessonDrafts, restoreLessonFocus, shouldRestoreLessonFocus } from '../src/data/lesson-ui-state.js';
import { refreshLessonData, saveOnceWithRefresh } from '../src/data/save-state.js';

test('planned and held regular lessons offer the expected status actions', () => {
  assert.deepEqual(getLessonStatusActions({ status: 'planned', kind: 'regular' }), [
    { status: 'held', label: 'Позначити проведеним' },
    { status: 'cancelled', label: 'Скасувати урок' },
    { status: 'replaced', label: 'Мене замінили' }
  ]);
  assert.deepEqual(getLessonStatusActions({ status: 'held', kind: 'regular' }), [
    { status: 'cancelled', label: 'Скасувати урок' },
    { status: 'replaced', label: 'Мене замінили' }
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
    { value: null, label: 'Без власного типу', selected: true },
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

test('status and work-type saves refresh both lesson list and grid data', async () => {
  for (const mutation of ['status', 'workType']) {
    const calls = [];
    const state = { lessons: [], gridData: null };
    const result = await saveOnceWithRefresh({ pending: false, saved: false }, {
      save: async () => mutation,
      refresh: async () => {
        const refreshed = await refreshLessonData({
          journalId: 'journal-1',
          gridMonth: '2026-12',
          getLessons: async (journalId) => {
            calls.push(['lessons', journalId]);
            return [{ id: 'lesson-1', status: mutation === 'status' ? 'cancelled' : 'held' }];
          },
          getJournalGrid: async (query) => {
            calls.push(['grid', query]);
            return { lessons: [{ id: 'lesson-1', workType: mutation === 'workType' ? 'control' : null }] };
          }
        });
        state.lessons = refreshed.lessons;
        state.gridData = refreshed.gridData;
      }
    });
    assert.equal(result.status, 'refreshed');
    assert.deepEqual(calls, [
      ['lessons', 'journal-1'],
      ['grid', { journalId: 'journal-1', from: '2026-12-01', to: '2026-12-31' }]
    ]);
    assert.equal(state.lessons[0].id, 'lesson-1');
    assert.equal(state.gridData.lessons[0].id, 'lesson-1');
  }
});

test('lesson refresh skips grid query when no month is active', async () => {
  let gridCalls = 0;
  const result = await refreshLessonData({
    journalId: 'journal-1',
    gridMonth: null,
    getLessons: async () => [{ id: 'lesson-1' }],
    getJournalGrid: async () => { gridCalls += 1; }
  });
  assert.deepEqual(result, { lessons: [{ id: 'lesson-1' }] });
  assert.equal(gridCalls, 0);
});

test('lesson-management rerender draft helpers preserve unsaved student field values', () => {
  const field = { name: 'homework', value: 'Чернетка', checked: false, type: 'text' };
  const form = {
    dataset: { formKey: 'record:student-1' },
    elements: [field],
    querySelector: () => null
  };
  const root = { querySelectorAll: (selector) => selector === 'form[data-form-key]' ? [form] : [] };
  const drafts = captureLessonDrafts(root);
  field.value = 'Старе значення';
  restoreLessonDrafts(root, drafts);
  assert.equal(field.value, 'Чернетка');
});

test('opening a different lesson clears prior status confirmation, note and error', () => {
  const state = {
    lessonStatusConfirm: 'cancelled',
    lessonStatusNote: 'Примітка уроку A',
    lessonManagementError: 'Помилка уроку A'
  };
  resetLessonManagementState(state, { id: 'lesson-b', note: 'Примітка уроку B' });
  assert.equal(state.lessonStatusConfirm, null);
  assert.equal(state.lessonStatusNote, 'Примітка уроку B');
  assert.equal(state.lessonManagementError, '');
});

test('opening a lesson without a note clears the previous lesson note', () => {
  const state = { lessonStatusConfirm: 'replaced', lessonStatusNote: 'Стара', lessonManagementError: 'Помилка' };
  resetLessonManagementState(state, { id: 'lesson-c', note: null });
  assert.equal(state.lessonStatusConfirm, null);
  assert.equal(state.lessonStatusNote, '');
  assert.equal(state.lessonManagementError, '');
});

test('lesson-management rerender restores keyboard focus to the work-type selector', () => {
  let focused = false;
  const selector = {
    matches: (query) => query === '[data-lesson-work-type]',
    focus: () => { focused = true; }
  };
  const focus = captureLessonFocus(selector);
  const root = {
    querySelector: (query) => query === '[data-lesson-work-type]' ? selector : null
  };
  restoreLessonFocus(root, focus);
  assert.equal(focused, true);
});

test('lesson confirmation rerender returns focus to an available status action', () => {
  let focused = false;
  const action = { dataset: { lessonStatusAction: 'cancelled' }, focus: () => { focused = true; } };
  const root = {
    querySelector: (query) => query === '[data-lesson-status-action]' ? action : null,
    querySelectorAll: () => [action]
  };
  restoreLessonFocus(root, { kind: 'cancel' });
  assert.equal(focused, true);
});


test('lesson save captures focus before disabling controls and restores the same element afterward', async () => {
  const source = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function saveLessonMutation(save) {');
  const end = source.indexOf('\n}\n\nasync function saveLessonStatus', start);
  const mutation = start < 0 || end < 0 ? '' : source.slice(start, end);
  assert.ok(mutation, 'saveLessonMutation must remain available for this regression check');
  const captureIndex = mutation.indexOf('captureLessonFocus(document.activeElement)');
  const saveIndex = mutation.indexOf('saveOnceWithRefresh(');
  assert.notEqual(captureIndex, -1, 'saveLessonMutation must capture the active element');
  assert.notEqual(saveIndex, -1, 'saveLessonMutation must call saveOnceWithRefresh');
  assert.ok(
    mutation.includes('shouldRestoreLessonFocus(document.activeElement, document.body)'),
    'the saved focus must be restored only when the rerender leaves focus on body'
  );
  assert.ok(
    captureIndex < saveIndex,
    'focus must be captured before saveOnceWithRefresh can disable the active control'
  );
  assert.ok(
    mutation.indexOf('renderLessonWindowPreservingDrafts()') < mutation.indexOf('restoreLessonFocus(app, focus)'),
    'focus must be restored after the save and lesson-window rerender'
  );

  const calls = [];
  let activeElement;
  const selector = {
    matches: (query) => query === '[data-lesson-work-type]',
    focus: () => {
      calls.push('focus-restored');
      activeElement = selector;
    }
  };
  activeElement = selector;
  const focus = captureLessonFocus(activeElement);
  calls.push('focus-captured');

  const result = await saveOnceWithRefresh({ pending: false, saved: false }, {
    save: async () => { calls.push('save'); },
    refresh: async () => { calls.push('refresh'); },
    setBusy: (busy) => {
      if (busy) {
        calls.push('disabled');
        activeElement = null;
      } else {
        calls.push('enabled');
      }
    }
  });

  assert.equal(result.status, 'refreshed');
  assert.deepEqual(calls, ['focus-captured', 'disabled', 'save', 'refresh', 'enabled']);
  const root = {
    querySelector: (query) => query === '[data-lesson-work-type]' ? selector : null
  };
  restoreLessonFocus(root, focus);
  assert.equal(activeElement, selector);
  assert.equal(calls.at(-1), 'focus-restored');
});


test('lesson save restores captured focus only after focus has actually been lost', () => {
  const body = {};
  const studentField = { name: 'homework' };
  assert.equal(shouldRestoreLessonFocus(studentField, body), false);
  assert.equal(shouldRestoreLessonFocus(body, body), true);
  assert.equal(shouldRestoreLessonFocus(null, body), true);

  let activeElement = studentField;
  let restored = false;
  if (shouldRestoreLessonFocus(activeElement, body)) {
    restoreLessonFocus({ querySelector: () => ({ focus: () => { restored = true; } }) }, { kind: 'selector', selector: '[data-lesson-work-type]' });
  }
  assert.equal(activeElement, studentField);
  assert.equal(restored, false);
});
