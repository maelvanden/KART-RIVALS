import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin;
before(async () => {
  t = await createDb();
  admin = await t.pilot('tl_arbitre');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
});
after(async () => { await t.db.close(); });

const row = (key, date, best) => ({ key, label: key, date, kart: 'Adult', position: 1, best_lap_ms: best });

async function link(pilot, track) {
  await t.db.query("update tracks set timing_provider = 'apex', timing_external_id = $2 where id = $1 and timing_provider is null", [track, `c-${track.slice(-8)}`]);
  await t.as(pilot);
  return (await t.db.query(`select * from link_timing_provider('apex', $1, $2, '1')`, [track, `c-${track.slice(-8)}`])).rows[0];
}
const importRows = async (conn, list) =>
  (await t.db.query('select import_timing_sessions($1, $2::jsonb)', [conn, JSON.stringify(list)])).rows[0];
const byKey = async (pilot) => {
  const { rows } = await t.db.query('select external_session_key as k, review_status as s, review_reason as r from timing_sessions where pilot_id = $1', [pilot]);
  return Object.fromEntries(rows.map((x) => [x.k, `${x.s}${x.r ? ':' + x.r : ''}`]));
};
const board = async (track) =>
  (await t.db.query('select pilot_id, lap_ms, source from track_lap_records($1, 50)', [track])).rows;

/** Circuit où 6 pilotes ont déjà un chrono certifié (Time Attack) : 40.000, 41.000 … 45.000. */
async function trackWithRecords() {
  const track = await t.track();
  const pilots = [];
  for (let i = 0; i < 6; i++) {
    const p = await t.pilot(`tl_ref_${track.slice(-4)}_${i}`);
    await t.db.query(
      `insert into time_attack_sessions (pilot_id, track_id, status, check_in_at, deadline_at, ticket_at, best_lap_ms, validated_at)
       values ($1, $2, 'validated', now() - interval '3 hours', now() - interval '3 hours' + interval '90 minutes', now() - interval '2 hours', $3, now())`,
      [p, track, 40000 + i * 1000]);
    pilots.push(p);
  }
  return { track, pilots };
}

test('hors du top 5 et plausible : le temps est accepté et entre au classement', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_normal');
  const c = await link(pilot, track);
  await importRows(c.id, [row('a', '2026-10-01', 50000)]);
  assert.deepEqual(await byKey(pilot), { a: 'approved' });
  const rows = await board(track);
  assert.equal(rows.find((r) => r.pilot_id === pilot).source, 'timing_import');
  assert.equal(rows.find((r) => r.pilot_id === pilot).lap_ms, 50000);
});

test('un temps qui prend la tête compte tout de suite : records, Time Attack et progression', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_top');
  const c = await link(pilot, track);
  await importRows(c.id, [row('top', '2026-10-01', 39000)]);
  assert.deepEqual(await byKey(pilot), { top: 'approved' });
  assert.equal((await board(track))[0].pilot_id, pilot);
  const [first] = (await t.db.query('select * from time_attack_leaderboard($1)', [track])).rows;
  assert.deepEqual([first.pilot_id, first.lap_ms, first.imported], [pilot, 39000, true]);
  const circuit = (await t.db.query('select * from time_attack_tracks()')).rows.find((x) => x.track_id === track);
  assert.deepEqual([Number(circuit.pilots), circuit.best_lap_ms], [7, 39000]);
  const mine = (await t.db.query('select lap_ms, source from my_lap_progress()')).rows;
  assert.deepEqual(mine, [{ lap_ms: 39000, source: 'timing_import' }]);
});

test('un temps plus de 10 % plus rapide que le record connu est refusé d’office', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_fake');
  const c = await link(pilot, track);
  await importRows(c.id, [row('fake', '2026-10-01', 20000), row('limit', '2026-10-02', 36000), row('ok', '2026-10-03', 36100)]);
  const s = await byKey(pilot);
  assert.equal(s.fake, 'rejected:implausible');
  assert.equal(s.limit, 'approved', 'pile à 90 % du record : accepté');
  assert.equal((await board(track)).find((r) => r.pilot_id === pilot).lap_ms, 36000);
});

test('sur un circuit sans autre pilote, le temps compte tout de suite', async () => {
  const track = await t.track();
  const pilot = await t.pilot('tl_alone');
  const c = await link(pilot, track);
  await importRows(c.id, [row('first', '2026-10-01', 45000)]);
  assert.deepEqual(await byKey(pilot), { first: 'approved' });
});

test('un temps déjà saisi par ticket n’est jamais compté deux fois', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_dup');
  await t.db.query(
    `insert into time_attack_sessions (pilot_id, track_id, status, check_in_at, deadline_at, ticket_at, best_lap_ms, validated_at)
     values ($1, $2, 'validated', '2026-10-01 10:00+02', '2026-10-01 11:30+02', '2026-10-01 11:00+02', 52000, now())`, [pilot, track]);
  const c = await link(pilot, track);
  await importRows(c.id, [row('dup', '2026-10-01', 52000)]);
  assert.deepEqual(await byKey(pilot), { dup: 'approved' });
  const mine = (await board(track)).filter((r) => r.pilot_id === pilot);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].source, 'time_attack', 'le ticket prime, l’import ne double pas');
});

