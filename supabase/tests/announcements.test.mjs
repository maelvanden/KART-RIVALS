import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin, nord, anjou;
const HDF = 'Hauts-de-France';
const PDL = 'Pays de la Loire';

before(async () => {
  t = await createDb();
  admin = await t.pilot('ann_admin');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
  nord = await t.track('Karting du Nord');
  anjou = await t.track('Karting d’Anjou');
  await t.db.query("update tracks set postal_code = '59000' where id = $1", [nord]);
  await t.db.query("update tracks set postal_code = '49000' where id = $1", [anjou]);
});
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
let seq = 0;
/** Pilote de cette piste, avec appareil ; `promo` = choix de notification promotionnelle (null = sans réponse). */
const pilot = async (home, promo = null) => {
  const id = await t.pilot(`an${++seq}_${Math.random().toString(36).slice(2, 7)}`);
  await t.device(id);
  if (home) await t.db.query('update profiles set home_track_id = $2 where id = $1', [id, home]);
  if (promo !== null) await t.db.query('update profiles set promo_push = $2 where id = $1', [id, promo]);
  return id;
};
const publish = async (title, { days = 7, region = null, track = null, start = null, push = null } = {}) => {
  await t.as(admin);
  return (await one('select admin_publish_announcement($1, $2, null, $3, $4, $5, $6, $7) as id', [title, 'Contenu', days, region, track, start, push])).id;
};
/** Annonces que ce pilote peut lire (la règle d'accès s'applique : rôle « authenticated »). */
async function visibleTo(pilotId) {
  await t.as(pilotId);
  await t.db.query('set role authenticated');
  try {
    return (await t.db.query('select id from announcements')).rows.map((r) => r.id);
  } finally {
    await t.db.query('reset role');
  }
}
const received = async (p) => (await t.pushes()).filter((m) => m.to === `ExponentPushToken[${p}]`);

test('publier : réservé aux admins, durée de 1 à 60 jours, région ou circuit mais pas les deux', async () => {
  const p = await pilot(null);
  await t.as(p);
  await assert.rejects(t.db.query("select admin_publish_announcement('Titre', 'Corps')"), /Only app admins/);
  await t.as(admin);
  await assert.rejects(t.db.query("select admin_publish_announcement('Titre', 'Corps', null, 0)"), /Invalid duration/);
  await assert.rejects(t.db.query("select admin_publish_announcement('Titre', 'Corps', null, 61)"), /Invalid duration/);
  await assert.rejects(t.db.query('select admin_publish_announcement($1, $2, null, 7, $3, $4)', ['Titre', 'Corps', HDF, nord]), /region or a track/);
  await assert.rejects(t.db.query("select admin_publish_announcement('Titre', 'Corps', null, 7, null, '99999999-9999-4999-8999-999999999999')"), /Track not found/);
  await assert.rejects(t.db.query("select admin_publish_announcement('Titre', 'Corps', null, 7, null, null, null, 'spam')"), /Invalid push kind/);
  await assert.rejects(t.db.query("select admin_publish_announcement('Titre', 'Corps', null, 7, 'Atlantide')"));
  await assert.rejects(t.db.query("select admin_publish_announcement('Titre', 'Corps', null, 7, null, null, now() + interval '61 days')"), /within the next 60 days/);
  await assert.rejects(t.db.query("select admin_publish_announcement('ab', 'Corps')"));
});

test('publier : tracé au journal avec la région ; la durée part de la date de début', async () => {
  const id = await publish('Ouverture du Nord', { region: HDF, days: 3 });
  const a = await one('select starts_at, ends_at, region from announcements where id = $1', [id]);
  assert.equal(a.region, HDF);
  assert.equal(Math.round((new Date(a.ends_at) - new Date(a.starts_at)) / 86400000), 3);
  const log = await one("select details from admin_actions where action = 'announcement' order by id desc limit 1");
  assert.deepEqual([log.details.title, log.details.region], ['Ouverture du Nord', HDF]);
});

