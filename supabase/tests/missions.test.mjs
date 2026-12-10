import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

async function missions(pilot) {
  await t.as(pilot);
  const { rows } = await t.db.query('select * from my_missions()');
  return Object.fromEntries(rows.map((r) => [r.key, r]));
}

/** Time Attack validé « maintenant » (ou il y a `agoMin` minutes) avec ce chrono, sur ce circuit. */
async function validatedLap(pilot, track, lap, agoMin = 0) {
  await t.as(pilot);
  const { rows } = await t.db.query('select * from start_time_attack($1)', [track]);
  const id = rows[0].id;
  const ticketAt = `now() - interval '${agoMin + 1} minutes'`;
  await t.db.query(
    `update time_attack_sessions set check_in_at = now() - interval '${agoMin + 30} minutes',
            deadline_at = now() - interval '${agoMin + 30} minutes' + interval '90 minutes' where id = $1`, [id]);
  await t.db.query(
    `select record_time_attack_ticket($1, $2, ${ticketAt}, $3, 'p.jpg', now(), 'N', 'n', $4, 'x')`,
    [id, pilot, lap, `sha-${id}`]);
  await t.db.query("update time_attack_sessions set validated_at = now() - make_interval(mins => $2) where id = $1", [id, agoMin]);
  return id;
}

test('chaque semaine : 3 missions fixes et 1 bonus, rien d’accompli au départ', async () => {
  const p = await t.pilot('ms_empty');
  const m = await missions(p);
  assert.ok(m.two_tracks && m.personal_best && m.join_session);
  assert.equal(Object.values(m).filter((x) => x.bonus).length, 1);
  assert.equal(Object.keys(m).length, 4);
  for (const x of Object.values(m)) assert.deepEqual([x.progress, x.claimed], [0, false]);
});

test('la semaine court du lundi au dimanche (heure de Paris)', async () => {
  const p = await t.pilot('ms_week');
  const [first] = Object.values(await missions(p));
  const start = new Date(first.week_start);
  assert.equal(start.getUTCDay(), 1);
  assert.equal(Math.round((new Date(first.week_end) - start) / 86400000), 6);
});

test('« Roule sur 2 circuits » : compte les circuits distincts (Time Attack + défis)', async () => {
  const p = await t.pilot('ms_tracks');
  const t1 = await t.track();
  const t2 = await t.track();
  await validatedLap(p, t1, 35000, 5);
  await validatedLap(p, t1, 34500, 1); // même circuit : ne compte qu’une fois
  assert.equal((await missions(p)).two_tracks.progress, 1);
  const rival = await t.pilot('ms_tracks_rival');
  await t.playMatch(p, rival, t2); // second circuit via un défi
  assert.equal((await missions(p)).two_tracks.progress, 2);
});

test('« Bats ton record perso » : seulement si le chrono améliore un chrono validé précédent', async () => {
  const p = await t.pilot('ms_pb');
  const track = await t.track();
  await validatedLap(p, track, 35000, 10);
  assert.equal((await missions(p)).personal_best.progress, 0); // premier chrono : rien à battre
  await validatedLap(p, track, 36000, 5);
  assert.equal((await missions(p)).personal_best.progress, 0); // plus lent
  await validatedLap(p, track, 34000, 1);
  assert.equal((await missions(p)).personal_best.progress, 1);
});

test('la progression est plafonnée à la cible', async () => {
  const p = await t.pilot('ms_cap');
  const track = await t.track();
  const t2 = await t.track();
  const t3 = await t.track();
  for (const tr of [track, t2, t3]) await validatedLap(p, tr, 35000, 3);
  const m = (await missions(p)).two_tracks;
  assert.equal(m.progress, m.target);
});

test('récupérer une mission : points crédités une fois, double récupération refusée', async () => {
  const p = await t.pilot('ms_claim');
  const t1 = await t.track();
  const t2 = await t.track();
  await validatedLap(p, t1, 35000, 5);
  await validatedLap(p, t2, 35000, 1);
  const before = await t.points(p);
  await t.as(p);
  const gain = await t.db.query("select claim_mission('two_tracks') as pts");
  assert.equal(gain.rows[0].pts, 60);
  assert.equal((await t.points(p)) - before, 60);
  assert.equal((await missions(p)).two_tracks.claimed, true);
  await assert.rejects(t.db.query("select claim_mission('two_tracks')"), /already claimed/);
  assert.equal((await t.points(p)) - before, 60);
});

test('récupérer une mission non accomplie ou inconnue est refusé', async () => {
  const p = await t.pilot('ms_nope');
  await t.as(p);
  await assert.rejects(t.db.query("select claim_mission('join_session')"), /not completed/);
  await assert.rejects(t.db.query("select claim_mission('inexistante')"), /Mission not found/);
});

test('les points d’une mission sont propres à chaque pilote', async () => {
  const a = await t.pilot('ms_iso_a');
  const b = await t.pilot('ms_iso_b');
  const t1 = await t.track();
  const t2 = await t.track();
  await validatedLap(a, t1, 35000, 5);
  await validatedLap(a, t2, 35000, 1);
  assert.equal((await missions(b)).two_tracks.progress, 0);
});
