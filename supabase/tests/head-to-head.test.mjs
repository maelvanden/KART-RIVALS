import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`);
const h2h = async (viewer, other) => { await t.as(viewer); return one('select * from head_to_head($1)', [other]); };
/** Date de confirmation imposée : « le dernier duel » ne dépend pas de l'horloge. */
const confirmedAt = (matchId, iso) => t.db.query('update matches set confirmed_at = $2 where id = $1', [matchId, iso]);

test('jamais affrontés : bilan vide et aucun dernier duel', async () => {
  const a = await newPilot('h2_a');
  const b = await newPilot('h2_b');
  const r = await h2h(a, b);
  assert.deepEqual([r.my_wins, r.their_wins, r.draws, r.matches, r.elo_net], [0, 0, 0, 0, 0]);
  for (const f of ['last_played_at', 'last_outcome', 'last_track', 'last_track_id', 'last_format']) assert.equal(r[f], null, f);
});

test('bilan : victoires, défaites, ELO net, vu de chaque pilote', async () => {
  const a = await newPilot('h2_ba');
  const b = await newPilot('h2_bb');
  const track = await t.track();
  await t.playMatch(a, b, track, { aWins: true });
  await t.playMatch(a, b, track, { aWins: true });
  await t.playMatch(b, a, track, { aWins: true }); // b gagne
  const fromA = await h2h(a, b);
  assert.deepEqual([fromA.my_wins, fromA.their_wins, fromA.matches], [2, 1, 3]);
  assert.ok(fromA.elo_net > 0, 'a mène : ELO net positif');
  const fromB = await h2h(b, a);
  assert.deepEqual([fromB.my_wins, fromB.their_wins, fromB.matches], [1, 2, 3]);
  assert.equal(fromB.elo_net, -fromA.elo_net, 'les deux vues sont symétriques');
});

test('dernier duel : résultat, circuit et format du plus récent, pour la revanche', async () => {
  const a = await newPilot('h2_la');
  const b = await newPilot('h2_lb');
  const t1 = await t.track('Circuit Un');
  const t2 = await t.track('Circuit Deux');
  const first = await t.playMatch(a, b, t1, { aWins: true });
  const cid = await t.acceptedChallenge(a, b, t2, 'lap_time');
  await t.as(a);
  const m = await one('select * from submit_match_result($1, null, null, 35000, 34000)', [cid]); // b plus rapide
  await t.as(b);
  await t.db.query('select * from confirm_match($1)', [m.id]);
  await confirmedAt(first.id, '2026-01-01T10:00:00Z');
  await confirmedAt(m.id, '2026-02-01T10:00:00Z');
  const r = await h2h(a, b);
  assert.deepEqual([r.last_outcome, r.last_track, r.last_track_id, r.last_format], ['loss', 'Circuit Deux', t2, 'lap_time']);
  assert.equal(new Date(r.last_played_at).toISOString(), '2026-02-01T10:00:00.000Z');
  // Si l'ordre s'inverse, c'est l'autre duel qui compte.
  await confirmedAt(first.id, '2026-03-01T10:00:00Z');
  const r2 = await h2h(a, b);
  assert.deepEqual([r2.last_outcome, r2.last_track, r2.last_track_id, r2.last_format], ['win', 'Circuit Un', t1, 'position']);
});

test('seuls les duels confirmés comptent, et seulement ceux entre ces deux pilotes', async () => {
  const a = await newPilot('h2_ca');
  const b = await newPilot('h2_cb');
  const c = await newPilot('h2_cc');
  const track = await t.track();
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(a);
  await t.db.query('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]); // jamais confirmé
  await t.playMatch(a, c, track); // autre adversaire
  const r = await h2h(a, b);
  assert.equal(r.matches, 0);
  assert.equal(r.last_track_id, null);
});

test('face à soi-même : rien', async () => {
  const a = await newPilot('h2_self');
  const track = await t.track();
  const b = await newPilot('h2_self_b');
  await t.playMatch(a, b, track);
  const r = await h2h(a, a);
  assert.equal(r.matches, 0);
  assert.equal(r.last_track_id, null);
});
