// Résultats PRL : temps au tour, barème de points et import depuis Excel. Lancer : npm test
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_POINTS_SCALE,
  formatLapTime,
  parseLapTime,
  parsePointsScale,
  parseResultsText,
  pointsFor,
} from './results-utils.ts';

test('parseLapTime lit les formats courants', () => {
  assert.equal(parseLapTime('1:23.456'), 83_456);
  assert.equal(parseLapTime('1:23,456'), 83_456);
  assert.equal(parseLapTime('83.456'), 83_456);
  assert.equal(parseLapTime(' 47.3 '), 47_300);
  assert.equal(parseLapTime('47.31'), 47_310);
  assert.equal(parseLapTime('62'), 62_000);
});

test('parseLapTime refuse le vide, l’illisible et l’improbable', () => {
  for (const bad of ['', '   ', null, undefined, 'abc', '1:2:3', '47.3456', '0.5', '25:00.000']) {
    assert.equal(parseLapTime(bad), null, `« ${bad} » doit être refusé`);
  }
});

test('formatLapTime affiche toujours les minutes et les millièmes', () => {
  assert.equal(formatLapTime(83_456), '1:23.456');
  assert.equal(formatLapTime(47_005), '0:47.005');
  assert.equal(formatLapTime(600_000), '10:00.000');
  assert.equal(formatLapTime(0), '—');
  assert.equal(formatLapTime(null), '—');
  assert.equal(parseLapTime(formatLapTime(91_234)), 91_234, 'aller-retour');
});

test('pointsFor suit le barème F1 et ne donne rien aux non-classés', () => {
  assert.deepEqual(DEFAULT_POINTS_SCALE, [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]);
  assert.equal(pointsFor(1, 'finished', DEFAULT_POINTS_SCALE), 25);
  assert.equal(pointsFor(10, 'finished', DEFAULT_POINTS_SCALE), 1);
  assert.equal(pointsFor(11, 'finished', DEFAULT_POINTS_SCALE), 0, 'hors barème');
  assert.equal(pointsFor(1, 'dnf', DEFAULT_POINTS_SCALE), 0, 'abandon');
  assert.equal(pointsFor(1, 'dsq', DEFAULT_POINTS_SCALE), 0, 'disqualifié');
  assert.equal(pointsFor(2, 'finished', [10, 5]), 5, 'barème personnalisé');
});

test('parsePointsScale accepte espaces, virgules et points-virgules', () => {
  assert.deepEqual(parsePointsScale('25 18 15 12'), [25, 18, 15, 12]);
  assert.deepEqual(parsePointsScale('25,18,15'), [25, 18, 15]);
  assert.deepEqual(parsePointsScale(' 10 ; 5 ; 0 '), [10, 5, 0]);
  assert.equal(parsePointsScale(''), null);
  assert.equal(parsePointsScale('25 dix'), null);
  assert.equal(parsePointsScale('25 -1'), null);
  assert.equal(parsePointsScale('2.5'), null);
  assert.equal(parsePointsScale(Array(31).fill('1').join(' ')), null, '30 positions au plus');
});

test('import Excel avec en-têtes, colonnes dans le désordre', () => {
  const text = [
    'Pilote\tPos\tMeilleur tour\tÉcurie\tStatut',
    'Max\t2\t1:24.100\tBlue\t',
    'Léa\t1\t1:23.456\tRed\t',
    'Tom\tDNF\t\tRed\tDNF',
  ].join('\n');
  const { rows, warnings } = parseResultsText(text);
  assert.deepEqual(warnings, []);
  assert.deepEqual(rows, [
    { driver_name: 'Léa', team: 'Red', best_lap: '1:23.456', status: 'finished' },
    { driver_name: 'Max', team: 'Blue', best_lap: '1:24.100', status: 'finished' },
    { driver_name: 'Tom', team: 'Red', best_lap: '', status: 'dnf' },
  ]);
});

test('import sans en-têtes : [Pos], Pilote, Écurie, Meilleur tour, Statut', () => {
  const withPos = parseResultsText('2;Max;Blue;84.1\n1;Léa;Red;83.456\n3;Tom;Red;;DSQ');
  assert.deepEqual(
    withPos.rows.map((r) => [r.driver_name, r.best_lap, r.status]),
    [
      ['Léa', '83.456', 'finished'],
      ['Max', '84.1', 'finished'],
      ['Tom', '', 'dsq'],
    ],
  );
  const noPos = parseResultsText('Léa,Red,83.456\nMax,Blue,84.100');
  assert.deepEqual(
    noPos.rows.map((r) => r.driver_name),
    ['Léa', 'Max'],
    'sans position : ordre du texte',
  );
});

test('import : lignes vides, guillemets et espaces tolérés', () => {
  const { rows } = parseResultsText('\r\n"Pos","Pilote","Team"\r\n\r\n"1","  Léa   Dupont ","Red"\r\n');
  assert.deepEqual(rows, [{ driver_name: 'Léa Dupont', team: 'Red', best_lap: '', status: 'finished' }]);
});

test('import : temps illisible signalé, doublon ignoré, non-classés à la fin', () => {
  const { rows, warnings } = parseResultsText('Pos\tPilote\tBT\nABD\tTom\t\n2\tMax\tvite\n1\tLéa\t47.3\n3\tlÉa\t48.0');
  assert.deepEqual(
    rows.map((r) => [r.driver_name, r.best_lap, r.status]),
    [
      ['Léa', '47.3', 'finished'],
      ['Max', '', 'finished'],
      ['Tom', '', 'dnf'],
    ],
  );
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /Temps illisible pour Max/);
  assert.match(warnings[1], /apparaît deux fois/);
});

test('import : rien à importer, aucun pilote, plus de 60 pilotes', () => {
  assert.deepEqual(parseResultsText('  \n '), { rows: [], warnings: ['Rien à importer : colle les cellules copiées depuis Excel.'] });
  assert.match(parseResultsText('Pilote\tPos\n\t1').warnings.at(-1), /Aucun pilote reconnu/);
  const many = Array.from({ length: 65 }, (_, i) => `${i + 1}\tPilote${i + 1}`).join('\n');
  const { rows, warnings } = parseResultsText(many);
  assert.equal(rows.length, 60);
  assert.equal(rows[59].driver_name, 'Pilote60');
  assert.match(warnings.at(-1), /Plus de 60 pilotes/);
});
