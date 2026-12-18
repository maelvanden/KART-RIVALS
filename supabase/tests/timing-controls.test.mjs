import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin;
before(async () => {
  t = await createDb();
  admin = await t.pilot('tc_arbitre');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
});
after(async () => { await t.db.close(); });

let n = 0;
/** Circuit enregistré chez le fournisseur (identifiant de centre unique). */
async function mappedTrack() {
  const track = await t.track();
  const center = `c${++n}-${track.slice(-6)}`;
  await t.db.query("update tracks set timing_provider = 'apex', timing_external_id = $2 where id = $1", [track, center]);
  return { track, center };
}
const link = async (pilot, { track, center }, member = '1') => {
  await t.as(pilot);
  return (await t.db.query(`select * from link_timing_provider('apex', $1, $2, $3)`, [track, center, member])).rows[0];
};
const row = (key, date, best) => ({ key, label: key, date, position: 1, best_lap_ms: best });
const imp = async (conn, list) => (await t.db.query('select import_timing_sessions($1, $2::jsonb)', [conn, JSON.stringify(list)])).rows[0];

test('on ne relie qu’un circuit enregistré par l’équipe, avec son identifiant de centre', async () => {
  const pilot = await t.pilot('tc_wrong');
  const { track, center } = await mappedTrack();
  const plain = await t.track();
  await t.as(pilot);
  await assert.rejects(t.db.query(`select link_timing_provider('apex', $1, $2, '1')`, [track, 'autre-centre']), /Track not compatible/);
  await assert.rejects(t.db.query(`select link_timing_provider('apex', $1, '254', '1')`, [plain]), /Track not compatible/);
  await assert.rejects(t.db.query(`select link_timing_provider('smstiming', $1, $2, '1')`, [track, center]), /Track not compatible/);
  assert.ok((await link(pilot, { track, center })).id);
});

test('un compte chronométrage ne se relie qu’à un seul compte Kart Rivals par circuit', async () => {
  const a = await t.pilot('tc_one_a');
  const b = await t.pilot('tc_one_b');
  const circuit = await mappedTrack();
  await link(a, circuit, '777');
  await assert.rejects(link(b, circuit, '777'), /Member already linked/);
  // Un autre numéro de membre reste libre ; un même pilote peut relier plusieurs circuits.
  assert.ok((await link(b, circuit, '778')).id);
  const other = await mappedTrack();
  assert.ok((await link(a, other, '777')).id, 'même numéro, autre circuit : sans rapport');
});

test('déconnecter libère le numéro de membre', async () => {
  const a = await t.pilot('tc_free_a');
  const b = await t.pilot('tc_free_b');
  const circuit = await mappedTrack();
  const c = await link(a, circuit, '900');
  await t.db.query('select disconnect_timing($1, false)', [c.id]);
  assert.ok((await link(b, circuit, '900')).id);
});

test('interrupteurs : fournisseur coupé, circuit coupé → ni liaison ni import', async () => {
  const pilot = await t.pilot('tc_switch');
  const circuit = await mappedTrack();
  const c = await link(pilot, circuit, '55');

  await t.as(admin);
  await t.db.query("select admin_set_timing_provider('apex', false, 'en attente d''accord')");
  await t.as(pilot);
  await assert.rejects(imp(c.id, [row('a', '2026-10-01', 50000)]), /Provider disabled/);
  await assert.rejects(link(pilot, circuit, '55'), /Provider disabled/);
  await t.as(admin);
  await t.db.query("select admin_set_timing_provider('apex', true)");

  await t.db.query('select admin_set_track_timing($1, $2, $3, false)', [circuit.track, 'apex', circuit.center]);
  await t.as(pilot);
  await assert.rejects(imp(c.id, [row('a', '2026-10-01', 50000)]), /Track sync disabled/);
  await t.as(admin);
  await t.db.query('select admin_set_track_timing($1, $2, $3, true)', [circuit.track, 'apex', circuit.center]);
  await t.as(pilot);
  assert.equal((await imp(c.id, [row('a', '2026-10-01', 50000)])).import_timing_sessions.inserted, 1);
});

