import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin;
before(async () => {
  t = await createDb();
  admin = await t.pilot('arbitre');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
});
after(async () => { await t.db.close(); });

async function disputedMatch(a, b, track) {
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(a);
  const { rows } = await t.db.query('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]);
  await t.as(b);
  await t.db.query('select * from dispute_match($1, $2)', [rows[0].id, 'faux']);
  return { cid, mid: rows[0].id };
}

test('seuls les admins appli peuvent arbitrer', async () => {
  const track = await t.track();
  const a = await t.pilot('adm_a');
  const b = await t.pilot('adm_b');
  const { mid } = await disputedMatch(a, b, track);
  await t.as(a);
  await assert.rejects(t.db.query("select admin_resolve_match($1, 'validate')", [mid]), /Only app admins/);
  await assert.rejects(t.db.query("select admin_cancel_result('match', $1)", [mid]), /Only app admins/);
});

test('arbitrage « valider » : l’ELO est appliqué comme une confirmation des deux pilotes', async () => {
  const track = await t.track();
  const a = await t.pilot('adm_val_a');
  const b = await t.pilot('adm_val_b');
  const { mid } = await disputedMatch(a, b, track);
  await t.as(admin);
  await t.db.query("select admin_resolve_match($1, 'validate')", [mid]);
  assert.equal((await t.profile(a)).elo, 1020);
  assert.equal((await t.profile(b)).elo, 980);
  const m = (await t.db.query('select status::text from matches where id = $1', [mid])).rows[0];
  assert.equal(m.status, 'confirmed');
  assert.equal((await t.db.query("select count(*)::int as n from admin_actions where action = 'resolve_match'")).rows[0].n >= 2, true);
});

test('arbitrage « corriger » : le gagnant change, l’ELO suit le résultat corrigé', async () => {
  const track = await t.track();
  const a = await t.pilot('adm_cor_a');
  const b = await t.pilot('adm_cor_b');
  const { mid } = await disputedMatch(a, b, track); // déclaré : a gagne
  await t.as(admin);
  await t.db.query("select admin_resolve_match($1, 'correct', 2::smallint, 1::smallint)", [mid]);
  assert.equal((await t.profile(a)).elo, 980);
  assert.equal((await t.profile(b)).elo, 1020);
});

test('arbitrage « annuler » : le défi est annulé, aucun ELO ne bouge ; un résultat confirmé ne se re-tranche pas', async () => {
  const track = await t.track();
  const a = await t.pilot('adm_can_a');
  const b = await t.pilot('adm_can_b');
  const { cid, mid } = await disputedMatch(a, b, track);
  await t.as(admin);
  await t.db.query("select admin_resolve_match($1, 'cancel')", [mid]);
  assert.equal((await t.db.query('select status::text from challenges where id = $1', [cid])).rows[0].status, 'cancelled');
  assert.equal((await t.profile(a)).elo, 1000);

  const done = await t.playMatch(a, b, track);
  await t.as(admin);
  await assert.rejects(t.db.query("select admin_resolve_match($1, 'validate')", [done.id]), /already confirmed/);
  await assert.rejects(t.db.query("select admin_resolve_match($1, 'nimporte')", [mid]), /Result not found|Unknown decision/);
});

test('annuler un résultat validé rend l’ELO, les victoires/défaites et reprend les points', async () => {
  const track = await t.track();
  const a = await t.pilot('adm_undo_a');
  const b = await t.pilot('adm_undo_b');
  const m = await t.playMatch(a, b, track, { aWins: true });
  assert.equal((await t.profile(a)).points, 250);
  await t.as(admin);
  await t.db.query("select admin_cancel_result('match', $1, 'triche')", [m.id]);
  const pa = await t.profile(a);
  const pb = await t.profile(b);
  assert.deepEqual([pa.elo, pa.wins, pa.points], [1000, 0, 200]);
  assert.deepEqual([pb.elo, pb.losses, pb.points], [1000, 0, 200]);
  assert.equal((await t.db.query('select count(*)::int as n from matches where id = $1', [m.id])).rows[0].n, 0);
  await assert.rejects(t.db.query("select admin_cancel_result('match', $1)", [m.id]), /Only a confirmed result/);
});

test('annuler un résultat ne reprend jamais plus de points que le solde', async () => {
  const track = await t.track();
  const a = await t.pilot('adm_floor_a');
  const b = await t.pilot('adm_floor_b');
  const m = await t.playMatch(a, b, track);
  await t.db.query("insert into point_transactions (profile_id, amount, reason) values ($1, -240, 'purchase')", [a]); // dépense
  await t.as(admin);
  await t.db.query("select admin_cancel_result('match', $1)", [m.id]);
  assert.equal((await t.profile(a)).points, 0);
});

test('arbitrer une course : valider applique l’ELO, annuler la clôture ; annuler après validation rend l’ELO', async () => {
  const track = await t.track();
  const pilots = [];
  for (let i = 0; i < 3; i++) pilots.push(await t.pilot(`adm_race_${i}`));
  await t.as(pilots[0]);
  const { rows } = await t.db.query('select create_race($1, $2::uuid[]) as id', [track, pilots.slice(1)]);
  const race = rows[0].id;
  for (const p of pilots.slice(1)) { await t.as(p); await t.db.query('select respond_race($1, true)', [race]); }
  await t.as(pilots[0]);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, JSON.stringify(pilots.map((p, i) => ({ pilot_id: p, position: i + 1 })))]);
  await t.as(pilots[2]);
  await t.db.query('select dispute_race($1)', [race]);

  await t.as(admin);
  await t.db.query("select admin_resolve_race($1, 'validate')", [race]);
  assert.ok((await t.profile(pilots[0])).elo > 1000);
  assert.ok((await t.profile(pilots[2])).elo < 1000);

  await t.db.query("select admin_cancel_result('race', $1)", [race]);
  for (const p of pilots) {
    const pr = await t.profile(p);
    assert.deepEqual([pr.elo, pr.race_count, pr.race_wins, pr.points], [1000, 0, 0, 200]);
  }
});
