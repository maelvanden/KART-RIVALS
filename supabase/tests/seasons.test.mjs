import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, track;
before(async () => {
  t = await createDb();
  track = await t.track('Circuit Saison');
});
after(async () => { await t.db.close(); });

const q = async (sql, params) => (await t.db.query(sql, params)).rows;
const newPilot = async (prefix, elo = 1000) => {
  const id = await t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`, elo);
  await t.device(id);
  return id;
};
/** Ligne d'historique ELO à une date donnée (match factice : la table exige un match). */
async function eloLine(pilot, delta, at) {
  const a = await newPilot('se_dummy');
  const cid = await t.acceptedChallenge(pilot, a, track);
  const { rows } = await t.db.query(
    "insert into matches (challenge_id, submitted_by, status, confirmed_at) values ($1, $2, 'confirmed', $3) returning id",
    [cid, pilot, at],
  );
  await t.db.query('insert into elo_history (match_id, profile_id, elo_before, elo_after, k_factor, created_at) values ($1, $2, 1000, $3, 24, $4)',
    [rows[0].id, pilot, 1000 + delta, at]);
}
const board = async (season = null) => (await t.db.query('select * from season_leaderboard($1)', [season])).rows;

test('dates des saisons : trimestres civils à l’heure de Paris', async () => {
  const [q1] = await q("select * from season_bounds('2026-Q1')");
  assert.equal(new Date(q1.starts_at).toISOString(), '2025-12-31T23:00:00.000Z');
  assert.equal(new Date(q1.ends_at).toISOString(), '2026-03-31T22:00:00.000Z'); // passage à l'heure d'été
  const [q4] = await q("select * from season_bounds('2026-Q4')");
  assert.equal(new Date(q4.starts_at).toISOString(), '2026-09-30T22:00:00.000Z');
  assert.equal(new Date(q4.ends_at).toISOString(), '2026-12-31T23:00:00.000Z');
  await assert.rejects(q("select * from season_bounds('2026-Q5')"), /Invalid season/);
});

test('code de saison : bascule à minuit heure de Paris', async () => {
  const [a] = await q("select season_code('2026-12-31T22:59:00Z') as c");
  const [b] = await q("select season_code('2026-12-31T23:00:00Z') as c");
  const [c] = await q("select season_code('2026-07-01T00:00:00+02:00') as c");
  assert.deepEqual([a.c, b.c, c.c], ['2026-Q4', '2027-Q1', '2026-Q3']);
});

test('classement : ELO gagné dans la saison, 3 matchs minimum, hors saison ignoré', async () => {
  const a = await newPilot('se_a');
  const b = await newPilot('se_b');
  const few = await newPilot('se_few');
  const old = await newPilot('se_old');
  for (const d of [20, 10, 15]) await eloLine(a, d, '2026-05-10T10:00:00Z');   // +45
  for (const d of [30, -10, 5]) await eloLine(b, d, '2026-05-11T10:00:00Z');   // +25
  for (const d of [50, 50]) await eloLine(few, d, '2026-05-12T10:00:00Z');     // 2 matchs
  for (const d of [90, 90, 90]) await eloLine(old, d, '2026-02-01T10:00:00Z'); // autre saison
  await eloLine(b, 100, '2026-02-01T10:00:00Z');
  const rows = await board('2026-Q2');
  const mine = rows.filter((r) => [a, b, few, old].includes(r.id));
  assert.deepEqual(mine.map((r) => [r.id, Number(r.position), r.season_elo, r.season_matches]), [[a, 1, 45, 3], [b, 2, 25, 3]]);
});

test('saison en cours par défaut ; pilote banni exclu', async () => {
  const a = await newPilot('se_cur');
  const banned = await newPilot('se_ban');
  for (const p of [a, banned]) for (const d of [10, 10, 10]) await eloLine(p, d, new Date().toISOString());
  await t.db.query('update profiles set banned_at = now() where id = $1', [banned]);
  const ids = (await board()).map((r) => r.id);
  assert.ok(ids.includes(a));
  assert.ok(!ids.includes(banned));
});

test('égalité d’ELO gagné : même position', async () => {
  const a = await newPilot('se_t1');
  const b = await newPilot('se_t2');
  for (const p of [a, b]) for (const d of [10, 10, 10]) await eloLine(p, d, '2026-08-05T10:00:00Z');
  const rows = (await board('2026-Q3')).filter((r) => [a, b].includes(r.id));
  assert.equal(rows.length, 2);
  assert.equal(Number(rows[0].position), Number(rows[1].position));
});

test('fermeture : top 10 archivé, pilotes prévenus, une seule fois', async () => {
  const pilots = [];
  for (let i = 0; i < 12; i++) {
    const p = await newPilot(`se_c${i}`);
    pilots.push(p);
    for (const d of [10 + (12 - i), 5, 5]) await eloLine(p, d, '2025-02-10T10:00:00Z');
  }
  await t.clearPushes();
  const [{ close_season: n }] = await q("select close_season('2025-Q1')");
  assert.equal(n, 10);
  const results = await q("select * from season_results where season = '2025-Q1' order by position");
  assert.deepEqual(results.map((r) => r.profile_id), pilots.slice(0, 10));
  assert.equal(results[0].season_elo, 32);
  const pushes = await t.pushes();
  assert.equal(pushes.length, 10);
  const champion = pushes.find((p) => p.to === `ExponentPushToken[${pilots[0]}]`);
  assert.match(champion.title, /Champion de la saison T1 2025/);
  assert.match(champion.body, /Tu finis 1er avec \+32 ELO/);
  assert.match(pushes.find((p) => p.to === `ExponentPushToken[${pilots[1]}]`).title, /Podium/);
  assert.match(pushes.find((p) => p.to === `ExponentPushToken[${pilots[5]}]`).title, /Saison T1 2025 terminée/);
  await t.clearPushes();
  const [{ close_season: again }] = await q("select close_season('2025-Q1')");
  assert.equal(again, 0);
  assert.equal((await t.pushes()).length, 0);
  assert.equal((await q("select count(*)::int as c from season_results where season = '2025-Q1'"))[0].c, 10);
});

test('on ne ferme pas une saison en cours', async () => {
  await assert.rejects(q('select close_season(season_code())'), /Season not finished/);
});

test('trophées : podiums et titres de saison comptés depuis l’archive', async () => {
  const champ = await newPilot('se_champ');
  const third = await newPilot('se_third');
  const fourth = await newPilot('se_fourth');
  for (const [p, pos] of [[champ, 1], [third, 3], [fourth, 4]]) {
    await t.db.query("insert into season_results (season, profile_id, position, season_elo, matches) values ('2024-Q2', $1, $2, 10, 3)", [p, pos]);
  }
  await t.db.query("insert into season_results (season, profile_id, position, season_elo, matches) values ('2024-Q3', $1, 1, 10, 3)", [champ]);
  const stats = async (p) => (await q('select * from pilot_trophy_stats($1)', [p]))[0];
  const c = await stats(champ);
  assert.deepEqual([c.season_podiums, c.season_titles], [2, 2]);
  const th = await stats(third);
  assert.deepEqual([th.season_podiums, th.season_titles], [1, 0]);
  const f = await stats(fourth);
  assert.deepEqual([f.season_podiums, f.season_titles], [0, 0]);
});

test('droits : la fermeture est réservée au serveur', async () => {
  for (const role of ['anon', 'authenticated']) {
    await t.db.query('reset role');
    await t.db.query(`set role ${role}`);
    try {
      await assert.rejects(t.db.query("select close_season('2025-Q1')"), /permission denied/);
    } finally {
      await t.db.query('reset role');
    }
  }
  await t.db.query('reset role');
  await t.db.query('set role anon');
  try {
    await assert.rejects(t.db.query('select * from season_leaderboard()'), /permission denied/);
  } finally {
    await t.db.query('reset role');
  }
});
