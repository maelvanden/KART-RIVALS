import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { post } from '../../_test/harness.mjs';
import { PILOT, SESSION, TRACK, PATH, ticketText, makeState, load } from './helpers.mjs';

const MIN = 60_000;
const state = makeState(); // le faux client lit cet objet à chaque appel
const handler = await load(state);
let ocrCalls, ocrReply;
const realFetch = global.fetch;
const realError = console.error;

beforeEach(() => {
  const now = Date.now();
  Object.assign(state, makeState());
  state.session = { id: SESSION, pilot_id: PILOT, status: 'on_track', check_in_at: new Date(now - 30 * MIN).toISOString(), deadline_at: new Date(now + 60 * MIN).toISOString(), track: TRACK };
  ocrCalls = [];
  ocrReply = () => Response.json({ ParsedResults: [{ ParsedText: ticketText(new Date(Date.now() - 10 * MIN)) }] });
  global.fetch = async (url, init) => { ocrCalls.push([url, init]); return ocrReply(); };
  console.error = () => {};
});
afterEach(() => { global.fetch = realFetch; console.error = realError; });

const valid = () => ({ session_id: SESSION, ticket_path: PATH, ticket_name: 'Dupont', best_lap_ms: 35123 });
const run = async (body, opts) => { const res = await handler(post(body, opts)); return { status: res.status, body: await res.json() }; };
const rpcs = (name) => state.calls.filter((c) => c[0] === 'rpc' && c[1] === name);

test('OPTIONS et méthodes autres que POST', async () => {
  const opt = await handler(new Request('https://fn.example/', { method: 'OPTIONS' }));
  assert.equal(opt.status, 200);
  const get = await handler(new Request('https://fn.example/', { method: 'GET' }));
  assert.equal(get.status, 405);
  assert.deepEqual(await get.json(), { ok: false, code: 'BAD_REQUEST' });
});

test('sans jeton ou jeton invalide : 401 UNAUTHORIZED', async () => {
  assert.deepEqual(await run(valid(), { token: null }), { status: 401, body: { ok: false, code: 'UNAUTHORIZED' } });
  state.user = null;
  assert.equal((await run(valid())).status, 401);
  assert.equal(ocrCalls.length, 0);
});

test('paramètres invalides : 400 BAD_REQUEST sans toucher à la base ni à l’OCR', async () => {
  const bad = [
    { ...valid(), session_id: undefined },
    { ...valid(), ticket_path: `autre-pilote/${SESSION}/t.jpg` },
    { ...valid(), ticket_path: `${PILOT}/autre-session/t.jpg` },
    { ...valid(), ticket_path: `${PILOT}/${SESSION}/../x.jpg` },
    { ...valid(), ticket_name: ' a ' },
    { ...valid(), ticket_name: 12 },
    { ...valid(), best_lap_ms: 9_999 },
    { ...valid(), best_lap_ms: 600_001 },
    { ...valid(), best_lap_ms: 35123.5 },
    { ...valid(), best_lap_ms: '35123' },
  ];
  for (const b of bad) {
    const r = await run(b);
    assert.deepEqual([r.status, r.body.code], [400, 'BAD_REQUEST'], JSON.stringify(b));
  }
  const raw = await handler(post(null, { raw: 'pas du json' }));
  assert.equal(raw.status, 400);
  assert.ok(!state.calls.some((c) => c[0] === 'from' || c[0] === 'rpc'));
  assert.equal(ocrCalls.length, 0);
});

test('bornes acceptées pour le meilleur tour : 10 s et 10 min', async () => {
  for (const lap of [10_000, 600_000]) {
    state.session.status = 'dnf'; // on s'arrête avant l'OCR : seule la validation nous intéresse
    const r = await run({ ...valid(), best_lap_ms: lap });
    assert.equal(r.body.code, 'SESSION_CLOSED');
  }
});

test('session inconnue ou d’un autre pilote : 404 SESSION_NOT_FOUND', async () => {
  state.session = null;
  assert.deepEqual(await run(valid()), { status: 404, body: { ok: false, code: 'SESSION_NOT_FOUND' } });
  state.session = { id: SESSION, pilot_id: 'autre', status: 'on_track', check_in_at: new Date().toISOString(), deadline_at: new Date(Date.now() + MIN).toISOString(), track: TRACK };
  assert.equal((await run(valid())).status, 404);
  assert.equal(ocrCalls.length, 0);
});

