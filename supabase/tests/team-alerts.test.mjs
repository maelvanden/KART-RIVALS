import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin, mod;
before(async () => {
  t = await createDb();
  admin = await t.pilot('ta_admin');
  mod = await t.pilot('ta_mod');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
  await t.db.query('insert into app_moderators (profile_id) values ($1)', [mod]);
  await t.device(admin);
  await t.device(mod);
});
after(async () => { await t.db.close(); });

// team_queue_watch compte tout en base : chaque test repart d'une file vide.
beforeEach(async () => {
  for (const tbl of ['reports', 'time_attack_sessions', 'track_corrections', 'track_admin_requests', 'team_alert_log']) {
    await t.db.query(`delete from ${tbl}`);
  }
  await t.db.query("delete from conversations where kind = 'support'");
  await t.db.query('delete from tournaments');
  await t.db.query('delete from matches');
  await t.db.query('delete from races');
  await t.db.query('delete from team_alert_prefs');
  await t.db.query('update profiles set suspended_until = null, banned_at = null where id in ($1, $2)', [admin, mod]);
  await t.clearPushes();
});

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);
const watch = async (force = true) => { await t.db.query('select team_queue_watch($1)', [force]); };
const queuePushes = async () => (await t.pushes()).filter((p) => p.url === '/admin/queue');
const toAdmin = async () => (await queuePushes()).filter((p) => p.to === `ExponentPushToken[${admin}]`);
const toMod = async () => (await queuePushes()).filter((p) => p.to === `ExponentPushToken[${mod}]`);

async function staleReport(daysAgo = 3) {
  const reporter = await newPilot('ta_rep');
  const target = await newPilot('ta_tgt');
  await t.as(reporter);
  await t.db.query("select report($1, 'spam'::report_reason)", [target]);
  await t.db.query("update reports set created_at = now() - make_interval(days => $1)", [daysAgo]);
  await t.clearPushes();
  await t.db.query('delete from team_alert_log');
  return { reporter, target };
}

test('file vide : aucune notification', async () => {
  await watch();
  assert.equal((await queuePushes()).length, 0);
});

test('un signalement ouvert depuis plus de 48 h : admins et modérateurs sont prévenus', async () => {
  await staleReport();
  await watch();
  const [a] = await toAdmin();
  const [m] = await toMod();
  assert.equal(a.title, '⏰ 1 élément en retard');
  assert.equal(a.body, '1 signalement en attente depuis plus de 48 h.');
  assert.equal(m.title, '⏰ 1 élément en retard');
  assert.equal(m.body, '1 signalement en attente depuis plus de 48 h.');
});

test('moins de 48 h ou déjà traité : rien', async () => {
  await staleReport(1);
  await watch();
  assert.equal((await queuePushes()).length, 0);
  await t.db.query("update reports set created_at = now() - interval '5 days', status = 'reviewed'");
  await watch();
  assert.equal((await queuePushes()).length, 0);
});

test('pluriel et message au support sans réponse de l’équipe', async () => {
  await staleReport();
  await staleReport();
  const p = await newPilot('ta_sup');
  await t.as(p);
  const conv = (await one('select get_support_conversation() as id')).id;
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'Aidez-moi')", [conv, p]);
  await t.db.query("update conversations set last_message_at = now() - interval '3 days' where id = $1", [conv]);
  await watch();
  const [a] = await toAdmin();
  assert.equal(a.title, '⏰ 3 éléments en retard');
  assert.equal(a.body, '2 signalements, 1 message au support en attente depuis plus de 48 h.');
});

test('un message au support déjà lu par l’équipe n’est pas en retard', async () => {
  const p = await newPilot('ta_supread');
  await t.as(p);
  const conv = (await one('select get_support_conversation() as id')).id;
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'Aidez-moi')", [conv, p]);
  await t.db.query("update conversations set last_message_at = now() - interval '3 days', staff_read_at = now() where id = $1", [conv]);
  await watch();
  assert.equal((await queuePushes()).length, 0);
});

