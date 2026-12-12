import test from 'node:test';
import assert from 'node:assert/strict';
import { compact, normalize, lapTimesIn, findDate, clockTimesIn, linesWithName, lapMatches, looksLikeTimingTicket, mentionsTrack, checkTicketText } from '../ticket-ocr.ts';

test('normalisation : accents, casse, espaces ; compact garde lettres et chiffres', () => {
  assert.equal(normalize('  ÉLODIE   Dupont '), 'elodie dupont');
  assert.equal(compact('Jean-Dupont'), 'jeandupont');
  assert.equal(compact('JEAN DUPONT'), 'jeandupont');
  assert.equal(compact('Zoé d’Arc'), 'zoedarc');
});

test('temps au tour : formats français, minutes et précisions', () => {
  assert.deepEqual(lapTimesIn('DUPONT 47.312'), [{ ms: 47312, decimals: 3 }]);
  assert.deepEqual(lapTimesIn('DUPONT 47,31'), [{ ms: 47310, decimals: 2 }]);
  assert.deepEqual(lapTimesIn('1:02.345'), [{ ms: 62345, decimals: 3 }]);
  assert.deepEqual(lapTimesIn("1'02\"345"), [{ ms: 62345, decimals: 3 }]);
  assert.deepEqual(lapTimesIn('5.123'), [], 'moins de 10 s : pas un tour de kart');
  assert.deepEqual(lapTimesIn('75.123'), [], 'secondes ≥ 60 : ignoré');
  assert.deepEqual(lapTimesIn('rien ici'), []);
});

test('dates imprimées', () => {
  assert.equal(findDate('Le 15/10/2026 à 14:25'), '2026-10-15');
  assert.equal(findDate('15-10-26'), '2026-10-15');
  assert.equal(findDate('15.10.2026'), '2026-10-15');
  assert.equal(findDate('2026-10-15'), '2026-10-15');
  assert.equal(findDate('5/1/2026'), '2026-01-05');
  assert.equal(findDate('32/10/2026'), null);
  assert.equal(findDate('15/13/2026'), null);
  assert.equal(findDate('pas de date'), null);
  assert.equal(findDate('tour 47.312'), null);
});

test('heures imprimées : séparées des temps au tour', () => {
  assert.deepEqual(clockTimesIn('Session 14:25'), ['14:25']);
  assert.deepEqual(clockTimesIn('14h25'), ['14:25']);
  assert.deepEqual(clockTimesIn('14:25:30'), ['14:25:30']);
  assert.deepEqual(clockTimesIn('25:00'), []);
  assert.deepEqual(clockTimesIn('Meilleur 47.312'), []);
});

test('nom du pilote : tolère une faute de lecture tous les 6 caractères', () => {
  const lines = ['pilote temps', 'martin paul 36.456', 'dupont jean 35.123'];
  assert.deepEqual(linesWithName(lines, 'Dupont'), [2]);
  assert.deepEqual(linesWithName(lines, 'DUP0NT'), [2], '6 lettres : une faute de lecture tolérée');
  assert.deepEqual(linesWithName(lines, 'DUP00T'), [], '6 lettres : deux fautes refusées');
  assert.deepEqual(linesWithName(['martin 36.456'], 'M4rtin'), [0]);
  assert.deepEqual(linesWithName(['jules 36.456'], 'Ju1es'), [], '5 lettres : aucune tolérance');
  assert.deepEqual(linesWithName(['jean-baptiste martin'], 'Jean Baptiste Mart1n'), [0]);
  assert.deepEqual(linesWithName(lines, 'x'), [], 'nom trop court');
  assert.deepEqual(linesWithName(lines, 'Garcia'), []);
});

test('le temps doit figurer sur la ligne du nom (classement) ou sur le ticket (individuel)', () => {
  const sheet = ['dupont 35.123', 'martin 36.456'];
  assert.equal(lapMatches(sheet, [0], 35123), true);
  assert.equal(lapMatches(sheet, [0], 36456), false, 'le temps d’un autre pilote ne compte pas');
  const single = ['pilote dupont', 'meilleur tour 35.123'];
  assert.equal(lapMatches(single, [0], 35123), true);
  assert.equal(lapMatches(['dupont 35.12'], [0], 35129), true, 'ticket au centième : arrondi à l’imprimé');
  assert.equal(lapMatches(['dupont 35.12'], [0], 35133), false);
  assert.equal(lapMatches(['dupont 35.123'], [0], 35129), false, 'au millième : égalité stricte');
});

test('un vrai ticket : 3 temps et du vocabulaire karting', () => {
  assert.equal(looksLikeTimingTicket(['meilleur tour', 'a 35.123', 'b 36.456', 'c 37.001']), true);
  assert.equal(looksLikeTimingTicket(['meilleur tour', 'a 35.123']), false, 'trop peu de temps');
  assert.equal(looksLikeTimingTicket(['a 35.123', 'b 36.456', 'c 37.001']), false, 'aucun mot du métier');
});

test('circuit : nom ou ville, mots génériques ignorés', () => {
  const lines = ['karting de lyon'];
  assert.equal(mentionsTrack(lines, 'Circuit Zeta', 'Lyon'), true, 'la ville suffit');
  assert.equal(mentionsTrack(['autre piste'], 'Circuit Zeta', 'Lyon'), false);
  assert.equal(mentionsTrack(['rien'], 'Karting Club', 'Sur'), true, 'aucun mot distinctif : contrôle ignoré');
});

test('checkTicketText : l’heure retenue est la plus tôt imprimée', () => {
  const text = ['KARTING ZETA LYON', 'Session course 15/10/2026 14:25', 'Impression 15/10/2026 15:10', 'Pilote DUPONT 35.123', 'MARTIN 36.456', 'BLANC 37.001'].join('\n');
  const r = checkTicketText(text, { name: 'Dupont', lapMs: 35123, trackName: 'Circuit Zeta', trackCity: 'Lyon' });
  assert.deepEqual(r, { ok: true, date: '2026-10-15', time: '14:25', lapMs: 35123 });
});
