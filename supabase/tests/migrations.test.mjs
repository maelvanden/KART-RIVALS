import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';

// Le déploiement (supabase-deploy.yml) suit les migrations par leur numéro (le début du nom, avant le premier « _ ») :
// deux fichiers au même numéro, et le second est ignoré en silence en production.
test('chaque migration a un numéro unique', () => {
  const dir = new URL('../migrations/', import.meta.url);
  const versions = readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => f.split('_')[0]);
  const duplicated = versions.filter((v, i) => versions.indexOf(v) !== i);
  assert.deepEqual([...new Set(duplicated)], [], `numéros en double : ${[...new Set(duplicated)].join(', ')}`);
});

test('les numéros de migration sont composés de 14 chiffres', () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql'))) {
    assert.match(f.split('_')[0], /^\d{14}$/, f);
  }
});
