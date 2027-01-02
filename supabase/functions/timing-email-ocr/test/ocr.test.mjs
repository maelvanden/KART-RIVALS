import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadFunction, post } from '../../_test/harness.mjs';

let user = { id: 'p1' };
let scans = 1;
const handler = await loadFunction(
  fileURLToPath(new URL('../index.ts', import.meta.url)),
  { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'service', OCR_SPACE_API_KEY: 'ocr-key' },
  () => ({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    rpc: async () => ({ data: scans, error: null }),
  }),
);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]).toString('base64');
const call = async (body, options) => {
  const res = await handler(post(body, options));
  return [res.status, await res.json()];
};

test('renvoie le texte lu', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ParsedResults: [{ ParsedText: '6 23.890' }] }));
  assert.deepEqual(await call({ image: jpeg }), [200, { text: '6 23.890' }]);
});

test('refuse sans connexion, hors JPEG, et au-delà du quota du jour', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  assert.equal((await call({ image: jpeg }, { token: null }))[0], 401);
  assert.equal((await call({ image: Buffer.from('png').toString('base64') }))[0], 400);
  scans = 11;
  assert.deepEqual(await call({ image: jpeg }), [429, { code: 'TOO_MANY_SCANS' }]);
  assert.equal(fetch.mock.callCount(), 0);
});
