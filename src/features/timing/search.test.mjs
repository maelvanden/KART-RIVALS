import test from 'node:test';
import assert from 'node:assert/strict';
import { searchTimingTracks } from './search.ts';

const tracks = [
  { id: 'a', name: 'Base US Karting', city: 'Étrechet', postal_code: '36120' },
  { id: 'b', name: 'Karting de Loudun', city: 'Bournand', postal_code: '86120' },
  { id: 'c', name: 'Circuit de l’Indre', city: 'Clion', postal_code: '36700' },
  { id: 'd', name: 'Sans ville', city: null, postal_code: null },
];
const ids = (query, home = null) => searchTimingTracks(tracks, query, home).map((t) => t.id);

test('recherche vide : tout, le circuit favori en tête, l’ordre des autres conservé', () => {
  assert.deepEqual(ids(''), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids('   ', 'c'), ['c', 'a', 'b', 'd']);
});

test('par nom, ville ou code postal, sans accents ni majuscules, mots dans le désordre', () => {
  assert.deepEqual(ids('ETRECHET'), ['a']);
  assert.deepEqual(ids('loudun karting'), ['b']);
  assert.deepEqual(ids("circuit l'indre"), ['c']);
  assert.deepEqual(ids('36'), ['a', 'c']);
  assert.deepEqual(ids('36', 'c'), ['c', 'a']);
  assert.deepEqual(ids('monaco'), []);
});
