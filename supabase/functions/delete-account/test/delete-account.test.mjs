import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadFunction, post } from '../../_test/harness.mjs';

const USER = '11111111-1111-4111-8111-111111111111';

// État du faux client Supabase, réinitialisé avant chaque test.
let calls, user, rpcResult, deleteError, removeError;
const client = {
  auth: {
    getUser: async (token) => { calls.push(['getUser', token]); return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } }; },
    admin: { deleteUser: async (id) => { calls.push(['deleteUser', id]); return { error: deleteError }; } },
  },
  rpc: async (name, args) => { calls.push(['rpc', name, args]); return rpcResult; },
  storage: { from: (bucket) => ({ remove: async (paths) => { calls.push(['remove', bucket, paths]); return { error: removeError }; } }) },
};
beforeEach(() => {
  calls = [];
  user = { id: USER };
  rpcResult = { data: [], error: null };
  deleteError = null;
  removeError = null;
});

const handler = await loadFunction(
  fileURLToPath(new URL('../index.ts', import.meta.url)),
  { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'service' },
  () => client,
);
const run = async (req) => { const res = await handler(req); return { status: res.status, body: await res.json().catch(() => null), res }; };

test('OPTIONS : réponse CORS sans rien appeler', async () => {
  const res = await handler(new Request('https://fn.example/', { method: 'OPTIONS' }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(calls.length, 0);
});

test('seule la méthode POST est acceptée', async () => {
  const { status, body } = await run(new Request('https://fn.example/', { method: 'GET' }));
  assert.equal(status, 405);
  assert.deepEqual(body, { ok: false, code: 'BAD_REQUEST' });
});

test('sans jeton ou avec un jeton invalide : 401 et rien n’est supprimé', async () => {
  assert.equal((await run(post({ confirm: 'SUPPRIMER' }, { token: null }))).status, 401);
  user = null;
  const { status, body } = await run(post({ confirm: 'SUPPRIMER' }));
  assert.equal(status, 401);
  assert.deepEqual(body, { ok: false, code: 'UNAUTHORIZED' });
  assert.deepEqual(calls.map((c) => c[0]), ['getUser']);
});

test('la confirmation « SUPPRIMER » est exigée, telle quelle', async () => {
  for (const b of [{}, { confirm: 'supprimer' }, { confirm: true }, { confirm: 'SUPPRIMER ' }]) {
    const { status, body } = await run(post(b));
    assert.equal(status, 400);
    assert.deepEqual(body, { ok: false, code: 'BAD_REQUEST' });
  }
  assert.equal((await run(post(null, { raw: 'pas du json' }))).status, 400);
  assert.ok(!calls.some((c) => c[0] === 'rpc' || c[0] === 'deleteUser'));
});

test('suppression : préparation en base, fichiers effacés par bucket, puis utilisateur supprimé', async () => {
  rpcResult = { data: [{ bucket: 'avatars', path: 'a.jpg' }, { bucket: 'tickets', path: 't1' }, { bucket: 'avatars', path: 'b.jpg' }], error: null };
  const { status, body } = await run(post({ confirm: 'SUPPRIMER' }));
  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true });
  assert.deepEqual(calls.slice(1), [
    ['rpc', 'prepare_account_deletion', { p_profile: USER }],
    ['remove', 'avatars', ['a.jpg', 'b.jpg']],
    ['remove', 'tickets', ['t1']],
    ['deleteUser', USER],
  ]);
});

test('les fichiers sont effacés par lots de 1 000 chemins', async () => {
  rpcResult = { data: Array.from({ length: 2500 }, (_, i) => ({ bucket: 'tickets', path: `f${i}` })), error: null };
  assert.equal((await run(post({ confirm: 'SUPPRIMER' }))).status, 200);
  const removes = calls.filter((c) => c[0] === 'remove');
  assert.deepEqual(removes.map((c) => c[2].length), [1000, 1000, 500]);
});

test('une erreur de nettoyage du stockage n’empêche pas la suppression du compte', async () => {
  rpcResult = { data: [{ bucket: 'avatars', path: 'a.jpg' }], error: null };
  removeError = { message: 'storage down' };
  const orig = console.error; console.error = () => {};
  try {
    const { status } = await run(post({ confirm: 'SUPPRIMER' }));
    assert.equal(status, 200);
  } finally { console.error = orig; }
  assert.ok(calls.some((c) => c[0] === 'deleteUser'));
});

test('dernier admin de l’appli : 409 LAST_ADMIN, aucun fichier ni compte touché', async () => {
  rpcResult = { data: null, error: { message: 'Cannot delete the last app admin' } };
  const { status, body } = await run(post({ confirm: 'SUPPRIMER' }));
  assert.equal(status, 409);
  assert.deepEqual(body, { ok: false, code: 'LAST_ADMIN' });
  assert.ok(!calls.some((c) => c[0] === 'remove' || c[0] === 'deleteUser'));
});

test('une autre erreur de préparation ou de suppression remonte (rien n’est présenté comme réussi)', async () => {
  rpcResult = { data: null, error: new Error('boom') };
  await assert.rejects(handler(post({ confirm: 'SUPPRIMER' })), /boom/);
  rpcResult = { data: [], error: null };
  deleteError = new Error('auth down');
  await assert.rejects(handler(post({ confirm: 'SUPPRIMER' })), /auth down/);
});
