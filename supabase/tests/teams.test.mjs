import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
let n = 0;
const tag = () => { const k = n++; return String.fromCharCode(65 + (k % 26), 65 + (Math.floor(k / 26) % 26), 65 + (Math.floor(k / 676) % 26)); };

/** Écurie créée par un nouveau Team Principal. */
async function team(name = `Ecurie ${++n}`) {
  const principal = await t.pilot(`tp_${n}_${Math.random().toString(36).slice(2, 6)}`);
  await t.as(principal);
  const { id } = await one('select create_team($1, $2) as id', [name, tag()]);
  return { id, principal };
}
const role = async (pilot) => (await one('select role::text from team_members where profile_id = $1', [pilot]))?.role;
const members = async (id) => (await one('select count(*)::int as n from team_members where team_id = $1', [id])).n;

/** Un pilote rejoint l'écurie par invitation. */
async function recruit(tm, pilot) {
  await t.as(tm.principal);
  const inv = await one('select * from invite_to_team($1)', [pilot]);
  await t.as(pilot);
  await t.db.query('select respond_team_invite($1, true)', [inv.id]);
}
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);

test('création : le créateur devient Team Principal et un canal d’écurie est ouvert', async () => {
  const tm = await team();
  assert.equal(await role(tm.principal), 'team_principal');
  const conv = await one("select id from conversations where team_id = $1 and kind = 'team'", [tm.id]);
  assert.ok(conv);
  assert.equal((await one('select count(*)::int as n from conversation_members where conversation_id = $1', [conv.id])).n, 1);
});

test('création : nom et tag uniques (sans tenir compte de la casse), une seule écurie par pilote', async () => {
  const tm = await team('Les Foudres');
  const other = await newPilot('tm_dup');
  await t.as(other);
  await assert.rejects(t.db.query("select create_team('les foudres', 'ZZZ')"), /name already taken/);
  const taken = (await one('select tag from teams where id = $1', [tm.id])).tag;
  await assert.rejects(t.db.query('select create_team($1, $2)', ['Autre nom', taken.toLowerCase()]), /tag already taken/);
  await t.as(tm.principal);
  await assert.rejects(t.db.query("select create_team('Seconde écurie', 'QQQ')"), /already belong/);
});

test('invitation : acceptée → Pilote officiel dans l’écurie et dans le canal ; les autres invitations tombent', async () => {
  const tm = await team();
  const rival = await team();
  const pilot = await newPilot('tm_inv');
  await t.as(rival.principal);
  const other = await one('select * from invite_to_team($1)', [pilot]);
  await recruit(tm, pilot);
  assert.equal(await role(pilot), 'pilote_officiel');
  const inChat = await one(`select count(*)::int as n from conversation_members cm join conversations c on c.id = cm.conversation_id
                            where c.team_id = $1 and cm.profile_id = $2`, [tm.id, pilot]);
  assert.equal(inChat.n, 1);
  assert.equal((await one('select status::text from team_invites where id = $1', [other.id])).status, 'declined');
});

test('invitation : seul le staff recrute, pas deux fois la même, pas un pilote déjà en écurie', async () => {
  const tm = await team();
  const pilot = await newPilot('tm_inv2');
  const member = await newPilot('tm_member');
  await recruit(tm, member);
  await t.as(member);
  await assert.rejects(t.db.query('select * from invite_to_team($1)', [pilot]), /Only the team staff/);
  await t.as(tm.principal);
  const first = await one('select * from invite_to_team($1)', [pilot]);
  const again = await one('select * from invite_to_team($1)', [pilot]);
  assert.equal(first.id, again.id);
  await assert.rejects(t.db.query('select * from invite_to_team($1)', [member]), /already belongs/);
});

test('une écurie compte 12 pilotes au maximum', async () => {
  const tm = await team();
  for (let i = 0; i < 11; i++) await recruit(tm, await newPilot('tm_fill'));
  assert.equal(await members(tm.id), 12);
  await t.as(tm.principal);
  await assert.rejects(t.db.query('select * from invite_to_team($1)', [await newPilot('tm_over')]), /Team is full/);
});

test('refuser une invitation ne rejoint pas l’écurie ; une invitation d’un autre pilote est introuvable', async () => {
  const tm = await team();
  const pilot = await newPilot('tm_refuse');
  const stranger = await newPilot('tm_stranger');
  await t.as(tm.principal);
  const inv = await one('select * from invite_to_team($1)', [pilot]);
  await t.as(stranger);
  await assert.rejects(t.db.query('select respond_team_invite($1, true)', [inv.id]), /No pending invitation/);
  await t.as(pilot);
  await t.db.query('select respond_team_invite($1, false)', [inv.id]);
  assert.equal(await role(pilot), undefined);
});

