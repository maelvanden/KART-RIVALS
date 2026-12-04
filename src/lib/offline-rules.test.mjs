// Mode hors ligne : reconnaissance des erreurs réseau et requêtes gardées sur le téléphone. Lancer : npm test
import assert from 'node:assert/strict';
import test from 'node:test';

import { isNetworkError, isPersistableKey, OFFLINE_MESSAGE } from './offline-rules.ts';

test('isNetworkError reconnaît les coupures réseau (iOS, Android, web, Supabase)', () => {
  for (const message of [
    'TypeError: Network request failed',
    'Failed to fetch',
    'Load failed',
    'NetworkError when attempting to fetch resource.',
    'The Internet connection appears to be offline.',
    OFFLINE_MESSAGE,
  ]) {
    assert.equal(isNetworkError(new Error(message)), true, message);
  }
  assert.equal(isNetworkError({ message: '', details: 'TypeError: fetch failed' }), true, 'détail d’une erreur Supabase');
});

test('isNetworkError ignore les erreurs du serveur', () => {
  for (const error of [
    new Error('Challenge not found'),
    new Error('canceling statement due to statement timeout'),
    { message: 'new row violates row-level security policy', code: '42501' },
    null,
    'Network request failed',
  ]) {
    assert.equal(isNetworkError(error), false, String(error?.message ?? error));
  }
});

test('isPersistableKey garde les données du pilote, pas l’administration ni les liens qui expirent', () => {
  for (const key of [['profile', 'me'], ['elo-history', 'bounties', 'all'], ['tracks'], ['leaderboard', 'national'], ['admin-roles']]) {
    assert.equal(isPersistableKey(key), true, key.join('/'));
  }
  for (const key of [['admin-pilots'], ['admin-journal', {}], ['app-admins'], ['ticket-url', 's1'], ['radio-photo', 'p'], ['bounty-code', 'b'], ['search-pilots', 'ma'], [42], []]) {
    assert.equal(isPersistableKey(key), false, JSON.stringify(key));
  }
});
