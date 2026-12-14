import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, track;
before(async () => {
  t = await createDb();
  track = await t.track('Circuit Réglages');
});
after(async () => { await t.db.close(); });
beforeEach(async () => { await t.clearPushes(); });

const q = async (sql, params) => (await t.db.query(sql, params)).rows;
const newPilot = async (prefix) => {
  const id = await t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`);
  await t.device(id);
  return id;
};
const prefs = async (uid) => { await t.as(uid); return (await q('select * from my_push_prefs()'))[0]; };
const setPref = async (uid, category, enabled) => { await t.as(uid); await t.db.query('select set_push_pref($1, $2)', [category, enabled]); };
/** Envoi « serveur » (personne n'est connecté : send_push n'écrit jamais à l'auteur de l'action). */
const send = async (uid, url, category = null) => {
  await t.as(null);
  return t.db.query("select send_push(array[$1::uuid], 'Titre', 'Corps', $2, $3)", [uid, url, category]);
};
const received = async (uid) => (await t.pushes()).filter((p) => p.to === `ExponentPushToken[${uid}]`);

test('par défaut, tout est actif', async () => {
  const a = await newPilot('pp_a');
  assert.deepEqual(await prefs(a), { reminders: true, duels: true, messages: true, seasons: true });
});

test('couper une catégorie ne touche pas les autres, et se rétablit', async () => {
  const a = await newPilot('pp_b');
  await setPref(a, 'reminders', false);
  assert.deepEqual(await prefs(a), { reminders: false, duels: true, messages: true, seasons: true });
  await setPref(a, 'seasons', false);
  await setPref(a, 'reminders', true);
  assert.deepEqual(await prefs(a), { reminders: true, duels: true, messages: true, seasons: false });
});

test('catégorie inconnue, valeur vide ou pilote non connecté : refusés', async () => {
  const a = await newPilot('pp_c');
  await t.as(a);
  await assert.rejects(t.db.query("select set_push_pref('tournaments', false)"), /Unknown notification category/);
  await assert.rejects(t.db.query("select set_push_pref('duels', null)"), /Unknown notification category/);
  await assert.rejects(t.db.query("select set_push_pref('reminders; drop table push_prefs', false)"), /Unknown notification category/);
  await t.db.query('reset role');
  await t.db.query('select set_config($1, $2, false)', ['request.jwt.claim.sub', '']);
  await t.db.query('set role anon');
  try {
    await assert.rejects(t.db.query("select set_push_pref('duels', false)"), /permission denied/);
  } finally {
    await t.db.query('reset role');
  }
});

test('chaque pilote a ses propres réglages', async () => {
  const a = await newPilot('pp_d');
  const b = await newPilot('pp_e');
  await setPref(a, 'messages', false);
  assert.equal((await prefs(b)).messages, true);
  assert.equal((await prefs(a)).messages, false);
});

test('rappels coupés : le rappel de défi ne part pas, les autres notifications si', async () => {
  const a = await newPilot('pp_f');
  const b = await newPilot('pp_g');
  const cid = await t.acceptedChallenge(a, b, track);
  await t.db.query("update challenges set scheduled_at = now() + interval '20 minutes' where id = $1", [cid]);
  await setPref(a, 'reminders', false);
  await t.clearPushes();
  await t.as(null);
  await t.db.query('select challenge_reminders(true)');
  assert.equal((await received(a)).length, 0);
  assert.equal((await received(b)).length, 1);
  // Une notification de défi (autre catégorie) arrive toujours à celui qui a coupé les rappels.
  await send(a, `/challenge/${cid}`);
  assert.equal((await received(a)).length, 1);
});

test('duels coupés : défis et courses ne partent plus, les rappels si', async () => {
  const a = await newPilot('pp_h');
  await setPref(a, 'duels', false);
  await send(a, '/challenge/x');
  await send(a, '/race/x');
  assert.equal((await received(a)).length, 0);
  await send(a, '/challenge/x', 'reminders');
  assert.equal((await received(a)).length, 1);
});

test('messages coupés : Radio et fil ne partent plus', async () => {
  const a = await newPilot('pp_i');
  await setPref(a, 'messages', false);
  await send(a, '/radio/x');
  await send(a, '/feed/x');
  assert.equal((await received(a)).length, 0);
});

test('saisons coupées : la fin de saison ne part pas', async () => {
  const a = await newPilot('pp_j');
  const b = await newPilot('pp_k');
  await setPref(a, 'seasons', false);
  await send(a, '/(tabs)/leaderboard', 'seasons');
  await send(b, '/(tabs)/leaderboard', 'seasons');
  assert.equal((await received(a)).length, 0);
  assert.equal((await received(b)).length, 1);
});

test('support, équipes, tournois, modération : jamais coupables', async () => {
  const a = await newPilot('pp_l');
  for (const c of ['reminders', 'duels', 'messages', 'seasons']) await setPref(a, c, false);
  for (const url of ['/tournament/x', '/team', '/admin/queue', '/shop', '/friends', '/']) await send(a, url);
  assert.equal((await received(a)).length, 6);
});

test('un seul des destinataires a coupé : l’autre reçoit', async () => {
  const a = await newPilot('pp_m');
  const b = await newPilot('pp_n');
  await setPref(a, 'duels', false);
  await t.as(null);
  await t.db.query("select send_push(array[$1::uuid, $2::uuid], 'T', 'B', '/challenge/x')", [a, b]);
  assert.equal((await received(a)).length, 0);
  assert.equal((await received(b)).length, 1);
});

test('droits : la table n’est pas lisible directement, send_push est réservée au serveur', async () => {
  const a = await newPilot('pp_o');
  await setPref(a, 'duels', false);
  await t.db.query('reset role');
  await t.db.query('set role authenticated');
  try {
    await assert.rejects(t.db.query('select * from push_prefs'), /permission denied/);
    await assert.rejects(t.db.query("select send_push(array[]::uuid[], 'a', 'b', '/')"), /permission denied/);
  } finally {
    await t.db.query('reset role');
  }
});
