// Lecture des tickets Time Attack (texte OCR) et règles d'horaire, utilisées par l'Edge Function time-attack-ticket.
// Lancer : npm test
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkTicketText,
  clockTimesIn,
  findDate,
  lapTimesIn,
  linesWithName,
  looksLikeTimingTicket,
  mentionsTrack,
  normalize,
} from '../ticket-ocr.ts';
import { checkTicketTiming, localDate, wallClockToUtc } from '../time-attack-rules.ts';

const SHEET = `SPEEDPARK ANGERS - Beaucouzé
Session du 15/10/2026 14:25
Classement   Pilote        Meilleur tour  Ecart
1  LEA DUPONT    47.312   -
2  MAX MARTIN    47.900   0.588
3  TOM           48.250   0.938
Imprimé à 14:41`;

const claim = { name: 'Léa Dupont', lapMs: 47_312, trackName: 'SpeedPark Angers', trackCity: 'Beaucouzé' };

test('feuille de classement valide : date et heure de session', () => {
  assert.deepEqual(checkTicketText(SHEET, claim), { ok: true, date: '2026-10-15', time: '14:25', lapMs: 47_312 });
});

test('refus : nom absent, temps d’un autre pilote, autre circuit', () => {
  assert.deepEqual(checkTicketText(SHEET, { ...claim, name: 'Paul Durand' }), { ok: false, code: 'NAME_NOT_FOUND' });
  assert.deepEqual(checkTicketText(SHEET, { ...claim, lapMs: 47_900 }), { ok: false, code: 'LAP_NOT_FOUND' },
    'sur une feuille de classement, le temps doit être sur la ligne du pilote');
  assert.deepEqual(checkTicketText(SHEET, { ...claim, trackName: 'MK Racing', trackCity: 'Cholet' }),
    { ok: false, code: 'TRACK_NOT_FOUND' });
});

test('refus : pas un ticket de chronométrage, date ou heure illisibles', () => {
  assert.deepEqual(checkTicketText('Boulangerie Martin\nBaguette 1,20\nTotal 3,40\n15/10/2026 08:12', claim),
    { ok: false, code: 'NOT_A_TICKET' });
  assert.deepEqual(checkTicketText(SHEET.replace('15/10/2026', 'jeudi'), claim), { ok: false, code: 'TICKET_DATE_UNREADABLE' });
  const noClock = SHEET.replace(' 14:25', '').replace('Imprimé à 14:41', '');
  assert.deepEqual(checkTicketText(noClock, claim), { ok: false, code: 'TICKET_TIME_UNREADABLE' });
});

test('tolère les petites erreurs de lecture de l’OCR sur le nom', () => {
  const misread = SHEET.replace('LEA DUPONT', 'LEA DUP0NT');
  assert.equal(checkTicketText(misread, claim).ok, true, 'O lu 0 : 1 erreur tolérée pour 9 caractères');
  assert.equal(checkTicketText(SHEET.replace('LEA DUPONT', 'LE0 DUP0NT'), claim).ok, false, '2 erreurs : refusé');
});

test('ticket individuel au centième, nom en en-tête', () => {
  const ticket = `KARTING DE BEAUCOUZE
Pilote : Léa Dupont   Kart 7
15.10.2026  18h05
Tour 1  49.88
Tour 2  48.02
Tour 3  47.31
Meilleur tour 47.31`;
  assert.deepEqual(checkTicketText(ticket, claim), { ok: true, date: '2026-10-15', time: '18:05', lapMs: 47_312 },
    '47.31 imprimé correspond à 47.312 déclaré');
  assert.equal(checkTicketText(ticket, { ...claim, lapMs: 47_320 }).ok, false, 'un centième d’écart : refusé');
});

test('l’heure retenue est la plus tôt des lignes datées', () => {
  const text = SHEET.replace('Session du 15/10/2026 14:25', 'Session 15/10/2026 14:35 → 14:25');
  assert.equal(checkTicketText(text, claim).time, '14:25');
});

