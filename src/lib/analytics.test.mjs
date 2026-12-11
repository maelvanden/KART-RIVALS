import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { FUNNEL_STEPS, setAnalyticsSink, track } from './analytics.ts';
import { scrubEvent } from './scrub.ts';

afterEach(() => setAnalyticsSink(null));

test('le parcours va de l’inscription au résultat confirmé, dans l’ordre', () => {
  assert.deepEqual([...FUNNEL_STEPS], ['signup_completed', 'challenge_created', 'challenge_accepted', 'result_submitted', 'match_confirmed']);
});

test('track transmet l’étape et ses propriétés au destinataire', () => {
  const seen = [];
  setAnalyticsSink((event, props) => seen.push([event, props]));
  track('challenge_created');
  track('result_submitted', { format: 'lap_time' });
  assert.deepEqual(seen, [['challenge_created', {}], ['result_submitted', { format: 'lap_time' }]]);
});

test('sans destinataire (démo, développement, DSN absent), track ne fait rien', () => {
  assert.doesNotThrow(() => track('signup_completed'));
});

test('un destinataire qui échoue ne casse jamais l’action du pilote', () => {
  setAnalyticsSink(() => { throw new Error('Sentry hors ligne'); });
  assert.doesNotThrow(() => track('match_confirmed'));
});

test('scrubEvent ne garde que l’identifiant du compte', () => {
  const event = scrubEvent({ message: 'boom', user: { id: 'u1', username: 'maxime', email: 'a@b.fr', ip_address: '1.2.3.4' } });
  assert.deepEqual(event.user, { id: 'u1' });
  assert.equal(event.message, 'boom');
});

test('scrubEvent retire l’utilisateur sans identifiant, les cookies et les en-têtes', () => {
  const event = scrubEvent({ user: { email: 'a@b.fr' }, request: { url: 'x', cookies: { s: '1' }, headers: { Authorization: 'Bearer t' } } });
  assert.equal(event.user, undefined);
  assert.deepEqual(event.request, { url: 'x' });
  assert.deepEqual(scrubEvent({ a: 1 }), { a: 1 });
});
