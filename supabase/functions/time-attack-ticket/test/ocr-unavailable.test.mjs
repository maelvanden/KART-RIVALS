import test from 'node:test';
import assert from 'node:assert/strict';
import { post } from '../../_test/harness.mjs';
import { SESSION, PATH, TRACK, PILOT, makeState, load } from './helpers.mjs';

// La clé OCR est lue au chargement du module : ce cas a son propre fichier (donc son propre processus).
test('sans clé OCR_SPACE_API_KEY : 503 OCR_UNAVAILABLE, sans consommer de tentative', async () => {
  const state = makeState();
  const now = Date.now();
  state.session = { id: SESSION, pilot_id: PILOT, status: 'on_track', check_in_at: new Date(now - 60_000).toISOString(), deadline_at: new Date(now + 600_000).toISOString(), track: TRACK };
  const handler = await load(state, { OCR_SPACE_API_KEY: '' });
  const res = await handler(post({ session_id: SESSION, ticket_path: PATH, ticket_name: 'Dupont', best_lap_ms: 35123 }));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, 'OCR_UNAVAILABLE');
  assert.ok(!state.calls.some((c) => c[0] === 'rpc'));
});
