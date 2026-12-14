import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFirstSlot, pickFirstTrack, showFirstChallenge, slotLabel } from './first-challenge.ts';

test('créneau par défaut : demain à 19 h, quelle que soit l’heure d’aujourd’hui', () => {
  for (const now of [new Date(2026, 11, 14, 0, 5), new Date(2026, 11, 14, 23, 59)]) {
    const d = new Date(defaultFirstSlot(now));
    assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()], [2026, 11, 15, 19, 0]);
  }
});

test('créneau par défaut : passage de fin de mois et d’année', () => {
  const d = new Date(defaultFirstSlot(new Date(2026, 11, 31, 10, 0)));
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2027, 0, 1]);
});

test('libellé du créneau', () => {
  const now = new Date(2026, 11, 14, 10, 0);
  assert.equal(slotLabel(defaultFirstSlot(now), now), 'demain à 19 h');
  assert.match(slotLabel(new Date(2026, 11, 19, 14, 0).getTime(), now), /^samedi à 14 h$/);
});

test('circuit : le favori s’il est connu, sinon le premier ; rien sans circuit', () => {
  const tracks = [{ id: 'a' }, { id: 'b' }];
  assert.equal(pickFirstTrack('b', tracks), 'b');
  assert.equal(pickFirstTrack('inconnu', tracks), 'a');
  assert.equal(pickFirstTrack(null, tracks), 'a');
  assert.equal(pickFirstTrack('a', []), null);
  assert.equal(pickFirstTrack('a', undefined), null);
});

test('affichage : seulement un pilote sans match ni défi, avec des rivaux à proposer', () => {
  assert.equal(showFirstChallenge({ matchesPlayed: 0, openChallenges: 0, rivals: 3 }), true);
  assert.equal(showFirstChallenge({ matchesPlayed: 1, openChallenges: 0, rivals: 3 }), false);
  assert.equal(showFirstChallenge({ matchesPlayed: 0, openChallenges: 1, rivals: 3 }), false);
  assert.equal(showFirstChallenge({ matchesPlayed: 0, openChallenges: undefined, rivals: 3 }), false, 'défis pas encore chargés');
  assert.equal(showFirstChallenge({ matchesPlayed: 0, openChallenges: 0, rivals: 0 }), false);
});