test('une annonce nationale est lue par tous, une annonce régionale seulement par sa région', async () => {
  const national = await publish('Pour tout le monde');
  const regional = await publish('Pour le Nord', { region: HDF });
  const north = await pilot(nord);
  const west = await pilot(anjou);
  const nowhere = await pilot(null);
  const forNorth = await visibleTo(north);
  assert.ok(forNorth.includes(national) && forNorth.includes(regional));
  const forWest = await visibleTo(west);
  assert.ok(forWest.includes(national) && !forWest.includes(regional));
  const forNowhere = await visibleTo(nowhere);
  assert.ok(forNowhere.includes(national) && !forNowhere.includes(regional));
});

test('une annonce de circuit n’est lue que par les pilotes de ce circuit', async () => {
  const id = await publish('Soirée Anjou', { track: anjou });
  const local = await pilot(anjou);
  const other = await pilot(nord);
  assert.ok((await visibleTo(local)).includes(id));
  assert.ok(!(await visibleTo(other)).includes(id));
  // Un pilote qui a joué un défi sur ce circuit en fait aussi partie.
  const visitor = await pilot(null);
  const rival = await pilot(null);
  await t.db.query("insert into challenges (challenger_id, opponent_id, track_id) values ($1, $2, $3)", [visitor, rival, anjou]);
  assert.ok((await visibleTo(visitor)).includes(id));
});

test('annonce programmée, expirée ou archivée : invisible pour les pilotes, visible pour les admins', async () => {
  const future = await publish('Demain', { start: new Date(Date.now() + 2 * 86400000).toISOString() });
  const expired = await publish('Hier');
  await t.db.query("update announcements set starts_at = now() - interval '3 days', ends_at = now() - interval '1 day' where id = $1", [expired]);
  const archived = await publish('Retirée');
  await t.as(admin);
  await t.db.query('select admin_archive_announcement($1)', [archived]);
  const live = await publish('En cours');
  const p = await pilot(null);
  const seen = await visibleTo(p);
  assert.ok(seen.includes(live));
  for (const id of [future, expired, archived]) assert.ok(!seen.includes(id), id);
  const adminSees = await visibleTo(admin);
  for (const id of [future, expired, archived, live]) assert.ok(adminSees.includes(id));
});

test('archiver : réservé aux admins, idempotent', async () => {
  const id = await publish('À archiver');
  const p = await pilot(null);
  await t.as(p);
  await assert.rejects(t.db.query('select admin_archive_announcement($1)', [id]), /Only app admins/);
  await t.as(admin);
  await t.db.query('select admin_archive_announcement($1)', [id]);
  const first = (await one('select archived_at from announcements where id = $1', [id])).archived_at;
  await t.db.query('select admin_archive_announcement($1)', [id]);
  assert.equal((await one('select archived_at from announcements where id = $1', [id])).archived_at.getTime(), first.getTime());
});

test('push « important » : tous les pilotes visés, promo ou pas, sauf bannis, démos et auteur', async () => {
  const optedIn = await pilot(nord, true);
  const optedOut = await pilot(nord, false);
  const silent = await pilot(nord, null);
  const banned = await pilot(nord);
  await t.db.query('update profiles set banned_at = now() where id = $1', [banned]);
  const demo = await pilot(nord);
  await t.db.query('update profiles set is_demo = true where id = $1', [demo]);
  await t.device(admin);
  await t.clearPushes();
  await publish('Maintenance ce soir', { push: 'important' });
  for (const p of [optedIn, optedOut, silent]) assert.equal((await received(p)).length, 1);
  assert.equal((await received(banned)).length, 0);
  assert.equal((await received(demo)).length, 0);
  assert.equal((await received(admin)).length, 0); // l'auteur n'est jamais notifié
  const [m] = await received(optedIn);
  assert.equal(m.title, '📣 Maintenance ce soir');
});

