import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

/** Course ouverte avec `n` pilotes (organisateur inclus) qui ont tous accepté. Renvoie { race, pilots }. */
async function openRace(n, { format = 'position', elos = [] } = {}) {
  const track = await t.track();
  const pilots = [];
  for (let i = 0; i < n; i++) pilots.push(await t.pilot(`race_${pilots.length}_${Math.random().toString(36).slice(2, 7)}`, elos[i] ?? 1000));
  await t.as(pilots[0]);
  const { rows } = await t.db.query('select create_race($1, $2::uuid[], null, $3) as id', [track, pilots.slice(1), format]);
  const race = rows[0].id;
  for (const p of pilots.slice(1)) {
    await t.as(p);
    await t.db.query('select respond_race($1, true)', [race]);
  }
  return { race, pilots, track };
}

const results = (pilots) => JSON.stringify(pilots.map((p, i) => ({ pilot_id: p, position: i + 1 })));
const status = async (race) => (await t.db.query('select status::text from races where id = $1', [race])).rows[0].status;

test('création : il faut inviter 2 à 7 autres pilotes ; l’organisateur est inscrit d’office', async () => {
  const track = await t.track();
  const org = await t.pilot('race_org');
  const a = await t.pilot('race_inv_a');
  await t.as(org);
  await assert.rejects(t.db.query('select create_race($1, $2::uuid[])', [track, [a]]), /between 2 and 7/);
  const b = await t.pilot('race_inv_b');
  const { rows } = await t.db.query('select create_race($1, $2::uuid[]) as id', [track, [a, b, a, org]]); // doublons et soi-même ignorés
  const entries = await t.db.query('select pilot_id, status::text from race_entries where race_id = $1', [rows[0].id]);
  assert.equal(entries.rows.length, 3);
  assert.equal(entries.rows.find((e) => e.pilot_id === org).status, 'accepted');
});

test('seul l’organisateur saisit le résultat, avec au moins 3 participants', async () => {
  const { race, pilots } = await openRace(3);
  await t.as(pilots[1]);
  await assert.rejects(t.db.query('select submit_race_result($1, $2::jsonb)', [race, results(pilots)]), /Only the organizer/);

  const track = await t.track();
  const [org, a, b] = [await t.pilot('race_few_o'), await t.pilot('race_few_a'), await t.pilot('race_few_b')];
  await t.as(org);
  const { rows } = await t.db.query('select create_race($1, $2::uuid[]) as id', [track, [a, b]]);
  await t.as(a);
  await t.db.query('select respond_race($1, true)', [rows[0].id]); // b ne répond pas : 2 participants seulement
  await t.as(org);
  await assert.rejects(t.db.query('select submit_race_result($1, $2::jsonb)', [rows[0].id, results([org, a])]), /At least 3 pilots/);
});

test('les positions doivent être 1..N sans doublon, un résultat par participant', async () => {
  const { race, pilots } = await openRace(3);
  await t.as(pilots[0]);
  const dup = JSON.stringify(pilots.map((p) => ({ pilot_id: p, position: 1 })));
  await assert.rejects(t.db.query('select submit_race_result($1, $2::jsonb)', [race, dup]), /Positions must be/);
  await assert.rejects(t.db.query('select submit_race_result($1, $2::jsonb)', [race, results(pilots.slice(0, 2))]), /exactly one result/);
});

test('format chrono : le classement découle des temps, égalité possible', async () => {
  const { race, pilots } = await openRace(3, { format: 'lap_time' });
  await t.as(pilots[0]);
  const laps = [35000, 34000, 34000];
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, JSON.stringify(pilots.map((p, i) => ({ pilot_id: p, best_lap_ms: laps[i] })))]);
  const { rows } = await t.db.query('select pilot_id, position from race_entries where race_id = $1', [race]);
  const pos = Object.fromEntries(rows.map((r) => [r.pilot_id, Number(r.position)]));
  assert.deepEqual([pos[pilots[0]], pos[pilots[1]], pos[pilots[2]]], [3, 1, 1]);
});

test('la course est validée à la majorité des participants, pas avant', async () => {
  const { race, pilots } = await openRace(4);
  await t.as(pilots[0]);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, results(pilots)]); // 1 confirmation (l’organisateur) sur 4
  await t.as(pilots[1]);
  await t.db.query('select confirm_race($1)', [race]); // 2 sur 4 : pas encore la majorité
  assert.equal(await status(race), 'awaiting_confirmation');
  assert.equal((await t.profile(pilots[0])).elo, 1000);
  await t.as(pilots[2]);
  await t.db.query('select confirm_race($1)', [race]); // 3 sur 4
  assert.equal(await status(race), 'confirmed');
});

test('ELO multijoueur : le classement est respecté et l’ELO reste à peu près conservé', async () => {
  const { race, pilots } = await openRace(4);
  await t.as(pilots[0]);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, results(pilots)]);
  for (const p of pilots.slice(1, 3)) { await t.as(p); await t.db.query('select confirm_race($1)', [race]); }
  const elos = [];
  for (const p of pilots) elos.push((await t.profile(p)).elo);
  assert.deepEqual([...elos].sort((a, b) => b - a), elos); // 1er > 2e > 3e > 4e
  assert.ok(elos[0] > 1000 && elos[3] < 1000);
  assert.ok(Math.abs(elos.reduce((s, e) => s + e, 0) - 4000) <= 2);
  const first = await t.profile(pilots[0]);
  assert.deepEqual([first.race_count, first.race_wins, first.race_podiums], [1, 1, 1]);
  const last = await t.profile(pilots[3]);
  assert.deepEqual([last.race_count, last.race_wins, last.race_podiums], [1, 0, 0]);
});

test('une course validée rapporte 20 points (+30 en cas de gain d’ELO)', async () => {
  const { race, pilots } = await openRace(3);
  await t.as(pilots[0]);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, results(pilots)]);
  await t.as(pilots[1]);
  await t.db.query('select confirm_race($1)', [race]);
  assert.equal(await status(race), 'confirmed');
  assert.equal((await t.profile(pilots[0])).points, 250); // 1er : ELO en hausse
  assert.equal((await t.profile(pilots[2])).points, 220); // dernier : ELO en baisse
});

test('contestation : plus de confirmations, l’organisateur peut ressaisir', async () => {
  const { race, pilots } = await openRace(3);
  await t.as(pilots[0]);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, results(pilots)]);
  await t.as(pilots[2]);
  await t.db.query('select dispute_race($1, $2)', [race, 'erreur']);
  assert.equal(await status(race), 'disputed');
  await t.as(pilots[0]);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, results([...pilots].reverse())]);
  assert.equal(await status(race), 'awaiting_confirmation');
});

test('un non-participant ne peut ni confirmer ni contester', async () => {
  const { race, pilots } = await openRace(3);
  await t.as(pilots[0]);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, results(pilots)]);
  const stranger = await t.pilot('race_stranger');
  await t.as(stranger);
  await assert.rejects(t.db.query('select confirm_race($1)', [race]), /Not a participant/);
  await assert.rejects(t.db.query('select dispute_race($1)', [race]), /Not a participant/);
});
