import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix, elo = 1000) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`, elo);
const stats = async (viewer, pilot = viewer) => { await t.as(viewer); return one('select * from pilot_trophy_stats($1)', [pilot]); };
const zero = { race_wins: 0, race_podiums: 0, tracks_all: 0, time_attack_validated: 0, records_held: 0, tournaments_won: 0, season_podiums: 0, season_titles: 0 };

async function duel(a, b, track, lapA, lapB) {
  const cid = await t.acceptedChallenge(a, b, track, 'lap_time');
  await t.as(a);
  const m = (await one('select * from submit_match_result($1, null, null, $2, $3)', [cid, lapA, lapB]));
  await t.as(b);
  await t.db.query('select * from confirm_match($1)', [m.id]);
}

async function playedRace(pilots, track) {
  await t.as(pilots[0]);
  const { id } = await one('select create_race($1, $2::uuid[], null, $3) as id', [track, pilots.slice(1), 'position']);
  for (const p of pilots.slice(1)) { await t.as(p); await t.db.query('select respond_race($1, true)', [id]); }
  await t.as(pilots[0]);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [id, JSON.stringify(pilots.map((p, i) => ({ pilot_id: p, position: i + 1 })))]);
  // Confirmations jusqu'à la majorité des participants.
  for (const p of pilots.slice(1)) {
    if ((await one('select status::text as s from races where id = $1', [id])).s === 'confirmed') break;
    await t.as(p);
    await t.db.query('select confirm_race($1)', [id]);
  }
  assert.equal((await one('select status::text as s from races where id = $1', [id])).s, 'confirmed');
  return id;
}

async function validatedLap(pilot, track) {
  await t.as(pilot);
  const { id } = await one('select * from start_time_attack($1)', [track]);
  await t.db.query("update time_attack_sessions set check_in_at = now() - interval '60 minutes', deadline_at = now() + interval '30 minutes' where id = $1", [id]);
  const r = (await one("select record_time_attack_ticket($1, $2, now() - interval '10 minutes', 35000, 'p.jpg', now(), 'N', $3, $4, 'x') as r", [id, pilot, `n${id}`, `sha-${id}`])).r;
  assert.equal(r.ok, true);
}

test('un nouveau pilote n’a aucun trophée', async () => {
  assert.deepEqual({ ...(await stats(await newPilot('tr_new'))) }, zero);
});

test('les statistiques sont lisibles par tout pilote connecté pour n’importe quel pilote', async () => {
  const a = await newPilot('tr_pub_a');
  const b = await newPilot('tr_pub_b');
  assert.deepEqual({ ...(await stats(b, a)) }, zero);
});

test('course : victoires et podiums viennent des compteurs de la licence', async () => {
  const pilots = [];
  for (let i = 0; i < 4; i++) pilots.push(await newPilot(`tr_race${i}`));
  await playedRace(pilots, await t.track());
  assert.deepEqual([(await stats(pilots[0])).race_wins, (await stats(pilots[0])).race_podiums], [1, 1]);
  assert.deepEqual([(await stats(pilots[2])).race_wins, (await stats(pilots[2])).race_podiums], [0, 1]);
  assert.deepEqual([(await stats(pilots[3])).race_wins, (await stats(pilots[3])).race_podiums], [0, 0]);
});

test('circuits : duels, courses et Time Attack comptent, un même circuit une seule fois', async () => {
  const a = await newPilot('tr_trk_a');
  const b = await newPilot('tr_trk_b');
  const c = await newPilot('tr_trk_c');
  const t1 = await t.track();
  const t2 = await t.track();
  const t3 = await t.track();
  await t.playMatch(a, b, t1);
  await t.playMatch(b, a, t1); // même circuit
  assert.equal((await stats(a)).tracks_all, 1);
  await playedRace([a, b, c], t2);
  assert.equal((await stats(a)).tracks_all, 2);
  await validatedLap(a, t3);
  assert.equal((await stats(a)).tracks_all, 3);
  await validatedLap(a, t3); // même circuit en Time Attack
  assert.equal((await stats(a)).tracks_all, 3);
});

test('un duel contesté ou une session Time Attack non validée ne comptent pas', async () => {
  const a = await newPilot('tr_nv_a');
  const b = await newPilot('tr_nv_b');
  const track = await t.track();
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(a);
  await t.db.query('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]); // jamais confirmé
  await t.as(a);
  await t.db.query('select * from start_time_attack($1)', [await t.track()]); // en cours
  const s = await stats(a);
  assert.equal(s.tracks_all, 0);
  assert.equal(s.time_attack_validated, 0);
});

test('Time Attack : compte les sessions validées', async () => {
  const a = await newPilot('tr_ta');
  await validatedLap(a, await t.track());
  assert.equal((await stats(a)).time_attack_validated, 1);
  await validatedLap(a, await t.track());
  assert.equal((await stats(a)).time_attack_validated, 2);
});

test('record détenu : n°1 du classement des chronos, avec au moins un autre pilote classé', async () => {
  const a = await newPilot('tr_rec_a');
  const b = await newPilot('tr_rec_b');
  const track = await t.track();
  await duel(a, b, track, 33000, 34000); // a plus rapide
  assert.equal((await stats(a)).records_held, 1);
  assert.equal((await stats(b)).records_held, 0);
  await duel(b, a, track, 32000, 36000); // b bat le record
  assert.equal((await stats(a)).records_held, 0);
  assert.equal((await stats(b)).records_held, 1);
});

test('un chrono seul sur un circuit n’est pas un record ; un duel à la position non plus', async () => {
  const a = await newPilot('tr_solo_a');
  const track = await t.track();
  await validatedLap(a, track); // Time Attack : pas dans le classement des duels
  assert.equal((await stats(a)).records_held, 0);
  const b = await newPilot('tr_solo_b');
  await t.playMatch(a, b, await t.track()); // format position : aucun chrono
  assert.equal((await stats(a)).records_held, 0);
});

test('tournoi : victoires comptées pour le champion seulement', async () => {
  const pilots = [];
  for (let i = 0; i < 4; i++) pilots.push(await newPilot(`tr_tn${i}`, 1000 + i * 50));
  const track = await t.track();
  await t.as(pilots[0]);
  const { id } = await one("select create_tournament($1, 'Coupe trophées', 4) as id", [track]);
  for (const p of pilots.slice(1)) { await t.as(p); await t.db.query('select join_tournament($1)', [id]); }
  const winner = pilots[3];
  for (let guard = 0; guard < 6; guard++) {
    const open = (await t.db.query('select * from tournament_matches where tournament_id = $1 and decided_at is null and challenge_id is not null', [id])).rows;
    if (open.length === 0) break;
    for (const tm of open) {
      const c = await one('select * from challenges where id = $1', [tm.challenge_id]);
      const win = [c.challenger_id, c.opponent_id].includes(winner) ? winner : c.challenger_id;
      const challengerWins = c.challenger_id === win;
      await t.as(c.challenger_id);
      const m = await one('select * from submit_match_result($1, $2::smallint, $3::smallint)', [c.id, challengerWins ? 1 : 2, challengerWins ? 2 : 1]);
      await t.as(c.opponent_id);
      await t.db.query('select * from confirm_match($1)', [m.id]);
    }
  }
  assert.equal((await one('select champion_id from tournaments where id = $1', [id])).champion_id, winner);
  assert.equal((await stats(winner)).tournaments_won, 1);
  assert.equal((await stats(pilots[0])).tournaments_won, 0);
});

test('anonyme : la fonction n’est pas appelable', async () => {
  const a = await newPilot('tr_anon');
  await t.db.query('reset role');
  await t.db.query('set role anon');
  try {
    await assert.rejects(t.db.query('select * from pilot_trophy_stats($1)', [a]), /permission denied/);
  } finally {
    await t.db.query('reset role');
  }
});
