import test from 'node:test';
import assert from 'node:assert/strict';
import { wallClockToUtc, localDate, checkTicketTiming, MAX_TICKET_ATTEMPTS, FUTURE_TOLERANCE_MS } from '../time-attack-rules.ts';

const PARIS = 'Europe/Paris';
const iso = (d) => d?.toISOString();

test('heure d’hiver (UTC+1) et d’été (UTC+2) à Paris', () => {
  assert.equal(iso(wallClockToUtc('2026-01-15', '14:25', PARIS)), '2026-01-15T13:25:00.000Z');
  assert.equal(iso(wallClockToUtc('2026-07-15', '14:25', PARIS)), '2026-07-15T12:25:00.000Z');
  assert.equal(iso(wallClockToUtc('2026-07-15', '14:25:30', PARIS)), '2026-07-15T12:25:30.000Z');
  assert.equal(iso(wallClockToUtc('2026-07-15', '9:05', PARIS)), '2026-07-15T07:05:00.000Z');
});

test('changements d’heure : la bascule de mars et d’octobre est respectée', () => {
  // 29 mars 2026 : 01:30 est encore en heure d'hiver, 03:30 déjà en heure d'été.
  assert.equal(iso(wallClockToUtc('2026-03-29', '01:30', PARIS)), '2026-03-29T00:30:00.000Z');
  assert.equal(iso(wallClockToUtc('2026-03-29', '03:30', PARIS)), '2026-03-29T01:30:00.000Z');
  // 25 octobre 2026 : 01:30 est en heure d'été, 03:30 en heure d'hiver.
  assert.equal(iso(wallClockToUtc('2026-10-25', '01:30', PARIS)), '2026-10-24T23:30:00.000Z');
  assert.equal(iso(wallClockToUtc('2026-10-25', '03:30', PARIS)), '2026-10-25T02:30:00.000Z');
});

test('un autre fuseau décale autrement', () => {
  assert.equal(iso(wallClockToUtc('2026-01-15', '12:00', 'UTC')), '2026-01-15T12:00:00.000Z');
  assert.equal(iso(wallClockToUtc('2026-01-15', '12:00', 'America/New_York')), '2026-01-15T17:00:00.000Z');
});

test('formats ou dates impossibles : null', () => {
  for (const [d, t] of [['2026-02-31', '10:00'], ['2026-13-01', '10:00'], ['2026-00-10', '10:00'], ['2026-01-00', '10:00'],
    ['2026-01-15', '24:00'], ['2026-01-15', '10:60'], ['2026-01-15', '10:00:60'], ['15/01/2026', '10:00'], ['2026-01-15', '10h00'], ['', '']]) {
    assert.equal(wallClockToUtc(d, t, PARIS), null, `${d} ${t}`);
  }
});

test('localDate : le jour dans le fuseau, pas en UTC', () => {
  const at = new Date('2026-07-15T22:30:00Z'); // 00:30 le lendemain à Paris
  assert.equal(localDate(at, PARIS), '2026-07-16');
  assert.equal(localDate(at, 'UTC'), '2026-07-15');
});

const base = { checkInAt: new Date('2026-07-15T10:00:00Z'), deadlineAt: new Date('2026-07-15T11:30:00Z'), receivedAt: new Date('2026-07-15T11:00:00Z'), ticketAt: new Date('2026-07-15T10:30:00Z') };
const timing = (over) => checkTicketTiming({ ...base, ...over });

test('règle d’or : le ticket doit être strictement postérieur au check-in', () => {
  assert.equal(timing({}), null);
  assert.equal(timing({ ticketAt: base.checkInAt }), 'TICKET_BEFORE_CHECK_IN');
  assert.equal(timing({ ticketAt: new Date(base.checkInAt.getTime() - 1) }), 'TICKET_BEFORE_CHECK_IN');
  assert.equal(timing({ ticketAt: new Date(base.checkInAt.getTime() + 1) }), null);
});

test('échéance : reçu pile à l’échéance passe, une milliseconde après non', () => {
  assert.equal(timing({ receivedAt: base.deadlineAt, ticketAt: new Date(base.deadlineAt.getTime() - 60_000) }), null);
  assert.equal(timing({ receivedAt: new Date(base.deadlineAt.getTime() + 1) }), 'DEADLINE_PASSED');
});

test('ticket dans le futur : 10 minutes de tolérance sur l’horloge de l’imprimante', () => {
  const r = base.receivedAt.getTime();
  assert.equal(FUTURE_TOLERANCE_MS, 600_000);
  assert.equal(timing({ ticketAt: new Date(r + FUTURE_TOLERANCE_MS) }), null);
  assert.equal(timing({ ticketAt: new Date(r + FUTURE_TOLERANCE_MS + 1) }), 'TICKET_IN_FUTURE');
});

test('l’échéance est testée avant les autres règles', () => {
  assert.equal(timing({ receivedAt: new Date(base.deadlineAt.getTime() + 1), ticketAt: base.checkInAt }), 'DEADLINE_PASSED');
});

test('quota de lectures par session', () => { assert.equal(MAX_TICKET_ATTEMPTS, 10); });
