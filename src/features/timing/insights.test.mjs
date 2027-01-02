import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeLaps, recordAfterImport } from './insights.ts';

const s = (best_lap_ms, review_status = 'approved', connection_id = 'c') => ({ connection_id, best_lap_ms, review_status });

test('record après import : premier temps ou temps battu, sur ce circuit seulement', () => {
  assert.deepEqual(recordAfterImport([], [s(45000)], 'c'), { lapMs: 45000, previousMs: null });
  assert.deepEqual(recordAfterImport([s(45000)], [s(45000), s(44000, 'pending')], 'c'), { lapMs: 44000, previousMs: 45000 });
  assert.equal(recordAfterImport([s(45000)], [s(45000), s(45000)], 'c'), null);
  assert.equal(recordAfterImport([s(45000)], [s(45000), s(20000, 'rejected')], 'c'), null);
  assert.equal(recordAfterImport([], [s(30000, 'approved', 'autre')], 'c'), null);
});

test('analyse : meilleur tour, moyenne et régularité sans les tours lents', () => {
  assert.deepEqual(analyzeLaps([60000, 45000, 44000, 46000, 52000]), {
    bestMs: 44000, bestLap: 3, averageMs: 45000, spreadMs: 667, cleanLaps: 3, slowLaps: [1, 5],
  });
});

test('analyse : trop peu de tours propres, rien n’est affirmé', () => {
  assert.equal(analyzeLaps([]), null);
  assert.equal(analyzeLaps([45000, 45100]), null);
  assert.equal(analyzeLaps([44000, 60000, 61000]), null);
});
