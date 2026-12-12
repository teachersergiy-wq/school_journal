import test from 'node:test';
import assert from 'node:assert/strict';
import { getLessonImpact } from '../src/data/lesson-impact.js';

test('lesson impact counts student records and assessments for confirmation', () => {
  assert.deepEqual(getLessonImpact({ students: [
    { id: 's1', record: { assessments: [{ id: 'a1' }, { id: 'a2' }] } },
    { id: 's2', record: { assessments: [] } },
    { id: 's3', record: null }
  ] }), { recordCount: 2, assessmentCount: 2 });
});
