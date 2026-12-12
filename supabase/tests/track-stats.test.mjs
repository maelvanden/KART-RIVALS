import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin;
before(async () => {
  t = await createDb();
  admin = await t.pilot('ts_admin');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
});
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);
async function trackWithManager() {
  const track = await t.track();
  const mgr = await newPilot('ts_mgr');
  await t.db.query('insert into track_admins (track_id, profile_id) values ($1, $2)', [track, mgr]);
  return { track, mgr };
}
const stats = async (viewer, track) => { await t.as(viewer); return (await one('select track_stats($1) as s', [track])).s; };
const view = async (pilot, track) => { await t.as(pilot); await t.db.query('select log_track_view($1)', [track]); };

/** Time Attack validé sur ce circuit par ce pilote. */
async function validatedLap(pilot, track, lap = 35000) {
  await t.as(pilot);
  const { id } = await one('select * from start_time_attack($1)', [track]);
  await t.db.query("update time_attack_sessions set check_in_at = now() - interval '60 minutes', deadline_at = now() + interval '30 minutes' where id = $1", [id]);
  const res = (await one(
    "select record_time_attack_ticket($1, $2, now() - interval '10 minutes', $3, 'p.jpg', now(), 'N', $4, $5, 'x') as r",
    [id, pilot, lap, `n${id}`, `sha-${id}`])).r;
  assert.equal(res.ok, true);
}

test('les statistiques sont réservées aux gérants du circuit et aux admins appli', async () => {
  const { track, mgr } = await trackWithManager();
  const pilot = await newPilot('ts_nope');
  await t.as(pilot);
  await assert.rejects(t.db.query('select track_stats($1)', [track]), /Only the track admins/);
  await assert.rejects(t.db.query('select * from track_stats_daily($1)', [track]), /Only the track admins/);
  const other = await trackWithManager();
  await t.as(other.mgr);
  await assert.rejects(t.db.query('select track_stats($1)', [track]), /Only the track admins/);
  assert.ok((await stats(mgr, track)));
  assert.ok((await stats(admin, track)));
});

test('visites : une par pilote et par jour, hors gérants ; circuit inconnu ignoré', async () => {
  const { track, mgr } = await trackWithManager();
  const a = await newPilot('ts_v_a');
  const b = await newPilot('ts_v_b');
  await view(a, track);
  await view(a, track);
  await view(a, track);
  await view(b, track);
  await view(mgr, track); // le gérant n'est pas compté
  await view(a, '99999999-9999-4999-8999-999999999999');
  const s = await stats(mgr, track);
  assert.equal(s.views_30d, 2);
  assert.equal(s.viewers_30d, 2);
});

test('les comptes de démonstration sont ignorés des visites et des pilotes', async () => {
  const { track, mgr } = await trackWithManager();
  const demo = await newPilot('ts_demo');
  await t.db.query('update profiles set is_demo = true where id = $1', [demo]);
  await view(demo, track);
  await validatedLap(demo, track);
  const s = await stats(mgr, track);
  assert.deepEqual([s.views_30d, s.pilots_30d, s.pilots_total], [0, 0, 0]);
});

test('pilotes venus rouler : Time Attack, défis et courses validés comptent, un pilote une seule fois', async () => {
  const { track, mgr } = await trackWithManager();
  const a = await newPilot('ts_ride_a');
  const b = await newPilot('ts_ride_b');
  const c = await newPilot('ts_ride_c');
  await validatedLap(a, track);
  await t.playMatch(a, b, track); // a roule deux fois, b une fois
  let s = await stats(mgr, track);
  assert.equal(s.pilots_30d, 2);
  assert.equal(s.pilots_total, 2);
  assert.equal(s.time_attacks_30d, 1);
  assert.equal(s.matches_30d, 1);
  assert.equal(s.new_pilots_30d, 2);
  await validatedLap(c, track, 34000);
  s = await stats(mgr, track);
  assert.deepEqual([s.pilots_30d, s.pilots_total, s.time_attacks_30d], [3, 3, 2]);
});

test('un défi non validé ou ailleurs ne compte pas', async () => {
  const { track, mgr } = await trackWithManager();
  const elsewhere = await t.track();
  const a = await newPilot('ts_x_a');
  const b = await newPilot('ts_x_b');
  await t.acceptedChallenge(a, b, track); // accepté, pas joué
  await t.playMatch(a, b, elsewhere);
  const s = await stats(mgr, track);
  assert.deepEqual([s.pilots_30d, s.matches_30d], [0, 0]);
});

test('record du circuit, habitués et fans', async () => {
  const { track, mgr } = await trackWithManager();
  const fast = await newPilot('ts_fast');
  const slow = await newPilot('ts_slow');
  await validatedLap(slow, track, 36000);
  await validatedLap(fast, track, 33000);
  await t.db.query('update profiles set home_track_id = $1 where id in ($2, $3)', [track, fast, slow]);
  const s = await stats(mgr, track);
  assert.equal(s.record.lap_ms, 33000);
  assert.equal(s.fans, 2);
  assert.equal(s.regulars.length, 2);
  assert.ok(s.regulars.every((r) => r.count === 1));
});

test('note et avis : moyenne des avis visibles seulement', async () => {
  const { track, mgr } = await trackWithManager();
  for (const [i, scores] of [[5, 5, 5, 5], [3, 3, 3, 3]].entries()) {
    const p = await newPilot(`ts_rv_${i}`);
    await t.as(p);
    await t.db.query('select save_track_review($1, $2, $3, $4, $5)', [track, ...scores]);
  }
  const hidden = await newPilot('ts_rv_h');
  await t.as(hidden);
  await t.db.query('select save_track_review($1, 1, 1, 1, 1)', [track]);
  await t.db.query('update track_reviews set hidden_at = now() where author_id = $1', [hidden]);
  const s = await stats(mgr, track);
  assert.deepEqual([Number(s.rating), s.reviews, s.reviews_30d], [4, 2, 2]);
});

test('séries : 8 semaines, et statistiques par jour sans trou sur la période demandée', async () => {
  const { track, mgr } = await trackWithManager();
  const a = await newPilot('ts_day');
  await view(a, track);
  await validatedLap(a, track);
  const s = await stats(mgr, track);
  assert.equal(s.weeks.length, 8);
  await t.as(mgr);
  const rows = (await t.db.query('select * from track_stats_daily($1, 7)', [track])).rows;
  assert.equal(rows.length, 7);
  const today = rows[rows.length - 1];
  assert.deepEqual([today.views, today.pilots, today.time_attacks], [1, 1, 1]);
  assert.ok(rows.slice(0, -1).every((r) => r.views === 0 && r.pilots === 0)); // jours sans activité à zéro
  assert.equal((await t.db.query('select * from track_stats_daily($1, 9999)', [track])).rows.length, 365); // plafond
  assert.equal((await t.db.query('select * from track_stats_daily($1, 0)', [track])).rows.length, 1); // plancher
});

test('les statistiques d’un circuit ne mélangent pas les autres circuits', async () => {
  const a = await trackWithManager();
  const b = await trackWithManager();
  const pilot = await newPilot('ts_iso');
  await view(pilot, a.track);
  await validatedLap(pilot, a.track);
  const sb = await stats(b.mgr, b.track);
  assert.deepEqual([sb.views_30d, sb.pilots_30d, sb.record], [0, 0, null]);
});
