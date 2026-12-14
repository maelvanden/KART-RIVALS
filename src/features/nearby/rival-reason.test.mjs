import test from 'node:test';
import assert from 'node:assert/strict';
import { rivalReasonText } from './rival-reason.ts';

test('même circuit : nom du circuit, ou formule neutre sans nom', () => {
  assert.equal(rivalReasonText('same_track', 'Bel Air', 1200, 1210), 'Roule aussi à Bel Air · 1200 ELO · ton niveau');
  assert.equal(rivalReasonText('same_track', null, 1200), 'Même circuit favori · 1200 ELO');
});
test('proximité et niveau, avec l’écart quand il est notable', () => {
  assert.equal(rivalReasonText('near', null, 1300, 1200), 'Près de chez toi · 1300 ELO · ±100');
  assert.equal(rivalReasonText('same_level', null, 1190, 1200), '1190 ELO · ton niveau');
});
