import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);

/** Session ouverte par un nouvel hôte, dans `inMinutes` minutes. */
async function session({ spots = 4, visibility = 'public', inMinutes = 120 } = {}) {
  const host = await newPilot('os_host');
  const track = await t.track();
  await t.as(host);
  const { id } = await one(
    "select create_open_session($1, now() + make_interval(mins => $2), $3, 'position', $4, 'Go') as id", [track, inMinutes, spots, visibility]);
  return { id, host, track };
}
const status = async (id) => one('select * from open_sessions where id = $1', [id]);
const joined = async (id) => (await one('select count(*)::int as n from session_participants where session_id = $1', [id])).n;
/** Fait passer l'heure de début dans le passé (la contrainte de création l'interdit). */
const makeDue = (id) => t.db.query("update open_sessions set starts_at = now() - interval '1 minute' where id = $1", [id]);

test('création : l’hôte est inscrit, horaire entre 15 min et 60 jours, 2 à 8 places', async () => {
  const { id, host } = await session();
  assert.equal(await joined(id), 1);
  assert.equal((await one('select status from open_sessions where id = $1', [id])).status, 'open');
  const track = await t.track();
  await t.as(host);
  await assert.rejects(t.db.query("select create_open_session($1, now() + interval '5 minutes', 4)", [track]), /between 15 minutes and 60 days/);
  await assert.rejects(t.db.query("select create_open_session($1, now() + interval '61 days', 4)", [track]), /between 15 minutes and 60 days/);
  await assert.rejects(t.db.query("select create_open_session($1, now() + interval '2 hours', 9)", [track]));
  await assert.rejects(t.db.query("select create_open_session($1, now() + interval '2 hours', 1)", [track]));
});

test('5 sessions ouvertes au maximum par organisateur', async () => {
  const host = await newPilot('os_many');
  const track = await t.track();
  await t.as(host);
  for (let i = 0; i < 5; i++) await t.db.query("select create_open_session($1, now() + interval '2 hours', 4)", [track]);
  await assert.rejects(t.db.query("select create_open_session($1, now() + interval '2 hours', 4)", [track]), /Too many open sessions/);
});

test('rejoindre : inscription, doublon refusé, session complète refusée', async () => {
  const { id } = await session({ spots: 2 });
  const a = await newPilot('os_a');
  const b = await newPilot('os_b');
  await t.as(a);
  await t.db.query('select join_open_session($1)', [id]);
  await assert.rejects(t.db.query('select join_open_session($1)', [id]), /Already in this session/);
  await t.as(b);
  await assert.rejects(t.db.query('select join_open_session($1)', [id]), /Session is full/);
  assert.equal(await joined(id), 2);
});

test('quitter : un participant part, l’hôte doit annuler', async () => {
  const { id, host } = await session();
  const a = await newPilot('os_leave');
  await t.as(a);
  await t.db.query('select join_open_session($1)', [id]);
  await t.db.query('select leave_open_session($1)', [id]);
  assert.equal(await joined(id), 1);
  await assert.rejects(t.db.query('select leave_open_session($1)', [id]), /Not in this open session/);
  await t.as(host);
  await assert.rejects(t.db.query('select leave_open_session($1)', [id]), /host cannot leave/);
});

test('annuler : seul l’hôte, et plus personne ne peut rejoindre', async () => {
  const { id, host } = await session();
  const a = await newPilot('os_cancel');
  await t.as(a);
  await assert.rejects(t.db.query('select cancel_open_session($1)', [id]), /Only the host/);
  await t.as(host);
  await t.db.query('select cancel_open_session($1)', [id]);
  assert.equal((await status(id)).status, 'cancelled');
  await t.as(a);
  await assert.rejects(t.db.query('select join_open_session($1)', [id]), /closed/);
});

test('visibilité « coéquipiers » : réservée aux coéquipiers de l’hôte', async () => {
  const { id, host } = await session({ visibility: 'teammates' });
  const outsider = await newPilot('os_out');
  const mate = await newPilot('os_mate');
  await t.as(mate);
  const req = await one('select * from send_friend_request($1)', [host]);
  await t.as(host);
  await t.db.query('select * from respond_friend_request($1, true)', [req.id]);
  await t.as(outsider);
  await assert.rejects(t.db.query('select join_open_session($1)', [id]), /Session not found/);
  await t.as(mate);
  await t.db.query('select join_open_session($1)', [id]);
  assert.equal(await joined(id), 2);
});

