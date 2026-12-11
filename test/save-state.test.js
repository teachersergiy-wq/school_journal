import test from 'node:test';
import assert from 'node:assert/strict';
import { runJournalMarkChange, saveOnceWithRefresh } from '../src/data/save-state.js';

test('failed journal-mark request restores the previous radio selection and unlocks controls', async () => {
  let selection = 'assessment-old';
  const busy = [];
  let shownError = '';
  const result = await runJournalMarkChange({
    previousValue: 'assessment-old',
    nextValue: 'assessment-new',
    persist: async () => { throw new Error('Не вдалося обрати оцінку.'); },
    setSelection: (value) => { selection = value; },
    setBusy: (value) => busy.push(value),
    onError: (error) => { shownError = error.message; }
  });

  assert.equal(result.status, 'failed');
  assert.equal(selection, 'assessment-old');
  assert.deepEqual(busy, [true, false]);
  assert.equal(shownError, 'Не вдалося обрати оцінку.');
});

test('successful write followed by refresh failure is saved once and cannot be repeated', async () => {
  const state = {};
  let writes = 0;
  let refreshes = 0;
  let refreshError = '';
  const run = () => saveOnceWithRefresh(state, {
    save: async () => { writes += 1; return { id: 'assessment-new' }; },
    refresh: async () => { refreshes += 1; throw new Error('network down'); },
    onRefreshError: (error) => { refreshError = error.message; }
  });

  const first = await run();
  const second = await run();
  assert.equal(first.status, 'saved-refresh-failed');
  assert.deepEqual(first.value, { id: 'assessment-new' });
  assert.equal(second.status, 'already-saved');
  assert.equal(writes, 1);
  assert.equal(refreshes, 1);
  assert.equal(refreshError, 'network down');
  assert.equal(state.saved, true);
});
