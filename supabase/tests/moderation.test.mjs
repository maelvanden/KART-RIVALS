import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin;
before(async () => {
  t = await createDb();
  admin = await t.pilot('mod_admin');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
});
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);
const profile = (id) => t.profile(id);
let n = 0;

/** Canal d'écurie avec ces pilotes, et un message de `author`. */
async function chatWith(author, others) {
  await t.as(author);
  const k = n++;
  const { id: teamId } = await one('select create_team($1, $2) as id', [`Mod ${k}`, `M${String(k).padStart(2, '0')}`]);
  const conv = (await one("select id from conversations where team_id = $1", [teamId])).id;
  for (const o of others) await t.db.query('insert into conversation_members (conversation_id, profile_id) values ($1, $2)', [conv, o]);
  const msg = (await one('insert into messages (conversation_id, sender_id, body) values ($1, $2, $3) returning id', [conv, author, 'message grossier'])).id;
  return { conv, msg };
}

// ---------- Blocages ----------
test('bloquer : relation de coéquipier supprimée, invitations d’écurie annulées, blocage dans les deux sens', async () => {
  const a = await newPilot('bl_a');
  const b = await newPilot('bl_b');
  await t.as(a);
  const req = await one('select * from send_friend_request($1)', [b]);
  await t.as(b);
  await t.db.query('select * from respond_friend_request($1, true)', [req.id]);
  await t.db.query('select block_pilot($1)', [a]);
  assert.equal((await one('select count(*)::int as n from friendships where requester_id in ($1, $2) and addressee_id in ($1, $2)', [a, b])).n, 0);
  assert.equal((await one('select is_blocked_between($1, $2) as r', [a, b])).r, true);
  assert.equal((await one('select is_blocked_between($1, $2) as r', [b, a])).r, true);
});

test('un pilote bloqué ne peut plus demander en coéquipier, ni ouvrir de Radio 1v1', async () => {
  const a = await newPilot('bl_req_a');
  const b = await newPilot('bl_req_b');
  await t.as(a);
  await t.db.query('select block_pilot($1)', [b]);
  await t.as(b);
  await assert.rejects(t.db.query('select send_friend_request($1)', [a]), /Pilot unavailable/);
  await assert.rejects(t.db.query('select get_direct_conversation($1)', [a]), /Pilot unavailable/);
  await t.as(a);
  await assert.rejects(t.db.query('select send_friend_request($1)', [b]), /Pilot unavailable/);
});

test('bloquer est idempotent, débloquer rétablit la relation, on ne se bloque pas soi-même', async () => {
  const a = await newPilot('bl_idem_a');
  const b = await newPilot('bl_idem_b');
  await t.as(a);
  await t.db.query('select block_pilot($1)', [b]);
  await t.db.query('select block_pilot($1)', [b]);
  assert.equal((await one('select count(*)::int as n from blocks where blocker_id = $1', [a])).n, 1);
  await assert.rejects(t.db.query('select block_pilot($1)', [a]), /cannot block yourself/);
  await t.db.query('select unblock_pilot($1)', [b]);
  assert.equal((await one('select is_blocked_between($1, $2) as r', [a, b])).r, false);
  await t.as(b);
  assert.ok((await one('select * from send_friend_request($1)', [a])).id);
});

test('une invitation d’écurie en attente entre deux pilotes tombe au blocage, puis est refusée', async () => {
  const principal = await newPilot('bl_tp');
  const pilot = await newPilot('bl_inv');
  await t.as(principal);
  await t.db.query("select create_team('Bloc', 'BLK')");
  const inv = await one('select * from invite_to_team($1)', [pilot]);
  await t.as(pilot);
  await t.db.query('select block_pilot($1)', [principal]);
  assert.equal((await one('select status::text from team_invites where id = $1', [inv.id])).status, 'declined');
  await t.as(principal);
  await assert.rejects(t.db.query('select * from invite_to_team($1)', [pilot]), /Pilot unavailable/);
});