test('push « promo » : seulement les pilotes qui ont accepté les notifications promotionnelles', async () => {
  const yes = await pilot(null, true);
  const no = await pilot(null, false);
  const unanswered = await pilot(null, null);
  await t.clearPushes();
  await publish('-20 % ce week-end', { push: 'promo' });
  assert.equal((await received(yes)).length, 1);
  assert.equal((await received(yes))[0].title, '🏷️ -20 % ce week-end');
  assert.equal((await received(no)).length, 0);
  assert.equal((await received(unanswered)).length, 0);
});

test('push ciblé : région ou circuit seulement', async () => {
  const north = await pilot(nord, true);
  const west = await pilot(anjou, true);
  await t.clearPushes();
  await publish('Info Nord', { push: 'important', region: HDF });
  assert.equal((await received(north)).length, 1);
  assert.equal((await received(west)).length, 0);
  await t.clearPushes();
  await publish('Info circuit Anjou', { push: 'important', track: anjou });
  assert.equal((await received(west)).length, 1);
  assert.equal((await received(north)).length, 0);
});

test('une annonce sans notification n’en envoie aucune', async () => {
  const p = await pilot(null, true);
  await t.clearPushes();
  await publish('Simple bandeau');
  assert.equal((await received(p)).length, 0);
});

test('annonce programmée : la notification attend l’heure, part une fois, puis plus jamais', async () => {
  const p = await pilot(null, true);
  await t.clearPushes();
  const id = await publish('Ce soir', { push: 'important', start: new Date(Date.now() + 86400000).toISOString() });
  assert.equal((await received(p)).length, 0);
  assert.equal((await one('select pushed_at from announcements where id = $1', [id])).pushed_at, null);
  await t.db.query("update announcements set starts_at = now() - interval '1 minute', ends_at = now() + interval '1 day' where id = $1", [id]);
  await t.db.query('select push_due_announcements()');
  assert.equal((await received(p)).length, 1);
  assert.notEqual((await one('select pushed_at from announcements where id = $1', [id])).pushed_at, null);
  await t.db.query('select push_due_announcements()');
  assert.equal((await received(p)).length, 1);
});

test('choix de notification promotionnelle : enregistré avec sa date, jamais activé par défaut', async () => {
  const p = await t.pilot(`an_consent_${Math.random().toString(36).slice(2, 6)}`);
  const row = await t.profile(p);
  assert.equal(row.promo_push, null);
  await t.as(p);
  await t.db.query('select set_promo_push(true)');
  const on = await t.profile(p);
  assert.equal(on.promo_push, true);
  assert.notEqual(on.promo_push_at, null);
  await t.db.query('select set_promo_push(false)');
  assert.equal((await t.profile(p)).promo_push, false);
});

test('audience : nombre de pilotes par région, bannis exclus ; réservée aux admins', async () => {
  await t.as(admin);
  const base = Object.fromEntries((await t.db.query('select region, pilots from admin_announcement_audience()')).rows.map((r) => [r.region ?? 'none', r.pilots]));
  await pilot(nord);
  await pilot(nord);
  const gone = await pilot(nord);
  await t.db.query('update profiles set banned_at = now() where id = $1', [gone]);
  const after = Object.fromEntries((await t.db.query('select region, pilots from admin_announcement_audience()')).rows.map((r) => [r.region ?? 'none', r.pilots]));
  assert.equal(after[HDF] - (base[HDF] ?? 0), 2);
  const p = await pilot(null);
  await t.as(p);
  await assert.rejects(t.db.query('select * from admin_announcement_audience()'), /Only app admins/);
});

test('région d’un pilote : celle de son circuit favori, rien sans circuit ni position', async () => {
  const north = await pilot(nord);
  const west = await pilot(anjou);
  const none = await pilot(null);
  const region = async (p) => { await t.as(p); return (await one('select my_region() as r')).r; };
  assert.equal(await region(north), HDF);
  assert.equal(await region(west), PDL);
  assert.equal(await region(none), null);
});
