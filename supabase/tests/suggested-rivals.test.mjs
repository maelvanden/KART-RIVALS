import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, track, other;
before(async () => {
  t = await createDb();
  track = await t.track('Circuit Favori');
  other = await t.track('Autre Circuit');
});
after(async () => { await t.db.close(); });

const newPilot = (prefix, elo = 1000) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`, elo);
/** Pilote « actif » : position mise à jour récemment. */
async function active(prefix, elo = 1000, extra = '') {
  const id = await newPilot(prefix, elo);
  await t.db.query(`update profiles set location_updated_at = now() ${extra} where id = $1`, [id]);
  return id;
}
const suggestions = async (viewer, limit) => {
  await t.as(viewer);
  return (await t.db.query('select * from suggested_rivals($1)', [limit ?? 5])).rows;
};
const ids = (rows) => rows.map((r) => r.id);

test('un pilote de niveau proche et actif est proposé, pas moi', async () => {
  const me = await active('sr_me', 1000);
  const a = await active('sr_a', 1100);
  const rows = await suggestions(me);
  assert.ok(ids(rows).includes(a));
  assert.ok(!ids(rows).includes(me));
  assert.equal(rows.find((r) => r.id === a).reason, 'same_level');
});

test('écart d’ELO : jusqu’à 200 compris, pas au-delà', async () => {
  const me = await active('sr_elo', 1500);
  const edge = await active('sr_edge', 1700);
  const far = await active('sr_far', 1701);
  const rows = ids(await suggestions(me));
  assert.ok(rows.includes(edge));
  assert.ok(!rows.includes(far));
});

test('inactif, non découvrable, suspendu : jamais proposés', async () => {
  const me = await active('sr_in', 1300);
  const idle = await newPilot('sr_idle', 1300);
  const hidden = await active('sr_hid', 1300);
  await t.db.query('update profiles set is_discoverable = false where id = $1', [hidden]);
  const suspended = await active('sr_susp', 1300);
  await t.db.query("update profiles set suspended_until = now() + interval '2 days' where id = $1", [suspended]);
  const rows = ids(await suggestions(me));
  for (const x of [idle, hidden, suspended]) assert.ok(!rows.includes(x));
});

test('un match confirmé récent rend actif ; un vieux match ne suffit pas', async () => {
  const me = await active('sr_m', 1400);
  const recent = await newPilot('sr_recent', 1400);
  const old = await newPilot('sr_old', 1400);
  const buddy = await newPilot('sr_buddy', 1400);
  const m1 = await t.playMatch(recent, buddy, track);
  const m2 = await t.playMatch(old, buddy, track);
  await t.db.query("update matches set confirmed_at = now() - interval '90 days' where id = $1", [m2.id]);
  const rows = ids(await suggestions(me));
  assert.ok(rows.includes(recent));
  assert.ok(!rows.includes(old));
  assert.ok(m1.id);
});

test('bloqué dans un sens ou dans l’autre : jamais proposé', async () => {
  const me = await active('sr_b', 1250);
  const iBlocked = await active('sr_ib', 1250);
  const blockedMe = await active('sr_bm', 1250);
  await t.db.query('insert into blocks (blocker_id, blocked_id) values ($1, $2), ($3, $4)', [me, iBlocked, blockedMe, me]);
  const rows = ids(await suggestions(me));
  assert.ok(!rows.includes(iBlocked));
  assert.ok(!rows.includes(blockedMe));
});

test('défi en cours avec moi : pas proposé ; défi terminé ou refusé : de nouveau proposé', async () => {
  const me = await active('sr_c', 1600);
  const busy = await active('sr_busy', 1600);
  const done = await active('sr_done', 1600);
  const cid = await t.acceptedChallenge(me, busy, track);
  const cid2 = await t.acceptedChallenge(me, done, track);
  await t.db.query("update challenges set status = 'declined' where id = $1", [cid2]);
  const rows = ids(await suggestions(me));
  assert.ok(!rows.includes(busy));
  assert.ok(rows.includes(done));
  assert.ok(cid);
});

test('même circuit favori en premier, avec le nom du circuit ; puis écart d’ELO croissant', async () => {
  const me = await active('sr_o', 1800);
  await t.db.query('update profiles set home_track_id = $2 where id = $1', [me, track]);
  const sameFar = await active('sr_sf', 1950);
  await t.db.query('update profiles set home_track_id = $2 where id = $1', [sameFar, track]);
  const otherTrack = await active('sr_ot', 1801);
  await t.db.query('update profiles set home_track_id = $2 where id = $1', [otherTrack, other]);
  const level = await active('sr_lv', 1790);
  const rows = await suggestions(me);
  const order = ids(rows).filter((i) => [sameFar, otherTrack, level].includes(i));
  assert.deepEqual(order, [sameFar, otherTrack, level]);
  const first = rows.find((r) => r.id === sameFar);
  assert.deepEqual([first.reason, first.track_name], ['same_track', 'Circuit Favori']);
  assert.equal(rows.find((r) => r.id === otherTrack).track_name, null);
});

test('à proximité : « near » quand les deux positions sont connues (PostGIS simulé : toujours proche)', async () => {
  const me = await active('sr_n', 1900);
  await t.db.query("update profiles set location = '1,1' where id = $1", [me]);
  const near = await active('sr_nn', 1900);
  await t.db.query("update profiles set location = '1,1' where id = $1", [near]);
  const noPos = await active('sr_np', 1900);
  const rows = await suggestions(me);
  assert.equal(rows.find((r) => r.id === near).reason, 'near');
  assert.equal(rows.find((r) => r.id === noPos).reason, 'same_level');
});

test('limite : 5 par défaut, bornée entre 1 et 20', async () => {
  const me = await active('sr_l', 1050);
  for (let i = 0; i < 24; i++) await active(`sr_l${i}`, 1050);
  assert.equal((await suggestions(me)).length, 5);
  assert.equal((await suggestions(me, 0)).length, 1);
  assert.equal((await suggestions(me, 100)).length, 20);
});

test('anonyme : fonction non appelable', async () => {
  await t.db.query('reset role');
  await t.db.query('set role anon');
  try {
    await assert.rejects(t.db.query('select * from suggested_rivals(5)'), /permission denied/);
  } finally {
    await t.db.query('reset role');
  }
});