// ---------- Signalements ----------
test('signaler un pilote : enregistré une seule fois, pas soi-même, pilote inconnu refusé', async () => {
  const a = await newPilot('rp_a');
  const b = await newPilot('rp_b');
  await t.as(a);
  await t.db.query("select report($1, 'harassment', 'insultes')", [b]);
  await t.db.query("select report($1, 'harassment', 'insultes')", [b]);
  assert.equal((await one('select count(*)::int as n from reports where reporter_id = $1', [a])).n, 1);
  await assert.rejects(t.db.query("select report($1, 'spam')", [a]), /cannot report yourself/);
  await assert.rejects(t.db.query("select report('99999999-9999-4999-8999-999999999999', 'spam')"), /Pilot not found/);
});

test('signaler un message : il faut être dans la conversation et le message doit venir du pilote signalé', async () => {
  const author = await newPilot('rp_author');
  const witness = await newPilot('rp_witness');
  const outsider = await newPilot('rp_outsider');
  const { msg } = await chatWith(author, [witness]);
  await t.as(outsider);
  await assert.rejects(t.db.query("select report($1, 'harassment', null, $2)", [author, msg]), /Message not found/);
  await t.as(witness);
  await assert.rejects(t.db.query("select report($1, 'harassment', null, $2)", [outsider, msg]), /Message not found/);
  await t.db.query("select report($1, 'harassment', null, $2)", [author, msg]);
  assert.equal((await one('select hidden_at from messages where id = $1', [msg])).hidden_at, null);
});

test('un message signalé par 3 pilotes différents est masqué pour tous', async () => {
  const author = await newPilot('rp3_author');
  const reporters = [await newPilot('rp3_a'), await newPilot('rp3_b'), await newPilot('rp3_c')];
  const { msg } = await chatWith(author, reporters);
  for (const [i, r] of reporters.entries()) {
    await t.as(r);
    await t.db.query("select report($1, 'inappropriate', null, $2)", [author, msg]);
    const hidden = (await one('select hidden_at from messages where id = $1', [msg])).hidden_at;
    assert.equal(hidden !== null, i === 2, `après ${i + 1} signalement(s)`);
  }
});

test('20 signalements par jour au maximum', async () => {
  const reporter = await newPilot('rp_flood');
  await t.as(reporter);
  for (let i = 0; i < 20; i++) await t.db.query("select report($1, 'spam')", [await newPilot('rp_t')]);
  await assert.rejects(t.db.query("select report($1, 'spam')", [await newPilot('rp_t_over')]), /Too many reports/);
});

// ---------- Sanctions ----------
test('suspension : durée de 1 à 365 jours, statut visible par le pilote, levée possible', async () => {
  const p = await newPilot('sn_susp');
  await t.as(admin);
  await assert.rejects(t.db.query("select admin_moderate_pilot($1, 'suspend', 0, 'x')", [p]), /Invalid suspension length/);
  await assert.rejects(t.db.query("select admin_moderate_pilot($1, 'suspend', 400, 'x')", [p]), /Invalid suspension length/);
  await t.db.query("select admin_moderate_pilot($1, 'suspend', 7, 'insultes')", [p]);
  assert.equal((await one('select is_restricted($1) as r', [p])).r, true);
  await t.as(p);
  const status = (await one('select my_account_status() as s')).s;
  assert.equal(status.reason, 'insultes');
  assert.ok(status.suspended_until);
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'unsuspend')", [p]);
  assert.equal((await one('select is_restricted($1) as r', [p])).r, false);
});

test('un compte suspendu ne peut plus créer de défi, de session ni d’écurie', async () => {
  const p = await newPilot('sn_frozen');
  const other = await newPilot('sn_other');
  const track = await t.track();
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'suspend', 3, 'test')", [p]);
  await t.as(p);
  await assert.rejects(t.db.query("select create_open_session($1, now() + interval '2 hours', 4)", [track]), /Account suspended/);
  await assert.rejects(t.db.query("insert into challenges (opponent_id, track_id) values ($1, $2)", [other, track]), /Account suspended/);
  await assert.rejects(t.db.query("select create_team('Gelée', 'GEL')"), /Account suspended/);
});

