import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonDaysLeft, seasonHeadline, seasonLabel } from './season.ts';

const now = new Date('2026-12-14T12:00:00Z').getTime();

test('libellé de saison', () => {
  assert.equal(seasonLabel('2026-Q4'), 'T4 2026');
  assert.equal(seasonLabel('n’importe quoi'), 'n’importe quoi');
});

test('jours restants : arrondis au jour supérieur, jamais négatifs', () => {
  assert.equal(seasonDaysLeft('2026-12-31T23:00:00Z', now), 18);
  assert.equal(seasonDaysLeft('2026-12-14T18:00:00Z', now), 1);
  assert.equal(seasonDaysLeft('2026-12-01T00:00:00Z', now), 0);
});

test('phrase d’en-tête', () => {
  assert.equal(seasonHeadline('2026-Q4', '2026-12-31T23:00:00Z', now), 'Saison T4 2026 · se termine dans 18 jours');
  assert.equal(seasonHeadline('2026-Q4', '2026-12-15T10:00:00Z', now), 'Saison T4 2026 · se termine demain');
  assert.equal(seasonHeadline('2026-Q4', '2026-12-14T00:00:00Z', now), 'Saison T4 2026 · se termine aujourd’hui');
});
