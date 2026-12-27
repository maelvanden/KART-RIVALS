import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('chaque équipement du garage a ses teintes sur le pilote 3D', () => {
  const art = readFileSync(new URL('./art.ts', import.meta.url), 'utf8').split('gearArtFlat')[0];
  const driver = readFileSync(new URL('./driver.ts', import.meta.url), 'utf8');
  const ids = [...art.matchAll(/'([a-z]+-[a-z]+)': require/g)].map((m) => m[1]);
  assert.ok(ids.length >= 45);
  for (const id of ids) assert.ok(driver.includes(`'${id}': ['#`), `${id} : teintes absentes de driver.ts`);
});