test('suspendu : ne peut plus écrire dans une conversation ordinaire', async () => {
  const p = await newPilot('sn_support');
  const { conv } = await chatWith(p, []);
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'suspend', 3, 'test')", [p]);
  await t.as(p);
  await assert.rejects(t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'coucou')", [conv, p]), /Account suspended/);
});

test('bannissement : retiré des classements et de la découverte, levable', async () => {
  const p = await newPilot('sn_ban');
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'ban', null, 'triche')", [p]);
  const row = await profile(p);
  assert.notEqual(row.banned_at, null);
  assert.equal(row.is_discoverable, false);
  assert.equal((await one('select count(*)::int as n from leaderboard_global where id = $1', [p])).n, 0);
  await t.db.query("select admin_moderate_pilot($1, 'unban')", [p]);
  assert.equal((await profile(p)).banned_at, null);
});

test('garde-fous : pas d’auto-sanction, pas de sanction d’un admin, action inconnue, réservé aux admins', async () => {
  const p = await newPilot('sn_guard');
  const peer = await newPilot('sn_peer');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [peer]);
  await t.as(admin);
  await assert.rejects(t.db.query("select admin_moderate_pilot($1, 'ban')", [admin]), /cannot sanction yourself/);
  await assert.rejects(t.db.query("select admin_moderate_pilot($1, 'ban')", [peer]), /Remove the admin role/);
  await assert.rejects(t.db.query("select admin_moderate_pilot($1, 'explode')", [p]), /Unknown action/);
  await t.as(p);
  await assert.rejects(t.db.query("select admin_moderate_pilot($1, 'ban')", [peer]), /Only app admins/);
});

test('chaque sanction est tracée dans le journal admin', async () => {
  const p = await newPilot('sn_log');
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'suspend', 2, 'spam')", [p]);
  const log = await one("select details from admin_actions where profile_id = $1 and action = 'suspend'", [p]);
  assert.deepEqual([log.details.days, log.details.reason], [2, 'spam']);
});

// ---------- Avertissements ----------
test('avertissements : numérotés, lus dans l’ordre, acquittés un par un', async () => {
  const p = await newPilot('wn_pilot');
  await t.as(admin);
  assert.equal((await one("select admin_warn_pilot($1, 'Premier rappel') as n", [p])).n, 1);
  assert.equal((await one("select admin_warn_pilot($1, 'Second rappel') as n", [p])).n, 2);
  await t.as(p);
  const first = (await one('select my_pending_warning() as w')).w;
  assert.deepEqual([first.number, first.message], [1, 'Premier rappel']);
  await t.db.query('select acknowledge_warning($1)', [first.id]);
  const second = (await one('select my_pending_warning() as w')).w;
  assert.deepEqual([second.number, second.message], [2, 'Second rappel']);
  await t.db.query('select acknowledge_warning($1)', [second.id]);
  assert.equal((await one('select my_pending_warning() as w')).w, null);
});

test('avertir : réservé aux admins, pas soi-même, pilote existant', async () => {
  const p = await newPilot('wn_guard');
  await t.as(p);
  await assert.rejects(t.db.query("select admin_warn_pilot($1, 'x')", [p]), /Only the Kart Rivals team/);
  await t.as(admin);
  await assert.rejects(t.db.query("select admin_warn_pilot($1, 'x')", [admin]), /cannot sanction yourself/);
  await assert.rejects(t.db.query("select admin_warn_pilot('99999999-9999-4999-8999-999999999999', 'x')"), /Pilot not found/);
});

test('un pilote ne peut pas acquitter l’avertissement d’un autre', async () => {
  const a = await newPilot('wn_a');
  const b = await newPilot('wn_b');
  await t.as(admin);
  await t.db.query("select admin_warn_pilot($1, 'Attention')", [a]);
  await t.as(a);
  const w = (await one('select my_pending_warning() as w')).w;
  await t.as(b);
  await t.db.query('select acknowledge_warning($1)', [w.id]);
  await t.as(a);
  assert.ok((await one('select my_pending_warning() as w')).w, 'toujours en attente pour son destinataire');
});

