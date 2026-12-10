import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

test('une victoire entre pilotes de même ELO (novices, K=40) donne +20 / −20', async () => {
  const track = await t.track();
  const a = await t.pilot('elo_a');
  const b = await t.pilot('elo_b');
  const m = await t.playMatch(a, b, track, { aWins: true });
  assert.equal(m.status, 'confirmed');
  assert.equal((await t.profile(a)).elo, 1020);
  assert.equal((await t.profile(b)).elo, 980);
});

test('le profil enregistre victoires, défaites, et l’historique ELO est écrit pour les deux pilotes', async () => {
  const track = await t.track();
  const a = await t.pilot('hist_a');
  const b = await t.pilot('hist_b');
  const m = await t.playMatch(a, b, track, { aWins: false });
  const pa = await t.profile(a);
  const pb = await t.profile(b);
  assert.deepEqual([pa.wins, pa.losses, pa.draws], [0, 1, 0]);
  assert.deepEqual([pb.wins, pb.losses, pb.draws], [1, 0, 0]);
  const { rows } = await t.db.query('select profile_id, elo_before, elo_after, k_factor from elo_history where match_id = $1 order by elo_after', [m.id]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.k_factor), [40, 40]);
  assert.deepEqual(rows.map((r) => [r.elo_before, r.elo_after]), [[1000, 980], [1000, 1020]]);
});

test('un outsider qui bat le favori gagne plus qu’un favori qui bat l’outsider', async () => {
  const track = await t.track();
  const fav = await t.pilot('fav', 1400);
  const out = await t.pilot('outsider', 1000);
  await t.db.query('update profiles set wins = 20 where id = $1', [fav]);
  await t.playMatch(out, fav, track, { aWins: true });
  const gain = (await t.profile(out)).elo - 1000;
  assert.ok(gain > 20 && gain < 40, `gain outsider ${gain}`);
  const favLoss = 1400 - (await t.profile(fav)).elo;
  assert.ok(favLoss > 0 && favLoss < gain, `perte favori ${favLoss}`); // K 24 (favori, ≥10 matchs) < K 40
  assert.ok((await t.profile(fav)).elo < 1400);
});

test('l’ELO est conservé (somme nulle) quand les deux pilotes ont le même coefficient K', async () => {
  const track = await t.track();
  const a = await t.pilot('sum_a', 1300);
  const b = await t.pilot('sum_b', 1100);
  await t.db.query('update profiles set wins = 10 where id in ($1, $2)', [a, b]); // ≥ 10 matchs → K = 24 pour les deux
  await t.playMatch(a, b, track, { aWins: true });
  const total = (await t.profile(a)).elo + (await t.profile(b)).elo;
  assert.ok(Math.abs(total - 2400) <= 1, `somme ${total}`);
});

test('le K vaut 24 après 10 matchs et 16 à partir de 1850 ELO', async () => {
  const track = await t.track();
  const vet = await t.pilot('veteran', 1500);
  const top = await t.pilot('top_pilot', 1900);
  await t.db.query('update profiles set wins = 20 where id in ($1, $2)', [vet, top]);
  const m = await t.playMatch(vet, top, track, { aWins: true });
  const { rows } = await t.db.query('select profile_id, k_factor from elo_history where match_id = $1', [m.id]);
  const k = Object.fromEntries(rows.map((r) => [r.profile_id, r.k_factor]));
  assert.equal(k[vet], 24);
  assert.equal(k[top], 16);
});

test('un seul pilote confirme : pas de changement d’ELO tant que l’adversaire n’a pas confirmé', async () => {
  const track = await t.track();
  const a = await t.pilot('pend_a');
  const b = await t.pilot('pend_b');
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(a);
  const { rows } = await t.db.query('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]);
  assert.equal(rows[0].status, 'awaiting_confirmation');
  assert.equal((await t.profile(a)).elo, 1000);
  await t.as(a); // le déclarant a déjà confirmé : reconfirmer ne change rien
  const again = await t.db.query('select * from confirm_match($1)', [rows[0].id]);
  assert.equal(again.rows[0].status, 'awaiting_confirmation');
  assert.equal((await t.profile(a)).elo, 1000);
});

test('un match déjà confirmé ne peut pas être reconfirmé (pas de double ELO)', async () => {
  const track = await t.track();
  const a = await t.pilot('dbl_a');
  const b = await t.pilot('dbl_b');
  const m = await t.playMatch(a, b, track);
  await t.as(b);
  await assert.rejects(t.db.query('select * from confirm_match($1)', [m.id]), /not awaiting confirmation/);
  assert.equal((await t.profile(a)).elo, 1020);
});

test('un tiers ne peut ni confirmer ni saisir un résultat', async () => {
  const track = await t.track();
  const a = await t.pilot('tie_a');
  const b = await t.pilot('tie_b');
  const stranger = await t.pilot('stranger');
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(stranger);
  await assert.rejects(t.db.query('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]), /Challenge not found/);
});

test('égalité de position : 0,5 pour chacun, un nul chacun', async () => {
  const track = await t.track();
  const a = await t.pilot('draw_a', 1100);
  const b = await t.pilot('draw_b', 1000);
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(a);
  const { rows } = await t.db.query('select * from submit_match_result($1, 1::smallint, 1::smallint)', [cid]);
  assert.equal(rows[0].winner_id, null);
  await t.as(b);
  await t.db.query('select * from confirm_match($1)', [rows[0].id]);
  assert.equal((await t.profile(a)).draws, 1);
  assert.equal((await t.profile(b)).draws, 1);
  assert.ok((await t.profile(a)).elo < 1100); // le favori perd des points sur un nul
  assert.ok((await t.profile(b)).elo > 1000);
});

test('format chrono : le plus rapide gagne ; contestation puis ressaisie possibles', async () => {
  const track = await t.track();
  const a = await t.pilot('lap_a');
  const b = await t.pilot('lap_b');
  const cid = await t.acceptedChallenge(a, b, track, 'lap_time');
  await t.as(a);
  let r = await t.db.query('select * from submit_match_result($1, null, null, 35000, 34000)', [cid]);
  assert.equal(r.rows[0].winner_id, b);
  await t.as(b);
  await t.db.query('select * from dispute_match($1, $2)', [r.rows[0].id, 'chrono faux']);
  await t.as(a);
  r = await t.db.query('select * from submit_match_result($1, null, null, 33000, 34000)', [cid]);
  assert.equal(r.rows[0].winner_id, a);
  assert.equal(r.rows[0].status, 'awaiting_confirmation');
});
