import test from 'node:test';
import assert from 'node:assert/strict';
import { bindQuickJournal } from '../src/quick-journal-ui.js';
import { createQuickJournalQueue } from '../src/data/quick-journal.js';

function fixture(onIdle = () => {}, failures = new Map(), cells = {}, touch = false) {
  const lessons = [{ id: 'a', date: '2026-11-09', continuousNumber: 1 },
    { id: 'b', date: '2027-01-11', continuousNumber: 2 }];
  const students = [1, 2, 3].map((n) => ({ id: 's' + n, fullName: 'Учень ' + n }));
  const grid = { lessons, students, cells: { ...cells } }, handlers = {}, values = new Map();
  const status = { textContent: '', isConnected: true };
  const choices = ['1', '9', 'н', ''].map((value) => ({
    dataset: { quickValue: value }, disabled: true,
    addEventListener(type, fn) { this[type] = fn; }
  }));
  const panel = { querySelectorAll: () => choices, getBoundingClientRect: () => ({ top: 90 }) };
  const scroll = {
    scrollLeft: 0, scrollTop: 0,
    addEventListener(type, fn) { handlers[type] = fn; },
    querySelectorAll() { return buttons; },
    querySelector() { return null; },
    contains(item) { return buttons.includes(item); },
    getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100 }; }
  };
  let focused;
  const buttons = students.flatMap((student) => lessons.map((lesson) => {
    const attributes = new Map(), classes = new Set();
    const cell = grid.cells[lesson.id + ':' + student.id];
    return {
      dataset: { gridCell: lesson.id, gridStudent: student.id }, disabled: lesson.id === 'b',
      textContent: cell?.isAbsent ? 'н' : String(cell?.mark ?? ''),
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle(c, on) { on ? classes.add(c) : classes.delete(c); } },
      closest() { return this; }, setAttribute: (k, v) => attributes.set(k, v),
      getAttribute: (k) => attributes.get(k), removeAttribute: (k) => attributes.delete(k),
      getBoundingClientRect() { return { left: 10, right: 20, top: 10, bottom: 20 }; },
      focus() { focused = this; handlers.focusin({ target: this }); }
    };
  }));
  const repo = {
    fail: false,
    async getQuickJournalRecord(j, l, s) {
      if (this.fail) throw Error('offline');
      return { date: '2026-11-09', status: 'held', record: values.get(l + ':' + s) ?? null };
    },
    async saveLessonRecord(lessonId, studentId, record) { values.set(lessonId + ':' + studentId, record); },
    async createAssessment({ lessonId, studentId, value, kind }) {
      const id = lessonId + ':' + studentId;
      values.set(id, { assessments: [{ id, value, kind, inJournal: false }] });
      return { id };
    },
    async setJournalMark(id) { values.get(id).assessments[0].inJournal = true; },
    async updateAssessment({ assessmentId, value }) { values.get(assessmentId).assessments[0].value = value; },
    async clearJournalMark(id, student) { values.get(id + ':' + student).assessments[0].inJournal = false; }
  };
  const queue = createQuickJournalQueue();
  const binding = bindQuickJournal({ root: { querySelector: (s) => s.includes('compact') ? scroll : s.includes('panel') ? panel : status },
    grid, repo, queue, journalId: 'j', getToday: () => '2026-12-27', failures, onIdle, touchMode: () => touch });
  const key = (key, shiftKey = false) => {
    let prevented = false;
    handlers.keydown({ target: focused, key, shiftKey, preventDefault() { prevented = true; } });
    return prevented;
  };
  return { buttons, binding, key, queue, grid, repo, status, values, focused: () => focused,
    clickCell: (index) => handlers.click?.({ target: buttons[index] }),
    choose: (value) => choices.find((choice) => choice.dataset.quickValue === value)?.click?.(),
    choices };
}
const settle = async (queue) => { await queue.whenIdle(); await new Promise((resolve) => setImmediate(resolve)); };

test('notifies after the final quick save so summaries can refresh', async () => {
  let idle = 0;
  const f = fixture(() => { idle++; });
  f.binding.focusFirst();
  f.key('8'); f.key('Enter');
  f.key('9'); f.key('Enter');
  assert.equal(idle, 0);
  await settle(f.queue);
  assert.equal(idle, 1);
  assert.equal(f.values.size, 2);
});