test('un pilote bloqué par l’hôte ne voit pas la session', async () => {
  const { id, host } = await session();
  const troll = await newPilot('os_blocked');
  await t.as(host);
  await t.db.query('select block_pilot($1)', [troll]);
  await t.as(troll);
  await assert.rejects(t.db.query('select join_open_session($1)', [id]), /Session not found/);
});

test('lancement avec 3 pilotes ou plus : une course avec tous les inscrits', async () => {
  const { id, host } = await session();
  for (const p of [await newPilot('os_r1'), await newPilot('os_r2')]) { await t.as(p); await t.db.query('select join_open_session($1)', [id]); }
  await t.as(host);
  const res = (await one('select start_open_session($1) as r', [id])).r;
  assert.equal(res.kind, 'race');
  const s = await status(id);
  assert.equal(s.status, 'started');
  const entries = await one("select count(*)::int as n from race_entries where race_id = $1 and status = 'accepted'", [res.race_id]);
  assert.equal(entries.n, 3);
  assert.equal((await one('select organizer_id from races where id = $1', [res.race_id])).organizer_id, host);
});

test('lancement à 2 pilotes : un défi déjà accepté, hôte challenger', async () => {
  const { id, host } = await session();
  const other = await newPilot('os_duel');
  await t.as(other);
  await t.db.query('select join_open_session($1)', [id]);
  await t.as(host);
  const res = (await one('select start_open_session($1) as r', [id])).r;
  assert.equal(res.kind, 'challenge');
  const c = await one('select challenger_id, opponent_id, status::text from challenges where id = $1', [res.challenge_id]);
  assert.deepEqual([c.challenger_id, c.opponent_id, c.status], [host, other, 'accepted']);
});

test('lancement manuel : seul l’hôte, et pas seul', async () => {
  const { id, host } = await session();
  await t.as(host);
  await assert.rejects(t.db.query('select start_open_session($1)', [id]), /Wait for at least one other pilot/);
  const other = await newPilot('os_notmine');
  await t.as(other);
  await assert.rejects(t.db.query('select start_open_session($1)', [id]), /Only the host/);
});

test('à l’heure prévue, le balayage lance les sessions échues : course, défi ou expiration', async () => {
  const race = await session();
  for (const p of [await newPilot('os_d1'), await newPilot('os_d2')]) { await t.as(p); await t.db.query('select join_open_session($1)', [race.id]); }
  const duel = await session();
  await t.as(await newPilot('os_d3'));
  await t.db.query('select join_open_session($1)', [duel.id]);
  const alone = await session();
  const future = await session();
  for (const s of [race, duel, alone]) await makeDue(s.id);
  const n = (await one('select start_due_sessions() as n')).n;
  assert.ok(n >= 3);
  assert.equal((await status(race.id)).status, 'started');
  assert.ok((await status(race.id)).race_id);
  assert.equal((await status(duel.id)).status, 'started');
  assert.ok((await status(duel.id)).challenge_id);
  assert.equal((await status(alone.id)).status, 'expired');
  assert.equal((await status(future.id)).status, 'open');
});

test('le balayage est idempotent : une session lancée ne crée pas une seconde course', async () => {
  const s = await session();
  for (const p of [await newPilot('os_i1'), await newPilot('os_i2')]) { await t.as(p); await t.db.query('select join_open_session($1)', [s.id]); }
  await makeDue(s.id);
  await t.db.query('select start_due_sessions()');
  const first = (await status(s.id)).race_id;
  await t.db.query('select start_due_sessions()');
  assert.equal((await status(s.id)).race_id, first);
  assert.equal((await one('select count(*)::int as n from races where id = $1', [first])).n, 1);
});

test('une session dont l’heure est passée ne se rejoint plus', async () => {
  const s = await session();
  await makeDue(s.id);
  await t.as(await newPilot('os_late'));
  await assert.rejects(t.db.query('select join_open_session($1)', [s.id]), /closed/);
});
