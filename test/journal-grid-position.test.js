import test from 'node:test';
import assert from 'node:assert/strict';
import { positionJournalAtPlannedLesson } from '../src/data/journal-grid-position.js';
import { renderDesktopJournalTable } from '../src/data/journal-grid-desktop.js';

function scrollArea(width = 360, content = 1400) {
  const scroll = {
    scrollLeft: 20, clientWidth: width, scrollWidth: content,
    getBoundingClientRect: () => ({ right: width }),
    querySelectorAll: () => ['a', 'b', 'c'].map((id, i) => ({
      dataset: { gridLesson: id },
      getBoundingClientRect: () => ({ right: 180 + (i + 1) * 30 - scroll.scrollLeft })
    }))
  };
  return scroll;
}
test('first planned date aligns with the right edge, leaving later columns to the right', () => {
  const scroll = scrollArea();
  positionJournalAtPlannedLesson(scroll, [
    { id: 'a', status: 'held' }, { id: 'b', status: 'planned' }, { id: 'c', status: 'planned' }
  ]);
  assert.equal(scroll.scrollLeft, 0);
  const wide = scrollArea(240);
  positionJournalAtPlannedLesson(wide, [{ id: 'b', status: 'planned' }]);
  assert.equal(wide.scrollLeft, 0);
  const narrow = scrollArea(200);
  positionJournalAtPlannedLesson(narrow, [{ id: 'b', status: 'planned' }]);
  assert.equal(narrow.scrollLeft, 40);
});
test('all held and short tables scroll to the end without negative offsets', () => {
  const scroll = scrollArea(360, 900);
  positionJournalAtPlannedLesson(scroll, [{ id: 'a', status: 'held' }]);
  assert.equal(scroll.scrollLeft, 540);
  const short = scrollArea(360, 200);
  positionJournalAtPlannedLesson(short, []);
  assert.equal(short.scrollLeft, 0);
});
test('shared table exposes accessible unnumbered lesson cues and continuous numbers', () => {
  const html = renderDesktopJournalTable({
    lessons: [
      { id: 'one', date: '2026-09-01', continuousNumber: 1 },
      { id: 'two', date: '2026-09-02', continuousNumber: null, kind: 'substitution', otherTeacherName: 'Учитель А' },
      { id: 'three', date: '2026-09-03', continuousNumber: null, kind: 'extra' }
    ], students: [{ id: 's', fullName: 'Учень А', number: 1 }], cells: {}
  }, { today: '2026-12-01', escape: String });
  assert.match(html, /заміна за Учитель А/);
  assert.match(html, /додатковий урок/);
  assert.match(html, /<tfoot>.*Номер уроку/s);
  assert.match(html, /data-grid-lesson="one"/);
});
