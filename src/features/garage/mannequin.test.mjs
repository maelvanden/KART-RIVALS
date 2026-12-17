import test from 'node:test';
import assert from 'node:assert/strict';
import { MANNEQUIN_PIECES, MANNEQUIN_RATIO, pieceRect } from './mannequin.ts';

test('les cinq équipements sont portés, gants et bottines par paire', () => {
  const count = (slot) => MANNEQUIN_PIECES.filter((p) => p.slot === slot).length;
  assert.deepEqual(
    ['helmet', 'suit', 'gloves', 'shoes', 'rib_protector'].map(count),
    [1, 1, 2, 2, 1],
  );
});

test('chaque paire est symétrique : un côté retourné, l’autre non, à égale distance du centre', () => {
  for (const slot of ['gloves', 'shoes']) {
    const [a, b] = MANNEQUIN_PIECES.filter((p) => p.slot === slot);
    assert.notEqual(!!a.mirrored, !!b.mirrored);
    assert.equal(a.size, b.size);
    assert.equal(a.y, b.y);
    assert.ok(Math.abs(Math.abs(50 - (a.x + a.size / 2)) - Math.abs(b.x + b.size / 2 - 50)) < 1e-9);
  }
});

test('aucune pièce ne sort du cadre', () => {
  for (const p of MANNEQUIN_PIECES) {
    assert.ok(p.x >= 0 && p.x + p.size <= 100, `${p.slot} déborde en largeur`);
    assert.ok(p.y >= 0 && p.y + p.size <= 100 * MANNEQUIN_RATIO, `${p.slot} déborde en hauteur`);
  }
});

test('le casque est au-dessus de tout, les bottines tout en bas', () => {
  const top = (slot) => Math.min(...MANNEQUIN_PIECES.filter((p) => p.slot === slot).map((p) => p.y));
  assert.ok(top('helmet') < top('suit'));
  assert.ok(top('shoes') > top('suit'));
  assert.equal(MANNEQUIN_PIECES.at(-1).slot, 'helmet', 'le casque est dessiné en dernier');
});

test('position en pixels : proportionnelle à la largeur', () => {
  const r = pieceRect({ slot: 'helmet', size: 44, x: 28, y: 2 }, 200);
  assert.ok(Math.abs(r.left - 56) < 1e-9 && Math.abs(r.top - 4) < 1e-9 && Math.abs(r.size - 88) < 1e-9);
});
