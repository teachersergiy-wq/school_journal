import test from 'node:test';
import assert from 'node:assert/strict';
import { sequenceNeighbors, orderedLessonIds, createSequenceRequests, createLessonWrites, canMoveInSequence } from '../src/data/sequence-nav.js';

test('neighbors stop at the ends and use the saved position when an item disappears', () => {
  assert.deepEqual(sequenceNeighbors(['a','b','c'], 'a'), { index: 0, previous: null, next: 'b' });
  assert.deepEqual(sequenceNeighbors(['a','b','c'], 'c'), { index: 2, previous: 'b', next: null });
  assert.deepEqual(sequenceNeighbors(['a','c'], 'b', 1), { index: 1, previous: 'a', next: 'c' });
  assert.deepEqual(sequenceNeighbors([], 'b', 1), { index: 0, previous: null, next: null });
});
test('lessons use date and slot order and exclude inactive statuses', () => {
  const rows = [
    { id: 'c', date: '2027-02-01', number: 1, status: 'held' },
    { id: 'b', date: '2027-01-01', number: 2, status: 'planned' },
    { id: 'x', date: '2027-01-01', number: 1, status: 'cancelled' },
    { id: 'a', date: '2027-01-01', number: 1, status: 'held' },
    { id: 'y', date: '2027-01-01', number: 3, status: 'replaced' }
  ];
  assert.deepEqual(orderedLessonIds(rows), ['a','b','c']);
  assert.equal(rows[0].id, 'c');
});
test('navigation waits for writes and asks about unsaved fields', async () => {
  const writes = createLessonWrites();
  let release;
  writes.track(new Promise(resolve => { release = resolve; }));
  let confirmed = false;
  const moving = canMoveInSequence({ waitForWrites: () => writes.whenIdle(), isCurrent: () => true,
    isDirty: () => true, confirm: () => { confirmed = true; return false; } });
  assert.equal(confirmed, false);
  release();
  assert.equal(await moving, false);
  assert.equal(confirmed, true);
});
test('failed writes and late requests prevent navigation', async () => {
  const writes = createLessonWrites(), requests = createSequenceRequests();
  let release;
  writes.track(new Promise(resolve => { release = resolve; }));
  const first = requests.begin();
  const moving = canMoveInSequence({ waitForWrites: () => writes.whenIdle(), isCurrent: () => requests.isCurrent(first),
    isDirty: () => false, confirm: () => true });
  requests.begin();
  release({ status: 'save-failed' });
  assert.equal(await moving, false);
  assert.equal(requests.isCurrent(first), false);
});