test('relancer l’import garde la décision ; si le temps change, il est recontrôlé', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_rerun');
  const c = await link(pilot, track);
  await importRows(c.id, [row('x', '2026-10-01', 43500)]);
  const [{ id }] = (await t.db.query('select id from timing_sessions where pilot_id = $1', [pilot])).rows;
  await t.as(admin);
  await t.db.query('select admin_review_timing_session($1, true)', [id]);
  await t.as(pilot);
  await importRows(c.id, [row('x', '2026-10-01', 43500)]);
  assert.deepEqual(await byKey(pilot), { x: 'approved' }, 'la décision de l’admin tient');
  await importRows(c.id, [row('x', '2026-10-01', 41500)]);
  assert.deepEqual(await byKey(pilot), { x: 'approved' }, 'temps modifié : nouveau contrôle');
});

test('admin : refuser un temps importé le retire du classement', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_reject');
  const c = await link(pilot, track);
  await importRows(c.id, [row('fast', '2026-10-02', 43500)]);
  const [{ id }] = (await t.db.query('select id from timing_sessions where pilot_id = $1', [pilot])).rows;
  await t.as(admin);
  await t.db.query('select admin_review_timing_session($1, false)', [id]);
  assert.deepEqual(await byKey(pilot), { fast: 'rejected:admin' });
  assert.ok(!(await board(track)).some((r) => r.pilot_id === pilot));
});

test('admin : un temps refusé d’office peut être rétabli', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_override');
  const c = await link(pilot, track);
  await importRows(c.id, [row('legit', '2026-10-01', 30000)]);
  await t.as(admin);
  const q = (await t.db.query('select * from admin_timing_review_queue()')).rows.find((x) => x.pilot_id === pilot);
  assert.equal(q.review_status, 'rejected');
  assert.equal(q.review_reason, 'implausible');
  await t.db.query('select admin_review_timing_session($1, true)', [q.session_id]);
  assert.equal((await board(track))[0].pilot_id, pilot);
});

test('seuls les admins appli décident et voient la file d’attente', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_noadmin');
  const c = await link(pilot, track);
  await importRows(c.id, [row('x', '2026-10-01', 43500)]);
  const [{ id }] = (await t.db.query('select id from timing_sessions where pilot_id = $1', [pilot])).rows;
  await t.as(pilot);
  await assert.rejects(t.db.query('select admin_review_timing_session($1, true)', [id]), /Only app admins/);
  await assert.rejects(t.db.query('select * from admin_timing_review_queue()'), /Only app admins/);
});

test('signalement : seul un temps accepté d’un autre pilote se signale, une fois ; 3 signalements le remettent en attente', async () => {
  const { track, pilots } = await trackWithRecords();
  const cheat = await t.pilot('tl_reported');
  const c = await link(cheat, track);
  await importRows(c.id, [row('r', '2026-10-01', 50000)]);
  const [{ id }] = (await t.db.query('select id from timing_sessions where pilot_id = $1', [cheat])).rows;

  await t.as(cheat);
  await assert.rejects(t.db.query('select report_timing_session($1)', [id]), /your own/);
  await t.as(pilots[0]);
  await t.db.query('select report_timing_session($1, $2)', [id, 'suspect']);
  await t.db.query('select report_timing_session($1)', [id]); // doublon : sans effet
  assert.equal((await t.db.query('select count(*)::int n from timing_session_reports where session_id = $1', [id])).rows[0].n, 1);
  assert.deepEqual(await byKey(cheat), { r: 'approved' }, 'un seul signalement ne retire rien');
  await t.as(pilots[1]);
  await t.db.query('select report_timing_session($1)', [id]);
  await t.as(pilots[2]);
  await t.db.query('select report_timing_session($1)', [id]);
  assert.deepEqual(await byKey(cheat), { r: 'pending:reported' });
  assert.ok(!(await board(track)).some((r) => r.pilot_id === cheat));

  await t.as(pilots[3]);
  await assert.rejects(t.db.query('select report_timing_session($1)', [id]), /Unknown lap time/, 'plus au classement : plus signalable');
});

test('les signalements ne sont lisibles par aucun pilote', async () => {
  const pilot = await t.pilot('tl_rls');
  await t.as(pilot);
  await t.db.query('set role authenticated');
  try {
    await assert.rejects(t.db.query('select * from timing_session_reports'), /permission denied/);
  } finally {
    await t.db.query('reset role');
  }
});

test('un admin qui accepte un temps signalé clôt les signalements', async () => {
  const { track, pilots } = await trackWithRecords();
  const pilot = await t.pilot('tl_clear');
  const c = await link(pilot, track);
  await importRows(c.id, [row('r', '2026-10-01', 50000)]);
  const [{ id }] = (await t.db.query('select id from timing_sessions where pilot_id = $1', [pilot])).rows;
  for (const p of pilots.slice(0, 3)) {
    await t.as(p);
    await t.db.query('select report_timing_session($1)', [id]);
  }
  await t.as(admin);
  await t.db.query('select admin_review_timing_session($1, true)', [id]);
  assert.deepEqual(await byKey(pilot), { r: 'approved' });
  assert.equal((await t.db.query("select count(*)::int n from timing_session_reports where session_id = $1 and status = 'open'", [id])).rows[0].n, 0);
});

test('l’ELO ne dépend pas des temps importés', async () => {
  const { track } = await trackWithRecords();
  const pilot = await t.pilot('tl_elo');
  const before = (await t.profile(pilot)).elo;
  const c = await link(pilot, track);
  await importRows(c.id, [row('e', '2026-10-01', 50000)]);
  assert.equal((await t.profile(pilot)).elo, before);
});
