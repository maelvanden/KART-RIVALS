import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

/** Check-in puis recul de l'horloge : le pilote est parti il y a `minutesAgo` minutes. */
async function checkIn(pilot, track, minutesAgo = 60) {
  await t.as(pilot);
  const { rows } = await t.db.query('select * from start_time_attack($1)', [track]);
  const id = rows[0].id;
  await t.db.query(
    `update time_attack_sessions
        set check_in_at = now() - make_interval(mins => $2), deadline_at = now() - make_interval(mins => $2) + interval '90 minutes'
      where id = $1`,
    [id, minutesAgo],
  );
  return id;
}

/** Appelle la fonction réservée à l'Edge Function. ticketMinutesAgo : heure imprimée sur le ticket. */
async function submitTicket(sessionId, pilot, { ticketMinutesAgo = 10, lap = 34000, name = 'DUPONT', sha = null, receivedMinutesAgo = 0 } = {}) {
  const { rows } = await t.db.query(
    `select record_time_attack_ticket($1, $2, now() - make_interval(mins => $3), $4, 'path.jpg',
            now() - make_interval(mins => $5), $6, lower($6), $7, 'ocr') as r`,
    [sessionId, pilot, ticketMinutesAgo, lap, receivedMinutesAgo, name, sha ?? `sha-${sessionId}-${ticketMinutesAgo}`],
  );
  return rows[0].r;
}

const session = async (id) => (await t.db.query('select * from time_attack_sessions where id = $1', [id])).rows[0];

test('check-in : l’heure et l’échéance de 90 min viennent du serveur', async () => {
  const pilot = await t.pilot('ta_checkin');
  const track = await t.track();
  await t.as(pilot);
  const { rows } = await t.db.query('select * from start_time_attack($1)', [track]);
  assert.equal(rows[0].status, 'on_track');
  assert.equal(new Date(rows[0].deadline_at) - new Date(rows[0].check_in_at), 90 * 60 * 1000);
});

test('un pilote ne peut avoir qu’une session en piste, et le circuit doit exister', async () => {
  const pilot = await t.pilot('ta_single');
  const track = await t.track();
  await t.as(pilot);
  await t.db.query('select * from start_time_attack($1)', [track]);
  await assert.rejects(t.db.query('select * from start_time_attack($1)', [track]), /already in progress/);
  const other = await t.pilot('ta_unknown');
  await t.as(other);
  await assert.rejects(t.db.query('select * from start_time_attack($1)', ['99999999-9999-4999-8999-999999999999']), /Unknown track/);
});

test('ticket postérieur au check-in : session validée, chrono enregistré, 30 points', async () => {
  const pilot = await t.pilot('ta_valid');
  const track = await t.track();
  const before = await t.points(pilot);
  const id = await checkIn(pilot, track, 60);
  const res = await submitTicket(id, pilot, { ticketMinutesAgo: 20, lap: 33210 });
  assert.equal(res.ok, true);
  const s = await session(id);
  assert.equal(s.status, 'validated');
  assert.equal(s.best_lap_ms, 33210);
  assert.equal((await t.points(pilot)) - before, 30);
});

test('règle d’or : un ticket daté avant (ou pile à) l’heure du check-in est refusé', async () => {
  const pilot = await t.pilot('ta_before');
  const track = await t.track();
  const id = await checkIn(pilot, track, 30);
  const res = await submitTicket(id, pilot, { ticketMinutesAgo: 45 });
  assert.deepEqual([res.ok, res.code], [false, 'TICKET_BEFORE_CHECK_IN']);
  const s = await session(id);
  assert.equal(s.status, 'on_track'); // le pilote peut réessayer
  assert.equal(s.rejection_count, 1);
  assert.equal(s.last_rejection_code, 'TICKET_BEFORE_CHECK_IN');
});

test('ticket réceptionné après l’échéance : DEADLINE_PASSED ; ticket du futur : TICKET_IN_FUTURE', async () => {
  const pilot = await t.pilot('ta_late');
  const track = await t.track();
  const late = await checkIn(pilot, track, 91);
  assert.equal((await submitTicket(late, pilot, { ticketMinutesAgo: 80 })).code, 'DEADLINE_PASSED');

  const p2 = await t.pilot('ta_future');
  const id = await checkIn(p2, track, 30);
  assert.equal((await submitTicket(id, p2, { ticketMinutesAgo: -20 })).code, 'TICKET_IN_FUTURE');
});