test('une erreur de lecture de la session remonte', async () => {
  state.sessionError = new Error('db down');
  await assert.rejects(handler(post(valid())), /db down/);
});

test('session déjà clôturée : 409 SESSION_CLOSED avec le statut', async () => {
  state.session.status = 'validated';
  const r = await run(valid());
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'SESSION_CLOSED');
  assert.equal(r.body.status, 'validated');
  assert.equal(r.body.check_in_at, state.session.check_in_at);
  assert.equal(ocrCalls.length, 0);
});

test('échéance dépassée à la réception : 409 DEADLINE_PASSED, sans quota consommé', async () => {
  state.session.deadline_at = new Date(Date.now() - MIN).toISOString();
  const r = await run(valid());
  assert.deepEqual([r.status, r.body.code], [409, 'DEADLINE_PASSED']);
  assert.equal(rpcs('register_ticket_attempt').length, 0);
});

test('10 lectures par session : la 11e est refusée (429), la 10e passe', async () => {
  state.attempts = 11;
  const r = await run(valid());
  assert.deepEqual([r.status, r.body.code], [429, 'TOO_MANY_ATTEMPTS']);
  assert.equal(ocrCalls.length, 0);
  assert.deepEqual(rpcs('register_ticket_attempt')[0][2], { p_session_id: SESSION, p_pilot_id: PILOT });
  state.attempts = 10;
  assert.equal((await run(valid())).status, 200);
});

test('quota non numérique (session plus en cours) : refusé', async () => {
  state.attempts = null;
  assert.equal((await run(valid())).status, 429);
});

test('photo introuvable dans le stockage : 400 BAD_REQUEST', async () => {
  state.downloadError = { message: 'not found' };
  const r = await run(valid());
  assert.deepEqual([r.status, r.body.code], [400, 'BAD_REQUEST']);
  assert.deepEqual(state.calls.find((c) => c[0] === 'download'), ['download', 'time-attack-tickets', PATH]);
  assert.equal(ocrCalls.length, 0);
});

test('service OCR indisponible (HTTP ou erreur de traitement) : 503 OCR_UNAVAILABLE', async () => {
  ocrReply = () => new Response('oups', { status: 500 });
  assert.deepEqual((await run(valid())).body.code, 'OCR_UNAVAILABLE');
  ocrReply = () => Response.json({ IsErroredOnProcessing: true, ErrorMessage: ['Timeout'] });
  const r = await run(valid());
  assert.deepEqual([r.status, r.body.code], [503, 'OCR_UNAVAILABLE']);
  global.fetch = async () => { throw new Error('réseau'); };
  assert.equal((await run(valid())).status, 503);
  assert.equal(rpcs('record_time_attack_ticket').length, 0);
});

test('la clé OCR est envoyée à OCR.space avec l’image', async () => {
  await run(valid());
  const [url, init] = ocrCalls[0];
  assert.equal(url, 'https://api.ocr.space/parse/image');
  assert.equal(init.headers.apikey, 'ocr-key');
  assert.ok(init.body.get('file'));
});

test('ticket illisible ou ne correspondant pas aux déclarations : 422 avec le code, rien d’enregistré', async () => {
  const printed = () => new Date(Date.now() - 10 * MIN);
  const cases = [
    ['Recette de crêpes\n2 oeufs\n250 g de farine', 'NOT_A_TICKET'],
    [ticketText(printed()).replace('ZETA LYON', 'AUTRE PISTE'), 'TRACK_NOT_FOUND'],
    [ticketText(printed(), { name: 'GARCIA' }), 'NAME_NOT_FOUND'],
    [ticketText(printed(), { lap: '41.999' }), 'LAP_NOT_FOUND'],
    [ticketText(printed()).replace(/\d\d\/\d\d\/\d{4}/, ''), 'TICKET_DATE_UNREADABLE'],
    [ticketText(printed()).replace(/\d\d:\d\d/, ''), 'TICKET_TIME_UNREADABLE'],
  ];
  for (const [text, code] of cases) {
    ocrReply = () => Response.json({ ParsedResults: [{ ParsedText: text }] });
    const r = await run(valid());
    assert.deepEqual([r.status, r.body.code], [422, code], code);
    assert.equal(r.body.deadline_at, state.session.deadline_at);
  }
  assert.equal(rpcs('record_time_attack_ticket').length, 0);
});