test('suspendre une liaison : import refusé, temps retirés des records, rétablissement possible', async () => {
  const pilot = await t.pilot('tc_suspend');
  const circuit = await mappedTrack();
  // Un autre pilote donne une référence pour que le temps soit accepté d'office (hors top 5 : 5 autres pilotes).
  for (let i = 0; i < 6; i++) {
    const p = await t.pilot(`tc_ref_${circuit.center.slice(-6)}_${i}`);
    await t.db.query(
      `insert into time_attack_sessions (pilot_id, track_id, status, check_in_at, deadline_at, ticket_at, best_lap_ms, validated_at)
       values ($1, $2, 'validated', now() - interval '3 hours', now() - interval '3 hours' + interval '90 minutes', now() - interval '2 hours', $3, now())`,
      [p, circuit.track, 40000 + i * 1000]);
  }
  const c = await link(pilot, circuit, '66');
  await imp(c.id, [row('a', '2026-10-01', 52000)]);
  const onBoard = async () => (await t.db.query('select pilot_id from track_lap_records($1, 50)', [circuit.track])).rows.some((r) => r.pilot_id === pilot);
  assert.equal(await onBoard(), true);

  await t.as(admin);
  await t.db.query('select admin_set_timing_connection_suspended($1, true, $2)', [c.id, 'doute']);
  assert.equal(await onBoard(), false);
  await t.as(pilot);
  await assert.rejects(imp(c.id, [row('b', '2026-10-02', 52500)]), /Connection suspended/);
  await assert.rejects(link(pilot, circuit, '66'), /Connection suspended/, 'le pilote ne peut pas réactiver seul');
  await t.db.query('select report_timing_error($1, $2)', [c.id, 'x']);
  assert.equal((await t.db.query('select status from timing_connections where id = $1', [c.id])).rows[0].status, 'suspended');

  await t.as(admin);
  await t.db.query('select admin_set_timing_connection_suspended($1, false)', [c.id]);
  assert.equal(await onBoard(), true);
  const log = (await t.db.query("select action from admin_actions where profile_id = $1 order by id", [pilot])).rows.map((r) => r.action);
  assert.deepEqual(log, ['suspend_timing_connection', 'restore_timing_connection']);
});

test('transfert : le compte chronométrage et ses sessions passent à un autre compte, tracé au journal', async () => {
  const from = await t.pilot('tc_from');
  const to = await t.pilot('tc_to');
  const circuit = await mappedTrack();
  const c = await link(from, circuit, '321');
  await imp(c.id, [row('a', '2026-10-01', 50000)]);
  await t.as(admin);
  await t.db.query('select admin_transfer_timing_connection($1, $2, $3)', [c.id, to, 'ancien compte perdu']);
  assert.equal((await t.db.query('select pilot_id from timing_connections where id = $1', [c.id])).rows[0].pilot_id, to);
  assert.equal((await t.db.query('select pilot_id from timing_sessions where connection_id = $1', [c.id])).rows[0].pilot_id, to);
  const [entry] = (await t.db.query("select * from admin_actions where action = 'transfer_timing_connection' and profile_id = $1", [to])).rows;
  assert.equal(entry.details.from, from);
  await assert.rejects(t.db.query('select admin_transfer_timing_connection($1, $2)', [c.id, to]), /Invalid target pilot/);
});

test('seuls les admins appli utilisent ces outils', async () => {
  const pilot = await t.pilot('tc_noadmin');
  const circuit = await mappedTrack();
  const c = await link(pilot, circuit, '12');
  await t.as(pilot);
  for (const sql of [
    ["select admin_set_timing_provider('apex', false)", []],
    ["select * from admin_timing_tracks('x')", []],
    ['select admin_set_track_timing($1, null, null)', [circuit.track]],
    ['select * from admin_timing_connections()', []],
    ['select admin_set_timing_connection_suspended($1, true)', [c.id]],
    ['select admin_transfer_timing_connection($1, $2)', [c.id, admin]],
  ]) {
    await assert.rejects(t.db.query(sql[0], sql[1]), /Only app admins/, sql[0]);
  }
  // Le pilote ne peut pas non plus écrire dans les interrupteurs directement.
  await t.db.query('set role authenticated');
  try {
    await assert.rejects(t.db.query("update timing_providers set enabled = false"), /permission denied/);
  } finally {
    await t.db.query('reset role');
  }
});

test('admin : associer un circuit, refuser un identifiant déjà pris, dissocier seulement sans liaison', async () => {
  const a = await t.track();
  const b = await t.track();
  const ext = `ext-${a.slice(-6)}`;
  await t.as(admin);
  await t.db.query('select admin_set_track_timing($1, $2, $3)', [a, 'apex', ext]);
  await assert.rejects(t.db.query('select admin_set_track_timing($1, $2, $3)', [b, 'apex', ext]), /External id already used/);
  await assert.rejects(t.db.query('select admin_set_track_timing($1, $2, $3)', [b, 'inconnu', 'z']), /Unknown provider/);
  const listed = (await t.db.query('select * from admin_timing_tracks(null)')).rows.map((r) => r.id);
  assert.ok(listed.includes(a));
  const pilot = await t.pilot('tc_unmap');
  await link(pilot, { track: a, center: ext }, '5');
  await t.as(admin);
  await assert.rejects(t.db.query('select admin_set_track_timing($1, null, null)', [a]), /Track has connections/);
  const rows = (await t.db.query('select * from admin_timing_connections()')).rows;
  assert.ok(rows.some((r) => r.username === 'tc_unmap' && r.status === 'active'));
});
