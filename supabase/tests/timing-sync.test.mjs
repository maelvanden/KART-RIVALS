import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const sessionsOf = async (pilot) =>
  (await t.db.query('select * from timing_sessions where pilot_id = $1 order by session_date', [pilot])).rows;

// La liaison doit viser le circuit et l'identifiant de centre enregistrés par l'équipe : on enregistre celui du test
// (un identifiant propre à chaque circuit, car deux circuits ne partagent jamais le même centre).
async function link(pilot, track, center = '254', member = '139993') {
  await t.db.query(
    'update tracks set timing_provider = $2, timing_external_id = $3 where id = $1 and timing_provider is null',
    [track, 'apex', `${center}-${track.slice(-8)}`]);
  const mapped = (await t.db.query('select timing_external_id as c from tracks where id = $1', [track])).rows[0].c;
  await t.as(pilot);
  const { rows } = await t.db.query(`select * from link_timing_provider('apex', $1, $2, $3)`, [track, mapped, member]);
  return rows[0];
}
const importSessions = async (connId, list) =>
  (await t.db.query('select import_timing_sessions($1, $2::jsonb) as r', [connId, JSON.stringify(list)])).rows[0].r;

// Lignes réelles lues sur la page « Mes résultats » d'un centre Apex (nom de session, date, position, meilleur temps).
const row = (key, date, position, best) => ({ key, label: key.split('|')[0], date, kart: 'Adult', position, best_lap_ms: best });

test('un pilote relie plusieurs circuits ; relier deux fois le même centre ne crée pas de doublon', async () => {
  const pilot = await t.pilot('ts_multi');
  const a = await t.track();
  const b = await t.track();
  const c1 = await link(pilot, a, '254');
  const c1bis = await link(pilot, a, '254', '777');
  const c2 = await link(pilot, b, '300');
  assert.equal(c1.id, c1bis.id);
  assert.equal(c1bis.external_member_id, '777');
  assert.notEqual(c1.id, c2.id);
});

test('import : les sessions arrivent normalisées, non certifiées', async () => {
  const pilot = await t.pilot('ts_import');
  const track = await t.track();
  const c = await link(pilot, track);
  const r = await importSessions(c.id, [
    row('Session 42 - 18:12|2026-10-17', '2026-10-17', 1, 43522),
    { ...row('Session 40 - 17:48|2026-10-17', '2026-10-17', 4, 45329), laps_ms: [47481, 45329, 46000], lap_count: 3 },
  ]);
  assert.deepEqual(r, { inserted: 2, updated: 0, skipped: 0 });
  const rows = await sessionsOf(pilot);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((s) => s.verification === 'self_reported' && s.provider === 'apex'));
  assert.deepEqual(rows.find((s) => s.best_lap_ms === 45329).laps_ms, [47481, 45329, 46000]);
  assert.equal(rows.find((s) => s.best_lap_ms === 43522).laps_ms, null, 'les tours absents ne sont pas inventés');
});

test('relancer l’import ne duplique rien et met à jour les sessions déjà connues', async () => {
  const pilot = await t.pilot('ts_rerun');
  const track = await t.track();
  const c = await link(pilot, track);
  const list = [row('Session 41 - 18:00|2025-12-02', '2025-12-02', 2, 44136)];
  await importSessions(c.id, list);
  const again = await importSessions(c.id, [{ ...list[0], position: 1 }]);
  assert.deepEqual(again, { inserted: 0, updated: 1, skipped: 0 });
  const rows = await sessionsOf(pilot);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].position, 1);
});

test('relancer l’import sans les tours ne les efface pas', async () => {
  const pilot = await t.pilot('ts_keeplaps');
  const track = await t.track();
  const c = await link(pilot, track);
  const base = row('39228', '2026-10-17', 1, 43522);
  await importSessions(c.id, [{ ...base, laps_ms: [47481, 44843, 43522], lap_count: 3 }]);
  await importSessions(c.id, [base]);
  const [s] = await sessionsOf(pilot);
  assert.deepEqual(s.laps_ms, [47481, 44843, 43522]);
  assert.equal(s.lap_count, 3);
});

