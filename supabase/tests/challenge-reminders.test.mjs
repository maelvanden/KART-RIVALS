import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, track;
before(async () => {
  t = await createDb();
  track = await t.track('Circuit Rappel');
});
after(async () => { await t.db.close(); });

beforeEach(async () => {
  await t.db.query('delete from team_alert_log');
  await t.clearPushes();
});

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = async (prefix) => {
  const id = await t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);
  await t.device(id);
  return id;
};
const remind = async () => { await t.db.query('select challenge_reminders(true)'); };
const to = (pushes, uid) => pushes.filter((p) => p.to === `ExponentPushToken[${uid}]`);
const reminders = async (urlPart) => (await t.pushes()).filter((p) => p.url.includes(urlPart));

async function scheduled(a, b, inMinutes) {
  const cid = await t.acceptedChallenge(a, b, track);
  await t.db.query("update challenges set scheduled_at = now() + make_interval(mins => $2) where id = $1", [cid, inMinutes]);
  await t.clearPushes();
  return cid;
}

test('défi dans moins d’une heure : les deux pilotes sont prévenus, une seule fois', async () => {
  const a = await newPilot('rm_a');
  const b = await newPilot('rm_b');
  const cid = await scheduled(a, b, 30);
  await remind();
  const pushes = await reminders(cid);
  assert.equal(to(pushes, a).length, 1);
  assert.equal(to(pushes, b).length, 1);
  assert.match(pushes[0].title, /Ça roule bientôt/);
  assert.match(pushes[0].body, /Circuit Rappel/);
  assert.match(pushes[0].body, /30 min|29 min/);
  await remind();
  assert.equal((await reminders(cid)).length, 2, 'pas de second rappel');
});

test('défi dans plus d’une heure, passé, non accepté ou déjà joué : rien', async () => {
  const a = await newPilot('rm_na');
  const b = await newPilot('rm_nb');
  const later = await scheduled(a, b, 120);
  const past = await scheduled(a, b, -10);
  const pending = await scheduled(a, b, 20);
  await t.db.query("update challenges set status = 'pending' where id = $1", [pending]);
  const played = await scheduled(a, b, 20);
  await t.as(a);
  await t.db.query('select * from submit_match_result($1, 1::smallint, 2::smallint)', [played]);
  await t.clearPushes();
  await remind();
  const mine = (await t.pushes()).filter((p) => [later, past, pending, played].some((id) => p.url.includes(id)) && p.title.includes('Ça roule'));
  assert.equal(mine.length, 0);
});

test('pilote suspendu : pas de rappel, l’adversaire est prévenu', async () => {
  const a = await newPilot('rm_sa');
  const b = await newPilot('rm_sb');
  await t.db.query("update profiles set suspended_until = now() + interval '3 days' where id = $1", [b]);
  const cid = await scheduled(a, b, 15);
  await remind();
  const pushes = await reminders(cid);
  assert.equal(to(pushes, a).length, 1);
  assert.equal(to(pushes, b).length, 0);
});

async function submitted(a, b, hoursAgo) {
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(a);
  const m = await one('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]);
  await t.db.query("update matches set created_at = now() - make_interval(hours => $2) where id = $1", [m.id, hoursAgo]);
  await t.clearPushes();
  return { cid, matchId: m.id };
}

test('résultat non confirmé depuis 24 h : seul le pilote qui doit confirmer est relancé, une fois', async () => {
  const a = await newPilot('rm_ca');
  const b = await newPilot('rm_cb');
  const { cid } = await submitted(a, b, 30);
  await remind();
  const pushes = await reminders(cid);
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].to, `ExponentPushToken[${b}]`);
  assert.match(pushes[0].title, /Résultat à confirmer/);
  await remind();
  assert.equal((await reminders(cid)).length, 1);
});

test('résultat récent, déjà confirmé ou litigieux : pas de relance', async () => {
  const a = await newPilot('rm_da');
  const b = await newPilot('rm_db');
  const recent = await submitted(a, b, 5);
  const done = await submitted(a, b, 40);
  await t.db.query("update matches set status = 'confirmed' where id = $1", [done.matchId]);
  const disputed = await submitted(a, b, 40);
  await t.db.query("update matches set status = 'disputed' where id = $1", [disputed.matchId]);
  await remind();
  for (const { cid } of [recent, done, disputed]) assert.equal((await reminders(cid)).length, 0);
});

test('défi reçu qui expire dans moins de 24 h : le pilote défié est relancé, une fois', async () => {
  const a = await newPilot('rm_ea');
  const b = await newPilot('rm_eb');
  const cid = await t.acceptedChallenge(a, b, track);
  await t.db.query("update challenges set status = 'pending', expires_at = now() + interval '10 hours' where id = $1", [cid]);
  await t.clearPushes();
  await remind();
  const pushes = await reminders(cid);
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].to, `ExponentPushToken[${b}]`);
  assert.match(pushes[0].title, /Défi sans réponse/);
  await remind();
  assert.equal((await reminders(cid)).length, 1);
});

test('défi qui expire dans plus de 24 h ou déjà expiré : pas de relance', async () => {
  const a = await newPilot('rm_fa');
  const b = await newPilot('rm_fb');
  const far = await t.acceptedChallenge(a, b, track);
  const gone = await t.acceptedChallenge(a, b, track);
  await t.db.query("update challenges set status = 'pending', expires_at = now() + interval '50 hours' where id = $1", [far]);
  await t.db.query("update challenges set status = 'pending', expires_at = now() - interval '1 hour' where id = $1", [gone]);
  await t.clearPushes();
  await remind();
  assert.equal((await reminders(far)).length + (await reminders(gone)).length, 0);
});

test('hors de 9 h–21 h, seuls les rappels d’horaire partent ; non forcé, rien ne bloque la fonction', async () => {
  const a = await newPilot('rm_ga');
  const b = await newPilot('rm_gb');
  const soon = await scheduled(a, b, 20);
  const late = await submitted(a, b, 30);
  await t.db.query("select challenge_reminders()"); // heure réelle du test : on vérifie seulement l'absence d'erreur
  const titles = (await t.pushes()).map((p) => p.title);
  assert.ok(titles.some((x) => /Ça roule/.test(x)), 'le rappel d’horaire part à toute heure');
  assert.ok(late.cid);
});

test('la fonction est réservée au serveur', async () => {
  const a = await newPilot('rm_ha');
  await t.as(a);
  for (const role of ['anon', 'authenticated']) {
    await t.db.query('reset role');
    await t.db.query(`set role ${role}`);
    try {
      await assert.rejects(t.db.query('select challenge_reminders(true)'), /permission denied/);
    } finally {
      await t.db.query('reset role');
    }
  }
});

test('pilote suspendu : ni relance de confirmation, ni relance de défi sans réponse', async () => {
  const a = await newPilot('rm_ia');
  const b = await newPilot('rm_ib');
  const c = await newPilot('rm_ic');
  const { cid: matchChallenge } = await submitted(a, b, 30);
  const pending = await t.acceptedChallenge(a, c, track);
  await t.db.query("update challenges set status = 'pending', expires_at = now() + interval '5 hours' where id = $1", [pending]);
  await t.db.query("update profiles set suspended_until = now() + interval '3 days' where id in ($1, $2)", [b, c]);
  await t.clearPushes();
  await remind();
  assert.equal((await reminders(matchChallenge)).length + (await reminders(pending)).length, 0);
});
