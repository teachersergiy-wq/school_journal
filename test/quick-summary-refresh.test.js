import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuickJournalQueue } from '../src/data/quick-journal.js';
import { captureQuickGridView, createQuickSummaryRefresh, restoreQuickGridFocus } from '../src/data/quick-summary-refresh.js';

test('refresh waits for the quick queue, reloads summaries and preserves the grid view', async () => {
  const queue = createQuickJournalQueue();
  let release, loaded = 0, draft = false, mode = true, focused;
  const gate = new Promise((resolve) => { release = resolve; });
  const active = { tagName: 'BUTTON', id: '', name: '', dataset: { gridCell: 'l', gridStudent: 's' } };
  const scroll = { scrollLeft: 321, scrollTop: 54 };
  const nextScroll = { scrollLeft: 0, scrollTop: 0 };
  const next = { ...active, focus(options) { focused = options; } };
  const root = {
    querySelector: () => scroll, contains: (el) => el === active, querySelectorAll: () => [next]
  };
  let summaries;
  const refresh = createQuickSummaryRefresh({
    queue, hasDraft: () => draft, isCurrent: () => true,
    load: async () => { loaded++; return { topics: 9, term: 8 }; },
    apply: (data) => {
      const view = captureQuickGridView(root, active);
      summaries = data;
      nextScroll.scrollLeft = view.left; nextScroll.scrollTop = view.top;
      restoreQuickGridFocus(root, view.focus);
    },
    onError: (error) => { throw error; }
  });
  queue.enqueue(() => gate);
  const pending = refresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(loaded, 0);
  release(); await pending;
  assert.deepEqual(summaries, { topics: 9, term: 8 });
  assert.deepEqual(nextScroll, { scrollLeft: 321, scrollTop: 54 });
  assert.deepEqual(focused, { preventScroll: true });
  assert.equal(mode, true);
  draft = true; await refresh(); assert.equal(loaded, 1);
});

test('a newer edit or navigation prevents stale summaries from being applied', async () => {
  const queue = createQuickJournalQueue();
  let release, current = true, applied = 0;
  const gate = new Promise((resolve) => { release = resolve; });
  const refresh = createQuickSummaryRefresh({
    queue, hasDraft: () => false, isCurrent: () => current,
    load: () => gate, apply: () => { applied++; }, onError: (error) => { throw error; }
  });
  const pending = refresh();
  await new Promise((resolve) => setImmediate(resolve));
  current = false; release({}); await pending;
  assert.equal(applied, 0);
});