test('même nom de session à deux dates : deux sessions distinctes', async () => {
  const pilot = await t.pilot('ts_samename');
  const track = await t.track();
  const c = await link(pilot, track);
  await importSessions(c.id, [
    row('Session 41 - 18:00|2025-12-02', '2025-12-02', 2, 44136),
    row('Session 41 - 18:00|2024-11-19', '2024-11-19', 2, 44414),
  ]);
  assert.equal((await sessionsOf(pilot)).length, 2);
});

test('doublon avec une session Time Attack validée par ticket : repérée, pas supprimée', async () => {
  const pilot = await t.pilot('ts_dup');
  const track = await t.track();
  await t.db.query(
    `insert into time_attack_sessions (pilot_id, track_id, status, check_in_at, deadline_at, ticket_at, best_lap_ms, validated_at)
     values ($1, $2, 'validated', '2026-10-17 17:00:00+02', '2026-10-17 18:30:00+02', '2026-10-17 18:20:00+02', 43522, now())`,
    [pilot, track],
  );
  const c = await link(pilot, track);
  await importSessions(c.id, [
    row('Session 42 - 18:12|2026-10-17', '2026-10-17', 1, 43522),
    row('Session 38 - 17:24|2026-10-17', '2026-10-17', 1, 43605),
  ]);
  const rows = await sessionsOf(pilot);
  assert.notEqual(rows.find((s) => s.best_lap_ms === 43522).duplicate_of_time_attack_id, null);
  assert.equal(rows.find((s) => s.best_lap_ms === 43605).duplicate_of_time_attack_id, null);
});

test('données illisibles ou absurdes : ignorées, le reste est importé', async () => {
  const pilot = await t.pilot('ts_bad');
  const track = await t.track();
  const c = await link(pilot, track);
  const r = await importSessions(c.id, [
    row('ok|2026-01-05', '2026-01-05', 3, 47000),
    row('trop-court|2026-01-05', '2026-01-05', 1, 900),
    { key: 'sans-date', best_lap_ms: 45000 },
    { key: '', date: '2026-01-05', best_lap_ms: 45000 },
    row('futur|2099-01-01', '2099-01-01', 1, 45000),
  ]);
  assert.deepEqual(r, { inserted: 1, updated: 0, skipped: 4 });
});

test('un pilote ne voit ni n’alimente les liaisons d’un autre', async () => {
  const mine = await t.pilot('ts_owner');
  const other = await t.pilot('ts_other');
  const track = await t.track();
  const c = await link(mine, track);
  await importSessions(c.id, [row('S|2026-02-01', '2026-02-01', 1, 45000)]);
  await t.as(other);
  await t.db.query('set role authenticated');
  try {
    assert.equal((await t.db.query('select * from timing_sessions')).rows.length, 0, 'RLS : rien de visible');
    assert.equal((await t.db.query('select * from timing_connections')).rows.length, 0);
    await assert.rejects(importSessions(c.id, [row('X|2026-02-02', '2026-02-02', 1, 45000)]), /Unknown connection/);
    await assert.rejects(t.db.query('select disconnect_timing($1, true)', [c.id]), /Unknown connection/);
  } finally {
    await t.db.query('reset role');
  }
});

test('l’app ne peut ni écrire directement ni se déclarer « vérifiée »', async () => {
  const pilot = await t.pilot('ts_forge');
  const track = await t.track();
  const c = await link(pilot, track);
  await t.as(pilot);
  await t.db.query('set role authenticated');
  try {
  await assert.rejects(
    t.db.query(
      `insert into timing_sessions (connection_id, pilot_id, track_id, provider, external_session_key, session_date, best_lap_ms, verification)
       values ($1, $2, $3, 'apex', 'forge', '2026-03-01', 40000, 'provider_verified')`,
      [c.id, pilot, track],
    ),
    /permission denied/,
  );
  } finally {
    await t.db.query('reset role');
  }
});