test('un même ticket ne valide qu’une session (même heure de ticket, ou même photo)', async () => {
  const pilot = await t.pilot('ta_reuse');
  const track = await t.track();
  const first = await checkIn(pilot, track, 60);
  const ticketAt = (await t.db.query("select now() - interval '15 minutes' as at")).rows[0].at;
  const ok = await t.db.query(
    "select record_time_attack_ticket($1, $2, $3, 35000, 'a.jpg', now(), 'REUSE', 'reuse', 'sha-reuse', 'x') as r",
    [first, pilot, ticketAt],
  );
  assert.equal(ok.rows[0].r.ok, true);

  const second = await checkIn(pilot, track, 40);
  const again = await t.db.query(
    "select record_time_attack_ticket($1, $2, $3, 35000, 'b.jpg', now(), 'REUSE', 'reuse', 'sha-other', 'x') as r",
    [second, pilot, ticketAt],
  );
  assert.equal(again.rows[0].r.code, 'TICKET_ALREADY_USED');

  const p2 = await t.pilot('ta_reuse_photo');
  const other = await checkIn(p2, track, 60);
  const samePhoto = await submitTicket(other, p2, { ticketMinutesAgo: 5, sha: 'sha-reuse' });
  assert.equal(samePhoto.code, 'TICKET_ALREADY_USED');
});

test('une session clôturée ou d’un autre pilote ne peut pas recevoir de ticket', async () => {
  const pilot = await t.pilot('ta_owner');
  const intruder = await t.pilot('ta_intruder');
  const track = await t.track();
  const id = await checkIn(pilot, track, 60);
  assert.equal((await submitTicket(id, intruder, {})).code, 'SESSION_NOT_FOUND');
  assert.equal((await submitTicket(id, pilot, { ticketMinutesAgo: 10 })).ok, true);
  assert.equal((await submitTicket(id, pilot, { ticketMinutesAgo: 9 })).code, 'SESSION_CLOSED');
});

test('DNF : sans ticket 95 min après le check-in, −15 ELO ; pas avant la marge de 5 min', async () => {
  const pilot = await t.pilot('ta_dnf', 1100);
  const track = await t.track();
  const id = await checkIn(pilot, track, 92); // échéance dépassée de 2 min : encore dans la marge
  const before = await t.db.query('select expire_time_attack_sessions() as n');
  assert.ok(before.rows[0].n >= 0);
  assert.equal((await session(id)).status, 'on_track');
  assert.equal((await t.profile(pilot)).elo, 1100);

  await t.db.query("update time_attack_sessions set check_in_at = now() - interval '100 minutes', deadline_at = now() - interval '10 minutes' where id = $1", [id]);
  await t.db.query('select expire_time_attack_sessions()');
  const s = await session(id);
  assert.equal(s.status, 'dnf');
  assert.equal(s.elo_penalty, 15);
  assert.equal((await t.profile(pilot)).elo, 1085);
  const { rows } = await t.db.query('select elo_before, elo_after from elo_history where time_attack_id = $1', [id]);
  assert.deepEqual([rows[0].elo_before, rows[0].elo_after], [1100, 1085]);
});

test('le balayage est idempotent : une session en DNF n’est pas pénalisée deux fois', async () => {
  const pilot = await t.pilot('ta_idem', 1200);
  const track = await t.track();
  const id = await checkIn(pilot, track, 120);
  await t.db.query('select expire_time_attack_sessions()');
  await t.db.query('select expire_time_attack_sessions()');
  assert.equal((await t.profile(pilot)).elo, 1185);
  assert.equal((await session(id)).status, 'dnf');
});

test('le DNF ne rapporte aucun point', async () => {
  const pilot = await t.pilot('ta_dnf_pts');
  const track = await t.track();
  await checkIn(pilot, track, 120);
  const before = await t.points(pilot);
  await t.db.query('select expire_time_attack_sessions()');
  assert.equal(await t.points(pilot), before);
});

test('un ticket envoyé avant l’échéance mène à une vérification manuelle plutôt qu’à un DNF', async () => {
  const pilot = await t.pilot('ta_review', 1100);
  const track = await t.track();
  const id = await checkIn(pilot, track, 120);
  await t.db.query("insert into storage.objects (bucket_id, name, created_at) values ('time-attack-tickets', $1, now() - interval '100 minutes')", [`${pilot}/${id}/ticket.jpg`]);
  await t.db.query('select expire_time_attack_sessions()');
  const s = await session(id);
  assert.equal(s.status, 'pending_review');
  assert.equal((await t.profile(pilot)).elo, 1100);
});