test('ticket Time Attack à vérifier, remontée circuit et demande de karting : réservés aux admins', async () => {
  const track = await t.track();
  const p = await newPilot('ta_tk');
  await t.db.query("insert into time_attack_sessions (pilot_id, track_id, status, review_requested_at) values ($1, $2, 'pending_review', now() - interval '3 days')", [p, track]);
  await t.db.query("insert into track_corrections (track_id, kind, message, created_at) values ($1, 'hours', 'x', now() - interval '3 days')", [track]);
  await t.db.query("insert into track_admin_requests (track_id, profile_id, created_at) values ($1, $2, now() - interval '3 days')", [track, p]);
  await watch();
  const [a] = await toAdmin();
  assert.equal(a.title, '⏰ 3 éléments en retard');
  assert.equal(a.body, '1 ticket à vérifier, 1 remontée, 1 demande de karting en attente depuis plus de 48 h.');
  assert.equal((await toMod()).length, 0, 'un modérateur ne voit que signalements et support');
});

async function awaitingMatch() {
  const track = await t.track();
  const a = await newPilot('ta_ma');
  const b = await newPilot('ta_mb');
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(a);
  const { id } = await one('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]);
  return { id, a, b };
}

test('résultat en attente de confirmation : en retard seulement après 3 jours', async () => {
  const { id } = await awaitingMatch();
  await t.db.query("update matches set created_at = now() - interval '2 days 12 hours' where id = $1", [id]);
  await watch();
  assert.equal((await queuePushes()).length, 0);
  await t.db.query("update matches set created_at = now() - interval '4 days' where id = $1", [id]);
  await watch();
  const [a] = await toAdmin();
  assert.equal(a.body, '1 litige en attente depuis plus de 48 h.');
  assert.equal((await toMod()).length, 0);
});

test('résultat contesté : en retard dès 48 h', async () => {
  const { id, b } = await awaitingMatch();
  await t.as(b);
  await t.db.query("select * from dispute_match($1, 'faux')", [id]);
  await t.db.query("update matches set created_at = now() - interval '2 days 12 hours' where id = $1", [id]);
  await t.clearPushes();
  await watch();
  assert.equal((await toAdmin())[0].body, '1 litige en attente depuis plus de 48 h.');
});

test('tournoi dont un duel est bloqué', async () => {
  const track = await t.track();
  const pilots = [];
  for (let i = 0; i < 4; i++) pilots.push(await newPilot(`ta_tn${i}`));
  await t.as(pilots[0]);
  const { id } = await one("select create_tournament($1, 'Coupe bloquée', 4) as id", [track]);
  for (const p of pilots.slice(1)) {
    await t.as(p);
    await t.db.query('select join_tournament($1)', [id]);
  }
  // Le tableau se lance seul quand il est complet.
  assert.equal((await one('select status from tournaments where id = $1', [id])).status, 'running');
  await t.clearPushes();
  await watch();
  assert.equal((await queuePushes()).length, 0, 'duels dans les temps');
  await t.db.query("update tournament_matches set deadline_at = now() - interval '5 days' where tournament_id = $1 and decided_at is null", [id]);
  await watch();
  assert.equal((await toAdmin())[0].body, '1 tournoi bloqué en attente depuis plus de 48 h.');
});

test('un modérateur reçoit signalements et support, pas le reste ; l’admin reçoit tout', async () => {
  await staleReport();
  const track = await t.track();
  await t.db.query("insert into track_corrections (track_id, kind, message, created_at) values ($1, 'info', 'x', now() - interval '3 days')", [track]);
  await watch();
  assert.equal((await toMod())[0].body, '1 signalement en attente depuis plus de 48 h.');
  assert.equal((await toAdmin())[0].body, '1 signalement, 1 remontée en attente depuis plus de 48 h.');
});

test('hors 9 h (Paris), rien ne part sans p_force', async () => {
  await staleReport();
  const nine = (await one("select extract(hour from now() at time zone 'Europe/Paris') = 9 as ok")).ok;
  await watch(false);
  assert.equal((await toAdmin()).length, nine ? 1 : 0);
});

test('chacun peut couper ces alertes pour lui seul ; réservé à l’équipe', async () => {
  const pilot = await newPilot('ta_plain');
  await t.as(pilot);
  await assert.rejects(t.db.query('select my_team_alerts()'), /./);
  await assert.rejects(t.db.query('select set_my_team_alerts(false)'), /./);
  await t.as(mod);
  assert.equal((await one('select my_team_alerts() as e')).e, true);
  await t.db.query('select set_my_team_alerts(false)');
  assert.equal((await one('select my_team_alerts() as e')).e, false);
  await staleReport();
  await watch();
  assert.equal((await toMod()).length, 0);
  assert.equal((await toAdmin()).length, 1);
});

test('un compte suspendu ou banni ne reçoit rien', async () => {
  await staleReport();
  await t.db.query("update profiles set suspended_until = now() + interval '1 day' where id = $1", [mod]);
  await t.db.query('update profiles set banned_at = now() where id = $1', [admin]);
  await watch();
  assert.equal((await queuePushes()).length, 0);
});

// ---------- Signalement grave ----------
async function report(target, reason, reporter) {
  const r = reporter ?? (await newPilot('ta_r'));
  await t.as(r);
  await t.db.query('select report($1, $2::report_reason)', [target, reason]);
}
const serious = async () => (await t.pushes()).filter((p) => p.url === '/admin/reports');

test('harcèlement ou contenu inapproprié : alerte immédiate à l’équipe', async () => {
  const target = await newPilot('ta_t1');
  await report(target, 'harassment');
  const pushes = await serious();
  assert.equal(pushes.length, 2, 'un admin et un modérateur');
  assert.equal(pushes[0].title, '🚨 Signalement · harcèlement ou insultes');
  assert.match(pushes[0].body, /est signalé\.$/);
  const t2 = await newPilot('ta_t2');
  await report(t2, 'inappropriate');
  assert.ok((await serious()).some((p) => p.title === '🚨 Signalement · contenu inapproprié'));
});

test('un motif léger ne déclenche rien tant qu’il y a moins de 3 signalements ouverts', async () => {
  const target = await newPilot('ta_t3');
  await report(target, 'spam');
  await report(target, 'cheating');
  assert.equal((await serious()).length, 0);
  await report(target, 'other');
  const pushes = await serious();
  assert.equal(pushes.length, 2);
  assert.equal(pushes[0].title, '🚨 Signalement · autre motif');
  assert.match(pushes[0].body, /\(3 signalements ouverts\)/);
});

test('au plus une alerte par pilote visé et par tranche de 6 h', async () => {
  const target = await newPilot('ta_t4');
  await report(target, 'harassment');
  await report(target, 'harassment');
  assert.equal((await serious()).length, 2, 'un seul envoi (2 destinataires)');
  await t.db.query('delete from team_alert_log');
  await report(target, 'harassment');
  assert.equal((await serious()).length, 4);
  // Un autre pilote visé a sa propre alerte.
  await report(await newPilot('ta_t5'), 'harassment');
  assert.equal((await serious()).length, 6);
});

test('la tranche de 6 h : une alerte de la tranche précédente ne bloque pas la suivante', async () => {
  const bucket = async () => Number((await one('select floor(extract(epoch from now()) / 21600)::bigint as b')).b);
  const target = await newPilot('ta_t7');
  await t.db.query('insert into team_alert_log (key) values ($1)', [`report:${target}:${(await bucket()) - 1}`]);
  await report(target, 'harassment');
  assert.equal((await serious()).length, 2, 'tranche précédente : alerte envoyée');
  const other = await newPilot('ta_t8');
  await t.db.query('insert into team_alert_log (key) values ($1)', [`report:${other}:${await bucket()}`]);
  await report(other, 'harassment');
  assert.equal((await serious()).length, 2, 'tranche courante déjà alertée : rien de plus');
});
