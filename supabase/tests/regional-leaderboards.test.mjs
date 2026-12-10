import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, lille, dunkerque, angers, nowhere;
before(async () => {
  t = await createDb();
  // Deux circuits dans le Nord (59, Hauts-de-France), un en Maine-et-Loire (49, Pays de la Loire).
  lille = await t.track('Lille Kart');
  dunkerque = await t.track('Dunkerque Kart');
  angers = await t.track('Angers Kart');
  await t.db.query("update tracks set postal_code = '59000' where id = $1", [lille]);
  await t.db.query("update tracks set postal_code = '62100' where id = $1", [dunkerque]); // Pas-de-Calais
  await t.db.query("update tracks set postal_code = '49000' where id = $1", [angers]);
});
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
let seq = 0;
/** Pilote avec circuit favori, ELO et nombre de matchs. */
const pilot = async (home, elo = 1000, matches = 1) => {
  const id = await t.pilot(`lb${++seq}_${Math.random().toString(36).slice(2, 6)}`, elo);
  if (home) await t.db.query('update profiles set home_track_id = $2 where id = $1', [id, home]);
  if (matches) await t.db.query('update profiles set wins = $2 where id = $1', [id, matches]);
  return id;
};
const board = async (viewer, scope, code = null) => {
  await t.as(viewer);
  return (await t.db.query('select id, elo, "position", area from leaderboard_area($1, $2)', [scope, code])).rows;
};
const standings = async (p) => (await one('select pilot_standings($1) as s', [p])).s;

test('départements : les 2 premiers chiffres du code postal, régions déduites', async () => {
  const a = await pilot(lille);
  const b = await pilot(dunkerque);
  const c = await pilot(angers);
  const areas = Object.fromEntries((await t.db.query('select profile_id, department, region from pilot_areas()')).rows.map((r) => [r.profile_id, r]));
  assert.deepEqual([areas[a].department, areas[a].region], ['59', 'Hauts-de-France']);
  assert.deepEqual([areas[b].department, areas[b].region], ['62', 'Hauts-de-France']);
  assert.deepEqual([areas[c].department, areas[c].region], ['49', 'Pays de la Loire']);
});

test('les pilotes bannis et sans circuit n’ont pas de zone', async () => {
  const banned = await pilot(lille);
  await t.db.query('update profiles set banned_at = now() where id = $1', [banned]);
  const homeless = await pilot(null);
  const areas = (await t.db.query('select profile_id, department, region from pilot_areas()')).rows;
  assert.equal(areas.find((r) => r.profile_id === banned), undefined);
  const row = areas.find((r) => r.profile_id === homeless);
  assert.deepEqual([row.department, row.region], [null, null]);
});

test('classement de région : trié par ELO, rangs avec égalités, seulement la région demandée', async () => {
  const low = await pilot(lille, 1100);
  const high = await pilot(dunkerque, 1500);
  const tieA = await pilot(lille, 1300);
  const tieB = await pilot(dunkerque, 1300);
  const west = await pilot(angers, 1900);
  const rows = await board(low, 'region', 'Hauts-de-France');
  const mine = rows.filter((r) => [low, high, tieA, tieB, west].includes(r.id));
  assert.deepEqual(mine.map((r) => r.id).slice(0, 1), [high]);
  assert.ok(!mine.some((r) => r.id === west));
  const byId = Object.fromEntries(mine.map((r) => [r.id, Number(r.position)]));
  assert.equal(byId[tieA], byId[tieB]); // égalité d'ELO : même rang
  assert.ok(byId[high] < byId[tieA] && byId[tieA] < byId[low]);
  assert.ok(rows.every((r) => r.area === 'Hauts-de-France'));
});

test('classement de département : seulement ce département', async () => {
  const north = await pilot(lille, 1400);
  const pas = await pilot(dunkerque, 1450);
  const rows = await board(north, 'department', '59');
  assert.ok(rows.some((r) => r.id === north));
  assert.ok(!rows.some((r) => r.id === pas));
  assert.ok(rows.every((r) => r.area === '59'));
});

test('sans code, le classement est celui de la zone du pilote connecté', async () => {
  const me = await pilot(angers, 1250);
  const mate = await pilot(angers, 1260);
  const northerner = await pilot(lille, 1700);
  const dep = await board(me, 'department');
  assert.ok(dep.every((r) => r.area === '49'));
  assert.ok(dep.some((r) => r.id === mate) && !dep.some((r) => r.id === northerner));
  const reg = await board(me, 'region');
  assert.ok(reg.every((r) => r.area === 'Pays de la Loire'));
});

test('un pilote sans zone et sans code obtient un classement vide', async () => {
  const homeless = await pilot(null);
  assert.deepEqual(await board(homeless, 'region'), []);
  assert.deepEqual(await board(homeless, 'department'), []);
});

test('seuls les pilotes avec au moins un match validé sont classés', async () => {
  const rookie = await pilot(lille, 2500, 0);
  const rows = await board(rookie, 'region', 'Hauts-de-France');
  assert.ok(!rows.some((r) => r.id === rookie));
});

test('périmètre inconnu refusé ; classement limité aux 100 premiers', async () => {
  const p = await pilot(lille);
  await t.as(p);
  await assert.rejects(t.db.query("select * from leaderboard_area('planet')"), /Unknown leaderboard scope/);
  const big = await t.track('Grand Circuit');
  await t.db.query("update tracks set postal_code = '75000' where id = $1", [big]);
  for (let i = 0; i < 105; i++) await pilot(big, 1000 + i);
  assert.equal((await board(p, 'department', '75')).length, 100);
});

test('positions d’un pilote : département, région et France', async () => {
  const top = await pilot(lille, 3000);
  const second = await pilot(dunkerque, 2999);
  const westTop = await pilot(angers, 2998);
  const s = await standings(second);
  assert.deepEqual([s.department, s.region], ['62', 'Hauts-de-France']);
  assert.equal(s.region_position, 2);
  assert.equal(s.department_position, 1);
  assert.equal(s.national, 2);
  assert.ok(s.national_total >= 3);
  const w = await standings(westTop);
  assert.equal(w.national, 3);
  assert.equal(w.region_position, 1);
  assert.equal(await standings(top).then((x) => x.national), 1);
});

test('positions : vides tant que le pilote n’a pas de match validé', async () => {
  const rookie = await pilot(lille, 1000, 0);
  const s = await standings(rookie);
  assert.equal(s.national, null);
  assert.equal(s.region_position, null);
  assert.equal(s.department, '59'); // la zone est connue même sans classement
});

test('un pilote banni sort des classements régionaux', async () => {
  const cheat = await pilot(lille, 3500);
  assert.equal((await board(cheat, 'region', 'Hauts-de-France'))[0].id, cheat);
  await t.db.query('update profiles set banned_at = now() where id = $1', [cheat]);
  const rows = await board(await pilot(lille), 'region', 'Hauts-de-France');
  assert.ok(!rows.some((r) => r.id === cheat));
});