test('lapTimesIn reconnaît les écritures de temps au tour', () => {
  assert.deepEqual(lapTimesIn('best 47.312'), [{ ms: 47_312, decimals: 3 }]);
  assert.deepEqual(lapTimesIn('47,31'), [{ ms: 47_310, decimals: 2 }]);
  assert.deepEqual(lapTimesIn('1:02.345'), [{ ms: 62_345, decimals: 3 }]);
  assert.deepEqual(lapTimesIn(`1'02"345`), [{ ms: 62_345, decimals: 3 }]);
  assert.deepEqual(lapTimesIn('écart 0.588'), [], 'moins de 10 s : un écart, pas un tour');
  assert.deepEqual(lapTimesIn('14:25'), [], 'une heure n’est pas un tour');
  assert.deepEqual(lapTimesIn('75.123'), [], '75 secondes s’écrivent 1:15.123');
});

test('findDate et clockTimesIn', () => {
  assert.equal(findDate('le 2026-10-15'), '2026-10-15');
  assert.equal(findDate('15-10-26'), '2026-10-15');
  assert.equal(findDate('15.10.2026'), '2026-10-15');
  assert.equal(findDate('32/13/2026'), null);
  assert.equal(findDate('tour 47.312'), null);
  assert.deepEqual(clockTimesIn('14h25 puis 9:05:30'), ['14:25', '09:05:30']);
  assert.deepEqual(clockTimesIn('1:02.345'), [], 'un temps au tour n’est pas une heure');
  assert.deepEqual(clockTimesIn('25:10 et 12:61'), []);
});

test('linesWithName, mentionsTrack et looksLikeTimingTicket', () => {
  const lines = SHEET.split('\n').map(normalize);
  assert.deepEqual(linesWithName(lines, 'Léa Dupont'), [3]);
  assert.deepEqual(linesWithName(lines, 'L'), [], 'nom trop court');
  assert.equal(mentionsTrack(lines, 'SpeedPark Angers', 'Beaucouzé'), true);
  assert.equal(mentionsTrack(lines, 'Karting Indoor', 'Sur'), true, 'que des mots génériques : contrôle ignoré');
  assert.equal(mentionsTrack(lines, 'Kartland', 'Cholet'), false);
  assert.equal(looksLikeTimingTicket(lines), true);
  assert.equal(looksLikeTimingTicket(['kart session', '47.312', '48.100']), false, 'il faut 3 temps au tour');
});

test('wallClockToUtc gère le fuseau, l’heure d’été et les dates impossibles', () => {
  assert.equal(wallClockToUtc('2026-07-15', '14:25', 'Europe/Paris')?.toISOString(), '2026-07-15T12:25:00.000Z');
  assert.equal(wallClockToUtc('2026-12-01', '14:25:30', 'Europe/Paris')?.toISOString(), '2026-12-01T13:25:30.000Z');
  assert.equal(wallClockToUtc('2026-03-29', '03:30', 'Europe/Paris')?.toISOString(), '2026-03-29T01:30:00.000Z',
    'juste après le passage à l’heure d’été');
  assert.equal(wallClockToUtc('2026-02-31', '14:25', 'Europe/Paris'), null);
  assert.equal(wallClockToUtc('15/10/2026', '14:25', 'Europe/Paris'), null);
  assert.equal(wallClockToUtc('2026-10-15', '24:00', 'Europe/Paris'), null);
  assert.equal(localDate(new Date('2026-10-15T22:30:00Z'), 'Europe/Paris'), '2026-10-16', 'minuit passé à Paris');
});

test('checkTicketTiming : règle d’or, échéance et horloge du circuit', () => {
  const checkInAt = new Date('2026-10-15T12:00:00Z');
  const deadlineAt = new Date('2026-10-15T13:30:00Z');
  const receivedAt = new Date('2026-10-15T12:50:00Z');
  const at = (iso) => checkTicketTiming({ checkInAt, deadlineAt, receivedAt, ticketAt: new Date(iso) });
  assert.equal(at('2026-10-15T12:25:00Z'), null);
  assert.equal(at('2026-10-15T12:00:00Z'), 'TICKET_BEFORE_CHECK_IN', 'à l’heure exacte du check-in : refusé');
  assert.equal(at('2026-10-15T11:59:00Z'), 'TICKET_BEFORE_CHECK_IN');
  assert.equal(at('2026-10-15T13:00:00Z'), null, '10 min de tolérance après la réception');
  assert.equal(at('2026-10-15T13:00:01Z'), 'TICKET_IN_FUTURE');
  assert.equal(
    checkTicketTiming({ checkInAt, deadlineAt, receivedAt: new Date('2026-10-15T13:30:01Z'), ticketAt: new Date('2026-10-15T12:25:00Z') }),
    'DEADLINE_PASSED',
  );
});
