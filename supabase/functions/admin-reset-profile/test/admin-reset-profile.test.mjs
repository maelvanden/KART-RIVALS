import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadFunction, post } from '../../_test/harness.mjs';

const PILOT = '22222222-2222-4222-8222-222222222222';

let calls, user, rpcResult, removeError, callerOptions;
const service = {
  auth: { getUser: async (token) => { calls.push(['getUser', token]); return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } }; } },
  storage: { from: (bucket) => ({ remove: async (paths) => { calls.push(['remove', bucket, paths]); return { error: removeError }; } }) },
};
const caller = { rpc: async (name, args) => { calls.push(['rpc', name, args]); return rpcResult; } };
beforeEach(() => {
  calls = [];
  user = { id: 'staff' };
  rpcResult = { data: { username: 'Pilote42', avatar_cleared: true, avatar_files: ['p/1.jpg', 'p/2.jpg'] }, error: null };
  removeError = null;
  callerOptions = null;
});

const handler = await loadFunction(
  fileURLToPath(new URL('../index.ts', import.meta.url)),
  { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon' },
  (url, key, options) => {
    if (key === 'anon') { callerOptions = options; return caller; }
    return service;
  },
);
const run = async (req) => { const res = await handler(req); return { status: res.status, body: await res.json() }; };
const valid = { pilot_id: PILOT, what: 'both', reason: 'Pseudo injurieux' };
const quiet = async (fn) => { const o = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = o; } };

test('méthode, jeton et paramètres invalides : rien n’est appelé en base', async () => {
  assert.equal((await run(new Request('https://fn.example/', { method: 'GET' }))).status, 405);
  assert.equal((await run(post(valid, { token: null }))).status, 401);
  user = null;
  assert.equal((await run(post(valid))).status, 401);
  user = { id: 'staff' };
  for (const b of [{ ...valid, pilot_id: 'pas-un-uuid' }, { ...valid, what: 'tout' }, { ...valid, what: undefined }, {}]) {
    const { status, body } = await run(post(b));
    assert.equal(status, 400);
    assert.deepEqual(body, { ok: false, code: 'BAD_REQUEST' });
  }
  assert.equal((await run(post(null, { raw: '{' }))).status, 400);
  assert.ok(!calls.some((c) => c[0] === 'rpc'));
});

test('la base est appelée avec le jeton de l’appelant, pas la clé de service', async () => {
  await run(post(valid, { token: 'jeton-equipe' }));
  assert.equal(callerOptions.global.headers.Authorization, 'Bearer jeton-equipe');
  assert.deepEqual(calls.find((c) => c[0] === 'rpc'), ['rpc', 'admin_reset_pilot_profile', { p_profile: PILOT, p_what: 'both', p_reason: 'Pseudo injurieux' }]);
});

test('réinitialisation réussie : photos supprimées du bucket avatars', async () => {
  const { status, body } = await run(post(valid));
  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true, username: 'Pilote42', avatar_removed: true, files_ok: true });
  assert.deepEqual(calls.find((c) => c[0] === 'remove'), ['remove', 'avatars', ['p/1.jpg', 'p/2.jpg']]);
});

test('pseudo seul : aucun fichier à supprimer', async () => {
  rpcResult = { data: { username: 'Pilote43', avatar_cleared: false, avatar_files: [] }, error: null };
  const { body } = await run(post({ ...valid, what: 'username' }));
  assert.deepEqual(body, { ok: true, username: 'Pilote43', avatar_removed: false, files_ok: true });
  assert.ok(!calls.some((c) => c[0] === 'remove'));
});

test('échec du nettoyage des fichiers : succès signalé avec files_ok à false', async () => {
  removeError = { message: 'storage down' };
  const { status, body } = await quiet(() => run(post(valid)));
  assert.equal(status, 200);
  assert.equal(body.files_ok, false);
  assert.equal(body.avatar_removed, true);
});

test('erreurs de la base traduites en codes', async () => {
  const cases = [
    ['Only the Kart Rivals team can do this', 403, 'FORBIDDEN'],
    ['Only app admins can do this', 403, 'FORBIDDEN'],
    ['Pilot not found', 404, 'NOT_FOUND'],
    ['A reason is required', 400, 'REASON_REQUIRED'],
    ['quelque chose d’autre', 400, 'FAILED'],
  ];
  for (const [message, status, code] of cases) {
    rpcResult = { data: null, error: { message } };
    const res = await quiet(() => run(post(valid)));
    assert.deepEqual([res.status, res.body], [status, { ok: false, code }], message);
  }
  assert.ok(!calls.some((c) => c[0] === 'remove'), 'aucun fichier effacé quand la base a refusé');
});