test('déconnexion : arrêt de la synchronisation, avec ou sans suppression des chronos importés', async () => {
  const pilot = await t.pilot('ts_disc');
  const track = await t.track();
  const c = await link(pilot, track);
  await importSessions(c.id, [row('S|2026-04-01', '2026-04-01', 1, 45000)]);
  await t.db.query('select disconnect_timing($1, false)', [c.id]);
  assert.equal((await sessionsOf(pilot)).length, 1, 'les chronos sont conservés si le pilote le choisit');
  await assert.rejects(importSessions(c.id, [row('T|2026-04-02', '2026-04-02', 1, 45000)]), /disconnected/);
  await t.db.query('select disconnect_timing($1, true)', [c.id]);
  assert.equal((await sessionsOf(pilot)).length, 0);
  const re = await link(pilot, track);
  assert.equal(re.status, 'active', 'on peut relier à nouveau');
});

test('une erreur de synchronisation est visible sur la liaison puis disparaît à l’import suivant', async () => {
  const pilot = await t.pilot('ts_err');
  const track = await t.track();
  const c = await link(pilot, track);
  await t.db.query(`select report_timing_error($1, 'Compte introuvable')`, [c.id]);
  let conn = (await t.db.query('select * from timing_connections where id = $1', [c.id])).rows[0];
  assert.equal(conn.status, 'error');
  assert.equal(conn.last_error, 'Compte introuvable');
  await importSessions(c.id, [row('S|2026-05-01', '2026-05-01', 1, 45000)]);
  conn = (await t.db.query('select * from timing_connections where id = $1', [c.id])).rows[0];
  assert.equal(conn.status, 'active');
  assert.ok(conn.last_synced_at);
});

test('Base US (670), Indre (501), Inwall Kart (254), Loudun (307) OnlyKart (25) et Sologne (34) sont reliés à Apex ; les autres circuits restent incompatibles', async () => {
  const { rows } = await t.db.query(`select name, timing_provider, timing_external_id from tracks where timing_provider is not null and name not like 'Circuit test%' order by name`);
  assert.deepEqual(rows, [{ name: 'Base US Karting', timing_provider: 'apex', timing_external_id: '670' }, { name: 'Circuit de l’Indre', timing_provider: 'apex', timing_external_id: '501' }, { name: 'Inwall Kart', timing_provider: 'apex', timing_external_id: '254' }, { name: 'Karting de Loudun', timing_provider: 'apex', timing_external_id: '307' }, { name: 'OnlyKart', timing_provider: 'apex', timing_external_id: '25' }, { name: 'Sologne Karting – Circuit de Salbris', timing_provider: 'apex', timing_external_id: '34' }]);
});

test('un circuit ne peut pas avoir un fournisseur sans identifiant, ni deux circuits le même centre', async () => {
  await assert.rejects(t.db.query(`update tracks set timing_provider = 'apex' where id = $1`, [await t.track()]), /tracks_timing_both/);
  const [a, b] = [await t.track(), await t.track()];
  await t.db.query(`update tracks set timing_provider = 'apex', timing_external_id = '9001' where id = $1`, [a]);
  await assert.rejects(t.db.query(`update tracks set timing_provider = 'apex', timing_external_id = '9001' where id = $1`, [b]), /tracks_timing_key/);
});

test('l’app ne peut pas se déclarer fournisseur de chronométrage sur un circuit qu’elle propose', async () => {
  const pilot = await t.pilot('ts_trackforge');
  await t.as(pilot);
  await t.db.query('set role authenticated');
  try {
    await assert.rejects(
      t.db.query(`insert into tracks (name, city, location, created_by, timing_provider, timing_external_id) values ('Faux', 'Paris', '0,0', $1, 'apex', '1')`, [pilot]),
      /permission denied/,
    );
  } finally {
    await t.db.query('reset role');
  }
});
