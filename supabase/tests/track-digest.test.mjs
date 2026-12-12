import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });
// Le récapitulatif parcourt tous les circuits : on repart d'un journal et d'un historique d'envois vides.
beforeEach(async () => {
  await t.db.query('delete from team_alert_log');
  await t.db.query('delete from track_views');
  await t.clearPushes();
});

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);
async function trackWithManager() {
  const track = await t.track();
  const mgr = await newPilot('dg_mgr');
  await t.db.query('insert into track_admins (track_id, profile_id) values ($1, $2)', [track, mgr]);
  await t.device(mgr);
  return { track, mgr };
}
const digest = async (force = true) => { await t.db.query('select track_weekly_digest($1)', [force]); };
const forTrack = async (track) => (await t.pushes()).filter((p) => p.url === `/admin/track/stats?id=${track}`);
const addViews = async (track, n, daysAgo = 0) => {
  for (let i = 0; i < n; i++) {
    const p = await newPilot('dg_v');
    await t.db.query("insert into track_views (track_id, profile_id, day) values ($1, $2, (now() at time zone 'Europe/Paris')::date - $3::int)", [track, p, daysAgo]);
  }
};

test('plural_fr : singulier jusqu\'à 1, pluriel au-delà', async () => {
  const f = async (n) => (await one("select plural_fr($1, 'visite', 'visites') as s", [n])).s;
  assert.equal(await f(0), '0 visite');
  assert.equal(await f(1), '1 visite');
  assert.equal(await f(2), '2 visites');
});

test('trend_fr : évolution en %, rien sans base de comparaison ni changement', async () => {
  const f = async (a, b) => (await one('select trend_fr($1, $2) as s', [a, b])).s;
  assert.equal(await f(3, 2), ' (+50 %)');
  assert.equal(await f(1, 2), ' (−50 %)');
  assert.equal(await f(5, 0), '');
  assert.equal(await f(4, 4), '');
});

test('envoie aux gérants un récapitulatif avec titre, tendance et lien', async () => {
  const { track, mgr } = await trackWithManager();
  await addViews(track, 3);
  await addViews(track, 2, 8); // semaine précédente
  await digest();
  const sent = await forTrack(track);
  assert.equal(sent.length, 1);
  const name = (await one('select name from tracks where id = $1', [track])).name;
  assert.equal(sent[0].title, `📊 ${name} · cette semaine`);
  assert.equal(sent[0].body, '3 visites (+50 %) · 0 pilote venu rouler');
  assert.equal(sent[0].to, `ExponentPushToken[${mgr}]`);
});

test('mentionne avis, intérêt et codes promo affichés quand il y en a', async () => {
  const { track } = await trackWithManager();
  const a = await newPilot('dg_a');
  const b = await newPilot('dg_b');
  const ev = (await one(
    "insert into track_events (track_id, kind, category, title, starts_at) values ($1, 'event', 'course', 'Endurance 3h', now() + interval '3 days') returning id", [track])).id;
  const promo = (await one(
    "insert into track_events (track_id, kind, title, promo_code, ends_at) values ($1, 'promo', 'Promo été', 'ETE', now() + interval '3 days') returning id", [track])).id;
  await t.db.query('insert into event_interests (event_id, profile_id) values ($1,$2), ($1,$3)', [ev, a, b]);
  await t.db.query('insert into promo_reveals (event_id, profile_id) values ($1,$2)', [promo, a]);
  await t.db.query('insert into track_reviews (track_id, author_id, track_score, karts_score, staff_score, price_score) values ($1,$2,5,5,5,5)', [track, a]);
  await digest();
  const [msg] = await forTrack(track);
  assert.equal(msg.body, '0 visite · 0 pilote venu rouler · 2 intéressés par vos événements · 1 code promo affiché · 1 nouvel avis');
});

test('un avis masqué ou une visite plus ancienne que 14 jours ne comptent pas', async () => {
  const { track } = await trackWithManager();
  const a = await newPilot('dg_h');
  await t.db.query('insert into track_reviews (track_id, author_id, track_score, karts_score, staff_score, price_score, hidden_at) values ($1,$2,5,5,5,5, now())', [track, a]);
  await addViews(track, 2, 20);
  await digest();
  assert.equal((await forTrack(track)).length, 0);
});

test('aucune activité : aucune notification', async () => {
  const { track } = await trackWithManager();
  await digest();
  assert.equal((await forTrack(track)).length, 0);
});

test('un seul récapitulatif par circuit et par semaine', async () => {
  const { track } = await trackWithManager();
  await addViews(track, 1);
  await digest();
  await digest();
  assert.equal((await forTrack(track)).length, 1);
  const key = (await one("select key from team_alert_log where key like $1", [`digest:${track}:%`])).key;
  assert.match(key, /^digest:.+:\d{4}-\d{2}$/);
  // La semaine suivante, un nouveau récapitulatif part.
  await t.db.query('delete from team_alert_log where key = $1', [key]);
  await digest();
  assert.equal((await forTrack(track)).length, 2);
});

test('hors lundi 9 h (Paris), rien ne part sans p_force', async () => {
  const { track } = await trackWithManager();
  await addViews(track, 1);
  const monday9 = (await one(
    "select extract(isodow from now() at time zone 'Europe/Paris') = 1 and extract(hour from now() at time zone 'Europe/Paris') = 9 as ok")).ok;
  await digest(false);
  assert.equal((await forTrack(track)).length, monday9 ? 1 : 0);
});

test('un exploitant peut couper le récapitulatif pour lui seul', async () => {
  const { track, mgr } = await trackWithManager();
  const other = await newPilot('dg_other');
  await t.db.query('insert into track_admins (track_id, profile_id) values ($1, $2)', [track, other]);
  await t.device(other);
  await addViews(track, 1);
  await t.as(mgr);
  assert.equal((await one('select my_track_digest() as e')).e, true);
  await t.db.query('select set_my_track_digest(false)');
  assert.equal((await one('select my_track_digest() as e')).e, false);
  await digest();
  const sent = await forTrack(track);
  assert.deepEqual(sent.map((p) => p.to), [`ExponentPushToken[${other}]`]);
});

test('réglage réservé aux gérants de circuit', async () => {
  const pilot = await newPilot('dg_nope');
  await t.as(pilot);
  await assert.rejects(t.db.query('select my_track_digest()'), /Only the track admins/);
  await assert.rejects(t.db.query('select set_my_track_digest(false)'), /Only the track admins/);
});

test('un compte restreint ne reçoit rien', async () => {
  const { track, mgr } = await trackWithManager();
  await addViews(track, 1);
  await t.db.query("update profiles set suspended_until = now() + interval '1 day' where id = $1", [mgr]);
  assert.equal((await one('select is_restricted($1) as r', [mgr])).r, true);
  await digest();
  assert.equal((await forTrack(track)).length, 0);
});

test('un circuit masqué est ignoré', async () => {
  const { track } = await trackWithManager();
  await addViews(track, 1);
  await t.db.query('update tracks set hidden_at = now() where id = $1', [track]);
  await digest();
  assert.equal((await forTrack(track)).length, 0);
});