test('rôles : le Team Principal nomme un Directeur Sportif ; personne d’autre', async () => {
  const tm = await team();
  const ds = await newPilot('tm_ds');
  const pilot = await newPilot('tm_pilot');
  await recruit(tm, ds);
  await recruit(tm, pilot);
  await t.as(tm.principal);
  await t.db.query("select set_team_member_role($1, 'directeur_sportif')", [ds]);
  assert.equal(await role(ds), 'directeur_sportif');
  await assert.rejects(t.db.query("select set_team_member_role($1, 'team_principal')", [ds]), /Invalid role/);
  await assert.rejects(t.db.query("select set_team_member_role($1, 'directeur_sportif')", [tm.principal]), /Invalid role/);
  await t.as(ds);
  await assert.rejects(t.db.query("select set_team_member_role($1, 'directeur_sportif')", [pilot]), /Only the Team Principal/);
});

test('un Directeur Sportif recrute et libère les Pilotes officiels, mais pas le staff', async () => {
  const tm = await team();
  const ds = await newPilot('tm_ds2');
  const pilot = await newPilot('tm_off');
  await recruit(tm, ds);
  await recruit(tm, pilot);
  await t.as(tm.principal);
  await t.db.query("select set_team_member_role($1, 'directeur_sportif')", [ds]);
  await t.as(ds);
  const recruit2 = await newPilot('tm_by_ds');
  assert.ok((await one('select * from invite_to_team($1)', [recruit2])).id);
  await assert.rejects(t.db.query('select kick_team_member($1)', [tm.principal]), /Only the Team Principal can release staff/);
  await t.db.query('select kick_team_member($1)', [pilot]);
  assert.equal(await role(pilot), undefined);
  const stillInChat = await one(`select count(*)::int as n from conversation_members cm join conversations c on c.id = cm.conversation_id
                                 where c.team_id = $1 and cm.profile_id = $2`, [tm.id, pilot]);
  assert.equal(stillInChat.n, 0);
});

test('un pilote ordinaire ne peut libérer personne ; on ne se libère pas soi-même', async () => {
  const tm = await team();
  const a = await newPilot('tm_a');
  const b = await newPilot('tm_b');
  await recruit(tm, a);
  await recruit(tm, b);
  await t.as(a);
  await assert.rejects(t.db.query('select kick_team_member($1)', [b]), /Only the team staff/);
  await t.as(tm.principal);
  await assert.rejects(t.db.query('select kick_team_member($1)', [tm.principal]), /Only the team staff/);
});

test('quitter : le Team Principal passe la main au Directeur Sportif, sinon au plus ancien', async () => {
  const tm = await team();
  const oldest = await newPilot('tm_old');
  const ds = await newPilot('tm_ds3');
  await recruit(tm, oldest);
  await recruit(tm, ds);
  await t.as(tm.principal);
  await t.db.query("select set_team_member_role($1, 'directeur_sportif')", [ds]);
  await t.db.query('select leave_team()');
  assert.equal(await role(ds), 'team_principal');
  assert.equal(await role(oldest), 'pilote_officiel');

  const tm2 = await team();
  const first = await newPilot('tm_first');
  const second = await newPilot('tm_second');
  await recruit(tm2, first);
  await recruit(tm2, second);
  await t.as(tm2.principal);
  await t.db.query('select leave_team()');
  assert.equal(await role(first), 'team_principal');
});

test('le dernier pilote qui quitte ferme l’écurie', async () => {
  const tm = await team();
  await t.as(tm.principal);
  await t.db.query('select leave_team()');
  assert.equal((await one('select count(*)::int as n from teams where id = $1', [tm.id])).n, 0);
  await assert.rejects(t.db.query('select leave_team()'), /do not belong/);
});

