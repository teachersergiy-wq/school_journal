import test from 'node:test';
import assert from 'node:assert/strict';
import { getLessonImpact } from '../src/data/lesson-impact.js';

test('lesson impact counts student records and assessments for confirmation', () => {
  assert.deepEqual(getLessonImpact({ students: [
    { id: 's1', record: { id: 'r1', assessments: [{ id: 'a1' }, { id: 'a2' }] } },
    { id: 's2', record: { id: 'r2', assessments: [] } },
    { id: 's3', record: null }
  ] }, 'supabase'), { recordCount: 2, assessmentCount: 2 });
});
