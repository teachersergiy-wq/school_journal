import test from 'node:test';
import assert from 'node:assert/strict';
import { bindQuickJournal } from '../src/quick-journal-ui.js';
import { createQuickJournalQueue } from '../src/data/quick-journal.js';

function fixture(onIdle = () => {}) {
  const lessons = [{ id: 'a', date: '2026-11-09', continuousNumber: 1 },
    { id: 'b', date: '2027-01-11', continuousNumber: 2 }];
  const students = [1, 2, 3].map((n) => ({ id: 's' + n, fullName: 'Учень ' + n }));
  const grid = { lessons, students, cells: {} }, handlers = {}, values = new Map();
  const status = { textContent: '', isConnected: true };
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
    return {
      dataset: { gridCell: lesson.id, gridStudent: student.id }, disabled: lesson.id === 'b', textContent: '',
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
  const binding = bindQuickJournal({ root: { querySelector: (s) => s.includes('compact') ? scroll : status },
    grid, repo, queue, journalId: 'j', getToday: () => '2026-12-27', onIdle });
  const key = (key, shiftKey = false) => {
    let prevented = false;
    handlers.keydown({ target: focused, key, shiftKey, preventDefault() { prevented = true; } });
    return prevented;
  };
  return { buttons, binding, key, queue, grid, repo, status, values, focused: () => focused };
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
