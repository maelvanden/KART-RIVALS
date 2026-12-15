import test from 'node:test';
import assert from 'node:assert/strict';
import { duelShareText, eloShareText, inviteText, withStoreLink } from './share-text.ts';

const h = (o) => ({ my_wins: 0, their_wins: 0, draws: 0, matches: 0, elo_net: 0, last_played_at: null, last_outcome: null, last_track: null, ...o });

test('pas de duel, pas de texte à partager', () => {
  assert.equal(duelShareText(h({}), 'Max'), null);
});

test('duel : score, verdict et ELO net', () => {
  assert.match(duelShareText(h({ my_wins: 3, their_wins: 1, matches: 4, elo_net: 42 }), 'Max'), /Max : 3–1 \(4 matchs\)\. Je mène le duel, \+42 ELO/);
  assert.match(duelShareText(h({ my_wins: 1, their_wins: 2, matches: 3, elo_net: -17 }), 'Max'), /Max me mène, -17 ELO/);
  assert.match(duelShareText(h({ my_wins: 1, their_wins: 1, matches: 1 }), 'Max'), /Égalité parfaite, \+0 ELO.*\(1 match\)|\(1 match\)\. Égalité/);
});

test('ELO : bilan, ELO actuel et record', () => {
  const s = { current: 1045, peak: 1050, low: 1020, net: 45, matches: 4, firstAt: '', lastAt: '' };
  assert.match(eloShareText(s, '30 jours'), /\+45 ELO sur 30 jours \(4 matchs\).*1045.*record 1050/);
});

test('le lien de la boutique n’est ajouté que s’il existe', () => {
  assert.equal(withStoreLink('Salut', null), 'Salut');
  assert.equal(withStoreLink('Salut', '  '), 'Salut');
  assert.equal(withStoreLink('Salut', 'https://apps.apple.com/app/x'), 'Salut\nhttps://apps.apple.com/app/x');
});

test('invitation : le pseudo permet de retrouver le pilote, et le lien suit s’il existe', () => {
  const text = inviteText('Mael_44');
  assert.match(text, /Kart Rivals/);
  assert.match(text, /« Mael_44 »/);
  assert.equal(withStoreLink(text, 'https://apps.apple.com/app/x'), `${text}\nhttps://apps.apple.com/app/x`);
});