test('recrutement ouvert : seul le Team Principal ouvre, on postule sans écurie, 3 candidatures max', async () => {
  const tm = await team();
  const applicant = await newPilot('tm_app');
  await t.as(applicant);
  await assert.rejects(t.db.query('select apply_to_team($1)', [tm.id]), /not recruiting/);
  await assert.rejects(t.db.query("select set_team_recruiting(true, 'Venez')"), /Only the Team Principal/);
  await t.as(tm.principal);
  await t.db.query("select set_team_recruiting(true, 'Venez')");
  await t.as(applicant);
  await t.db.query("select apply_to_team($1, 'Bonjour')", [tm.id]);
  await assert.rejects(t.db.query('select apply_to_team($1)', [tm.id]), /already sent/);

  const busy = await newPilot('tm_busy');
  const teams3 = [await team(), await team(), await team(), await team()];
  for (const x of teams3) { await t.as(x.principal); await t.db.query('select set_team_recruiting(true)'); }
  await t.as(busy);
  for (const x of teams3.slice(0, 3)) await t.db.query('select apply_to_team($1)', [x.id]);
  await assert.rejects(t.db.query('select apply_to_team($1)', [teams3[3].id]), /Too many pending/);
});

test('candidature acceptée : le pilote entre, ses autres candidatures sont annulées', async () => {
  const a = await team();
  const b = await team();
  for (const x of [a, b]) { await t.as(x.principal); await t.db.query('select set_team_recruiting(true)'); }
  const applicant = await newPilot('tm_two');
  await t.as(applicant);
  const appA = await one('select * from apply_to_team($1)', [a.id]);
  const appB = await one('select * from apply_to_team($1)', [b.id]);
  await t.as(a.principal);
  await t.db.query('select respond_team_application($1, true)', [appA.id]);
  assert.equal(await role(applicant), 'pilote_officiel');
  assert.equal((await one('select status::text from team_applications where id = $1', [appB.id])).status, 'cancelled');
  assert.equal((await one('select team_id from team_members where profile_id = $1', [applicant])).team_id, a.id);
});

test('candidature refusée, annulée, ou traitée par un tiers', async () => {
  const tm = await team();
  await t.as(tm.principal);
  await t.db.query('select set_team_recruiting(true)');
  const applicant = await newPilot('tm_decl');
  await t.as(applicant);
  const app1 = await one('select * from apply_to_team($1)', [tm.id]);
  const stranger = await newPilot('tm_not_staff');
  await t.as(stranger);
  await assert.rejects(t.db.query('select respond_team_application($1, true)', [app1.id]), /No pending application/);
  await t.as(tm.principal);
  await t.db.query('select respond_team_application($1, false)', [app1.id]);
  assert.equal(await role(applicant), undefined);
  await t.as(applicant);
  const app2 = await one('select * from apply_to_team($1)', [tm.id]);
  await t.db.query('select cancel_team_application($1)', [app2.id]);
  await assert.rejects(t.db.query('select cancel_team_application($1)', [app2.id]), /No pending application/);
});

test('fermer le recrutement refuse les candidatures en attente', async () => {
  const tm = await team();
  await t.as(tm.principal);
  await t.db.query('select set_team_recruiting(true)');
  const applicant = await newPilot('tm_close');
  await t.as(applicant);
  const app = await one('select * from apply_to_team($1)', [tm.id]);
  await t.as(tm.principal);
  await t.db.query('select set_team_recruiting(false)');
  assert.equal((await one('select status::text from team_applications where id = $1', [app.id])).status, 'declined');
});

test('classement des écuries : ELO moyen des membres et nombre de pilotes', async () => {
  const tm = await team();
  const a = await t.pilot(`tm_elo_${Math.random().toString(36).slice(2, 6)}`, 1200);
  await recruit(tm, a);
  await t.db.query('update profiles set elo = 1000 where id = $1', [tm.principal]);
  const row = await one('select member_count, elo from team_standings where id = $1', [tm.id]);
  assert.deepEqual([row.member_count, row.elo], [2, 1100]);
});

test('coéquipiers : demande, acceptation, croisement automatique, doublon refusé', async () => {
  const a = await newPilot('fr_a');
  const b = await newPilot('fr_b');
  const c = await newPilot('fr_c');
  await t.as(a);
  assert.equal((await one('select status::text from send_friend_request($1)', [b])).status, 'pending');
  await assert.rejects(t.db.query('select send_friend_request($1)', [b]), /already sent/);
  await assert.rejects(t.db.query('select send_friend_request($1)', [a]), /cannot add yourself/);
  await t.as(b);
  assert.equal((await one('select status::text from send_friend_request($1)', [a])).status, 'accepted'); // demandes croisées
  await t.as(a);
  await assert.rejects(t.db.query('select send_friend_request($1)', [b]), /Already teammates/);
  await t.as(c);
  await assert.rejects(t.db.query('select * from respond_friend_request($1, true)', ['99999999-9999-4999-8999-999999999999']), /No pending request/);
});
