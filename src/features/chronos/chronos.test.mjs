import test from 'node:test';
import assert from 'node:assert/strict';
import { parseResults, sectorsMatch } from './parse.ts';
import { analyzeSectors } from './analysis.ts';

// Même mise en page qu'un mail de résultats, noms fictifs.
const MAIL = `Session 20 - 30/12/2026 à 17:59 (Piste Outdoor)
Clt Kart Pilote Tours Secteur 1 Secteur 2 Secteur 3 Meilleur Tour Ecart Moy.
1\t26\tPILOTE UN\t9\t21.563\t23.742\t17.820\t1:03.125\t\t57.140
3\t23\tPILOTE03\t10\t21.469\t23.680\t18.085\t1:03.234\t0.109\t1:04.402
10\t25\tMOI M.\t8\t23.890\t25.973\t20.262\t1:10.125\t7.000\t1:15.951
26 PILOTE UN - 1:04.629 1:03.929 1:04.536 1:05.250 1:04.851 1:03.125
25 MOI M. OUT OUT 1:24.898 1:18.750 1:14.727 1:10.125 1:10.484 1:16.727
Vos temps au tour RT102    Vos dernières sessions RT102
Tour S1 S2 S3 Temps
1 OUT -
2\t29.082\t30.008\t21.684\tOUT\t1:20.774\t10\t30/12/2026\t1:10.125\t8
3 32.172 28.496 24.230 1:24.898
4 25.992 30.180 22.578 1:18.750
5 26.961 27.856 19.910 1:14.727
6 23.890 25.973 20.262 1:10.125
7 23.660 26.285 20.539 1:10.484
8 23.418 29.984 23.325 1:16.727
Meilleurs temps de la semaine
174 KYKS 1:09.976`;

test('lit les tours du pilote, la date, la position et la référence anonyme', () => {
  const r = parseResults(MAIL);
  assert.equal(r.date, '2026-12-30');
  assert.equal(r.label, 'Session 20');
  assert.equal(r.position, 10);
  assert.deepEqual(r.laps.map((l) => l.n), [2, 3, 4, 5, 6, 7, 8]);
  assert.ok(r.laps.every(sectorsMatch));
  assert.deepEqual(r.laps[4], { n: 6, s: [23890, 25973, 20262], ms: 70125 });
  assert.deepEqual(r.reference, { s: [21469, 23680, 17820], ms: 63125 });
});

test('une somme fausse est gardée pour correction ; deux captures se recouvrent sans doublon', () => {
  const r = parseResults('6 23.890 25.973 20.262 1:10.125\n7 23.660 26.285 20.539 1:10.434\n6 23.890 25.973 20.262 1:10.125');
  assert.deepEqual(r.laps.map((l) => [l.n, sectorsMatch(l)]), [[6, true], [7, false]]);
});

test('texte collé une case par ligne', () => {
  const r = parseResults('Vos temps au tour\n2\n29,082\n30,008\n21,684\nOUT\n1:20.774\n3\n32.172\n28.496\n24.230\n1:24.898\nVos dernières sessions');
  assert.deepEqual(r.laps.map((l) => l.ms), [80774, 84898]);
});

test('un texte sans tour ne donne rien', () => {
  assert.deepEqual(parseResults('Bonjour, rendez-vous le 30/12/2026 à 17:59').laps, []);
});

test('analyse : tour idéal, secteur à travailler, écart à la référence', () => {
  const { laps, reference } = parseResults(MAIL);
  const a = analyzeSectors(laps, reference);
  assert.equal(a.bestLapMs, 70125);
  assert.equal(a.idealMs, 23418 + 25973 + 19910);
  assert.deepEqual(a.cleanLaps, [5, 6, 7]);
  assert.equal(a.sectors[0].bestLap, 8);
  assert.equal(a.sectors[1].gapMs, 25973 - 23680);
  assert.equal(a.focus, 0);
  assert.equal(analyzeSectors([]), null);
});