test('succès : enregistrement avec l’empreinte de la photo, puis 200', async () => {
  const printed = new Date(Date.now() - 10 * MIN);
  const r = await run({ ...valid(), ticket_name: '  Dupont  ' });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.best_lap_ms, 35123);
  assert.equal(r.body.check_in_at, state.session.check_in_at);
  assert.equal(r.body.deadline_at, state.session.deadline_at);
  // L'heure du ticket a la précision de la minute imprimée.
  assert.ok(Math.abs(new Date(r.body.ticket_at).getTime() - printed.getTime()) < MIN);

  const [, , args] = rpcs('record_time_attack_ticket')[0];
  assert.equal(args.p_session_id, SESSION);
  assert.equal(args.p_pilot_id, PILOT);
  assert.equal(args.p_best_lap_ms, 35123);
  assert.equal(args.p_ticket_path, PATH);
  assert.equal(args.p_ticket_name, 'Dupont');
  assert.equal(args.p_ticket_name_key, 'dupont');
  assert.equal(args.p_photo_sha256, createHash('sha256').update('photo').digest('hex'));
  assert.equal(args.p_ticket_at, r.body.ticket_at);
  assert.match(args.p_ocr_text, /DUPONT Jean 35\.123/);
  assert.ok(Math.abs(new Date(args.p_received_at).getTime() - Date.now()) < 5000);
});

test('le nom déclaré est tronqué à 60 caractères avant enregistrement', async () => {
  const long = 'Dupont' + 'x'.repeat(100);
  ocrReply = () => Response.json({ ParsedResults: [{ ParsedText: ticketText(new Date(Date.now() - 10 * MIN), { name: long }) }] });
  const r = await run({ ...valid(), ticket_name: long });
  assert.equal(r.status, 200);
  const [, , args] = rpcs('record_time_attack_ticket')[0];
  assert.equal(args.p_ticket_name, long.slice(0, 60));
  assert.equal(args.p_ticket_name_key, long.slice(0, 60).toLowerCase());
});

test('ticket antérieur au check-in : 422, mais la tentative est tracée en base', async () => {
  state.session.check_in_at = new Date(Date.now() - 5 * MIN).toISOString(); // le ticket (il y a 10 min) précède le check-in
  state.record = { ok: false, code: 'TICKET_BEFORE_CHECK_IN', status: 'on_track' };
  const r = await run(valid());
  assert.deepEqual([r.status, r.body.code], [422, 'TICKET_BEFORE_CHECK_IN']);
  assert.equal(rpcs('record_time_attack_ticket').length, 1);
  assert.ok(r.body.ticket_at);
});

test('ticket daté du futur (au-delà de 10 min de tolérance) : 422 TICKET_IN_FUTURE', async () => {
  ocrReply = () => Response.json({ ParsedResults: [{ ParsedText: ticketText(new Date(Date.now() + 40 * MIN)) }] });
  const r = await run(valid());
  assert.deepEqual([r.status, r.body.code], [422, 'TICKET_IN_FUTURE']);
});

test('refus de la base : le code d’autorité l’emporte et fixe le statut HTTP', async () => {
  const cases = [
    [{ ok: false, code: 'TICKET_ALREADY_USED', status: 'on_track' }, 422],
    [{ ok: false, code: 'SESSION_CLOSED', status: 'validated' }, 409],
    [{ ok: false, code: 'DEADLINE_PASSED', status: 'on_track' }, 409],
    [{ ok: false, code: 'SESSION_NOT_FOUND' }, 404],
  ];
  for (const [record, status] of cases) {
    state.record = record;
    const r = await run(valid());
    assert.deepEqual([r.status, r.body.code], [status, record.code], record.code);
  }
});

test('une erreur de la base à l’enregistrement ou au quota remonte', async () => {
  state.recordError = new Error('record failed');
  await assert.rejects(handler(post(valid())), /record failed/);
  state.recordError = null;
  state.attemptError = new Error('quota failed');
  await assert.rejects(handler(post(valid())), /quota failed/);
});
