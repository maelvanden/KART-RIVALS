import test from 'node:test';
import assert from 'node:assert/strict';
import { pointsInPeriod, summarize } from './elo-stats.ts';

const now = new Date('2026-12-12T12:00:00Z').getTime();
const ago = (d) => new Date(now - d * 86400000).toISOString();
const pts = [
  { delta: 20, elo_after: 1020, created_at: ago(200) },
  { delta: 30, elo_after: 1050, created_at: ago(60) },
  { delta: -10, elo_after: 1040, created_at: ago(10) },
  { delta: 5, elo_after: 1045, created_at: ago(1) },
];

test('les périodes filtrent selon la date du match', () => {
  assert.equal(pointsInPeriod(pts, '30d', now).length, 2);
  assert.equal(pointsInPeriod(pts, '90d', now).length, 3);
  assert.equal(pointsInPeriod(pts, 'all', now).length, 4);
});

test('le résumé donne ELO actuel, record, plancher et bilan', () => {
  const s = summarize(pts);
  assert.deepEqual([s.current, s.peak, s.low, s.net, s.matches], [1045, 1050, 1020, 45, 4]);
  assert.equal(s.firstAt, pts[0].created_at);
  assert.equal(s.lastAt, pts[3].created_at);
});

test('le record n’est pas forcément le dernier point', () => {
  assert.equal(summarize(pts.slice(0, 3)).peak, 1050);
  assert.equal(summarize(pts.slice(0, 3)).current, 1040);
});

test('aucun point : pas de résumé', () => {
  assert.equal(summarize([]), null);
  assert.equal(pointsInPeriod([], '30d', now).length, 0);
});