// ---------- Recours ----------
test('recours : sans sanction active ou trop court, refusé ; un seul recours par sanction', async () => {
  const p = await newPilot('ap_guard');
  await t.as(p);
  await assert.rejects(t.db.query("select submit_sanction_appeal('Je conteste cette décision')"), /No active sanction/);
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'suspend', 5, 'x')", [p]);
  await t.as(p);
  await assert.rejects(t.db.query("select submit_sanction_appeal('court')"), /too short/);
  await t.db.query("select submit_sanction_appeal('Je conteste cette décision')");
  await assert.rejects(t.db.query("select submit_sanction_appeal('Je conteste encore une fois')"), /already sent/);
  assert.equal((await one('select my_appeal() as a')).a.status, 'open');
});

test('recours accepté : la sanction est levée et le pilote est prévenu dans l’historique', async () => {
  const p = await newPilot('ap_lift');
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'ban', null, 'erreur')", [p]);
  await t.as(p);
  const id = (await one("select submit_sanction_appeal('Ce bannissement est une erreur') as id")).id;
  await t.as(admin);
  await t.db.query("select admin_resolve_appeal($1, 'lift', 'Désolé')", [id]);
  assert.equal((await profile(p)).banned_at, null);
  assert.equal((await one('select status from sanction_appeals where id = $1', [id])).status, 'accepted');
  await assert.rejects(t.db.query("select admin_resolve_appeal($1, 'lift')", [id]), /already handled/);
});

test('recours refusé : motif obligatoire, la sanction reste', async () => {
  const p = await newPilot('ap_reject');
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'suspend', 30, 'x')", [p]);
  await t.as(p);
  const id = (await one("select submit_sanction_appeal('Je demande une révision') as id")).id;
  await t.as(admin);
  await assert.rejects(t.db.query("select admin_resolve_appeal($1, 'reject')", [id]), /reason is required/);
  await t.db.query("select admin_resolve_appeal($1, 'reject', 'Faits confirmés')", [id]);
  assert.equal((await one('select is_restricted($1) as r', [p])).r, true);
  await t.as(p);
  assert.equal((await one('select my_appeal() as a')).a.status, 'rejected');
});

test('un recours déposé contre une ancienne sanction ne lève pas la nouvelle', async () => {
  const p = await newPilot('ap_stale');
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'suspend', 5, 'a')", [p]);
  await t.as(p);
  const id = (await one("select submit_sanction_appeal('Première contestation') as id")).id;
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'unsuspend')", [p]);
  await t.db.query("select admin_moderate_pilot($1, 'ban', null, 'b')", [p]); // nouvelle sanction, autre clé
  await assert.rejects(t.db.query("select admin_resolve_appeal($1, 'lift')", [id]), /older sanction/);
  assert.equal((await one('select is_restricted($1) as r', [p])).r, true);
});

// ---------- Contact avec l'équipe ----------
test('suspendu ou banni, un pilote peut encore écrire à l’équipe (conversation support) pour contester', async () => {
  const p = await newPilot('sn_sup_ok');
  await t.as(p);
  const conv = (await one('select get_support_conversation() as id')).id;
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'Bonjour')", [conv, p]);
  await t.as(admin);
  await t.db.query("select admin_moderate_pilot($1, 'ban', null, 'test')", [p]);
  await t.as(p);
  assert.equal((await one('select is_restricted($1) as r', [p])).r, true);
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'Je conteste mon bannissement')", [conv, p]);
  assert.equal((await one('select count(*)::int as n from messages where conversation_id = $1', [conv])).n, 2);
  // … mais pas dans une conversation ordinaire.
  const { conv: other } = await chatWith(await newPilot('sn_sup_oth'), []);
  await t.as(p);
  await assert.rejects(t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'x')", [other, p]), /Account suspended/);
});

test('la conversation support est unique par pilote et lisible par les admins', async () => {
  const p = await newPilot('sn_sup_one');
  await t.as(p);
  const first = (await one('select get_support_conversation() as id')).id;
  assert.equal((await one('select get_support_conversation() as id')).id, first);
  await t.as(admin);
  assert.equal((await one('select is_conversation_member($1) as r', [first])).r, true);
  const stranger = await newPilot('sn_sup_str');
  await t.as(stranger);
  assert.equal((await one('select is_conversation_member($1) as r', [first])).r, false);
});