test('keyboard fills a whole column, skips future cells, and cancels drafts', async () => {
  const f = fixture();
  f.binding.focusFirst();
  f.key('8'); f.key('Enter');
  f.key('1'); f.key('2'); f.key('Enter');
  f.key('9'); f.key('Enter');
  await settle(f.queue);
  assert.deepEqual([...f.values.values()].map((r) => r.assessments[0].value), [8, 12, 9]);
  assert.equal(f.focused(), f.buttons[4]);
  f.key('1'); f.key('Escape');
  assert.equal(f.buttons[4].textContent, '9');
  f.key('Delete'); await settle(f.queue);
  assert.equal(f.values.get('a:s3').assessments[0].inJournal, false);
});

test('failed saves restore the previous cell and show the reason', async () => {
  const f = fixture();
  f.grid.cells['a:s1'] = { mark: 7, isAbsent: false };
  f.repo.fail = true; f.binding.focusFirst();
  f.key('9'); f.key('Tab'); await settle(f.queue);
  assert.equal(f.buttons[0].textContent, '7');
  assert.equal(f.buttons[0].getAttribute('aria-invalid'), 'true');
  assert.match(f.status.textContent, /offline/);
  assert.equal(f.focused(), f.buttons[2]);
});

test('touch panel writes and clears in the same column, skipping future cells', async () => {
  const f = fixture(() => {}, new Map(), { 'a:s2': { mark: 7 } }, true);
  f.values.set('a:s2', { journalAssessmentId: 'old', assessments: [{ id: 'old', inJournal: true }] });
  assert.ok(f.choices.every((choice) => choice.disabled));
  f.clickCell(0);
  assert.ok(f.choices.every((choice) => !choice.disabled));
  f.choose('9');
  assert.equal(f.focused(), f.buttons[2]);
  f.choose('');
  assert.equal(f.focused(), f.buttons[4]);
  f.choose('н');
  await settle(f.queue);
  assert.equal(f.values.get('a:s1').assessments[0].value, 9);
  assert.equal(f.grid.cells['a:s2'].mark, null);
  assert.equal(f.values.get('a:s2').assessments[0].inJournal, false);
  assert.equal(f.values.get('a:s3').isAbsent, true);
  assert.equal(f.focused(), f.buttons[4]);
});

test('touch panel ignores disabled cells and keeps failed saves visible', async () => {
  const f = fixture(() => {}, new Map(), { 'a:s1': { mark: 7 } }, true);
  f.clickCell(1);
  assert.ok(f.choices.every((choice) => choice.disabled));
  f.repo.fail = true;
  f.clickCell(0); f.choose('9');
  await settle(f.queue);
  assert.equal(f.buttons[0].textContent, '7');
  assert.equal(f.buttons[0].getAttribute('aria-invalid'), 'true');
  assert.match(f.status.textContent, /offline/);
});

test('failed absence and grade remain marked after summary redraw until each retry succeeds', async () => {
  const failures = new Map();
  const first = fixture(() => {}, failures);
  first.grid.cells['a:s1'] = { mark: 7, isAbsent: false };
  first.repo.fail = true;
  first.binding.focusFirst();
  first.key('y'); first.key('Enter');
  first.key('9'); first.key('Enter');
  await settle(first.queue);
  assert.equal(failures.size, 2);

  const redrawn = fixture(() => {}, failures, first.grid.cells);
  assert.match(redrawn.status.textContent, /offline/);
  assert.doesNotMatch(redrawn.status.textContent, /Готово до введення/);
  for (const button of redrawn.buttons.slice(0, 3).filter((b) => !b.disabled)) {
    assert.equal(button.getAttribute('aria-invalid'), 'true');
    assert.equal(button.getAttribute('title'), 'offline');
  }
  assert.equal(redrawn.buttons[0].textContent, '7');
  redrawn.binding.focusFirst();
  redrawn.key('y'); redrawn.key('Enter');
  await settle(redrawn.queue);
  assert.equal(failures.size, 1);
  assert.match(redrawn.status.textContent, /offline/);
  assert.equal(redrawn.buttons[2].getAttribute('aria-invalid'), 'true');
});
