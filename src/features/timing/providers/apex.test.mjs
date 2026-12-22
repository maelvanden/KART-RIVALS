import test from 'node:test';
import assert from 'node:assert/strict';
import { attachLastRaceLaps, buildApexScan, hasMoreApexPages, parseApexDate, parseApexLap, parseApexLastRace, parseApexResultsPage } from './apex.ts';
import { toImportRow } from '../types.ts';

const kart = '<td class="kart"><span class="kart_chip" style="background-color: #000080; color: #FFFFFF;">Adult</span></td>';
const tr = (id, rank, name, date, time) =>
  `<tr class="rank_${rank}" data-session_id="${id}" data-session_rank="${rank}" data-sex="1" onclick="member_show_session(this)"><td class="rank"><span>${rank}</span></td>${kart}<td class="track">KARTING</td><td class="race"><span class="race_type" data-type="session"></span><span class="name">${name}</span></td><td class="date">${date}</td><td class="value">${time}</td></tr>`;

// Les 10 premières lignes du tableau réel d'un centre Apex (Inwall Kart), page 1 sur 3.
const PAGE = `<div class="my_results_table"><table class="ranking_table member_results" data-result_number="29" data-first_result="1" data-last_result="10"><thead><tr><th class="rank">Clt</th></tr></thead><tbody>${[
  tr(39228, 1, 'Session 42 - 18:12', '17 oct 2026', '43.522'),
  tr(39226, 4, 'Session 40 - 17:48', '17 oct 2026', '45.329'),
  tr(39224, 1, 'Session 38 - 17:24', '17 oct 2026', '43.605'),
  tr(33751, 2, 'Session 41 - 18:00', '2 déc 2025', '44.136'),
  tr(33749, 2, 'Session 39 - 17:36', '2 déc 2025', '44.292'),
  tr(32175, 2, 'Session 64 - 22:36', '12 sept 2025', '45.174'),
  tr(32173, 1, 'Session 62 - 22:12', '12 sept 2025', '44.599'),
  tr(29331, 2, 'Session 35 - 16:48', '18 avr 2025', '44.319'),
  tr(28676, 5, 'Session 33 - 16:24', '16 mars 2025', '47.656'),
  tr(26556, 2, 'Session 41 - 18:00', '19 nov 2024', '44.414'),
].join('')}</tbody></table><nav class="ranking_pagination"></nav></div>`;

test('dates françaises d’Apex, mois abrégés compris', () => {
  assert.equal(parseApexDate('17 oct 2026'), '2026-10-17');
  assert.equal(parseApexDate('2 déc 2025'), '2025-12-02');
  assert.equal(parseApexDate('12 sept 2025'), '2025-09-12');
  assert.equal(parseApexDate('16 mars 2025'), '2025-03-16');
  assert.equal(parseApexDate('3 févr. 2026'), '2026-02-03');
  assert.equal(parseApexDate('5 août 2025'), '2025-08-05');
  assert.equal(parseApexDate('31 nov 2025'), null, 'une date inexistante est refusée');
  assert.equal(parseApexDate('bientôt'), null);
});

test('temps au tour : secondes, et minutes pour les tours longs', () => {
  assert.equal(parseApexLap('43.522'), 43522);
  assert.equal(parseApexLap('1:02.345'), 62345);
  assert.equal(parseApexLap('44,1'), 44100);
  assert.equal(parseApexLap('--'), null);
  assert.equal(parseApexLap(''), null);
});

test('page réelle : 10 sessions lues avec leur identifiant Apex, rien d’inventé', () => {
  const page = parseApexResultsPage(PAGE);
  assert.equal(page.sessions.length, 10);
  assert.deepEqual(page.skipped, []);
  assert.deepEqual(page.sessions[0], { key: '39228', label: 'Session 42 - 18:12', date: '2026-10-17', kart: 'Adult', position: 1, bestLapMs: 43522 });
  assert.equal(page.sessions[1].position, 4);
  assert.equal(page.sessions[8].bestLapMs, 47656);
  assert.ok(page.sessions.every((s) => s.lapsMs === undefined && s.lapCount === undefined), 'les tours ne sont pas déduits du tableau');
});

test('deux sessions de même nom à des dates différentes ont des clés différentes', () => {
  const { sessions } = parseApexResultsPage(PAGE);
  const same = sessions.filter((s) => s.label === 'Session 41 - 18:00');
  assert.equal(same.length, 2);
  assert.notEqual(same[0].key, same[1].key);
  assert.equal(new Set(sessions.map((s) => s.key)).size, 10);
});

test('pagination : 29 résultats, 10 par page', () => {
  const page = parseApexResultsPage(PAGE);
  assert.deepEqual([page.total, page.firstResult, page.lastResult], [29, 1, 10]);
  assert.equal(hasMoreApexPages(page), true);
  assert.equal(hasMoreApexPages({ ...page, lastResult: 29 }), false);
});

test('ligne illisible : ignorée et signalée, les autres sont conservées', () => {
  const html = PAGE.replace('43.522', '--').replace('2 déc 2025', 'hier');
  const page = parseApexResultsPage(html);
  assert.equal(page.sessions.length, 8);
  assert.deepEqual(page.skipped.map((s) => s.reason).sort(), ['date illisible', 'meilleur temps illisible']);
});

test('page vide ou changée : aucune session, pas d’erreur', () => {
  assert.deepEqual(parseApexResultsPage('<div class="my_results_table"></div>').sessions, []);
  assert.deepEqual(parseApexResultsPage('<html>autre chose</html>').sessions, []);
});

test('une session devient une ligne d’import au format de la base', () => {
  const [first] = parseApexResultsPage(PAGE).sessions;
  assert.deepEqual(toImportRow(first), {
    key: '39228', label: 'Session 42 - 18:12', date: '2026-10-17', kart: 'Adult', position: 1, best_lap_ms: 43522,
    lap_count: undefined, laps_ms: undefined,
  });
});

// Extrait réel de la configuration de la page de profil (tours de la dernière course).
const CONFIG = `var member_config = {
\t\t\tmember_id: "139993",
\t\t\tlast_race: {"laps":[[1,47481],[2,47452],[3,44843],[4,48505],[5,44860],[6,45117],[7,44952],[8,45720],[9,46118],[10,45582],[11,45658],[12,44534],[13,43522]],"best_time_millisecond":43522},
\t\t\tshare: null\t\t};`;

test('dernière course : les 13 tours sont lus dans la configuration de la page', () => {
  const race = parseApexLastRace(CONFIG);
  assert.equal(race.lapsMs.length, 13);
  assert.deepEqual([race.lapsMs[0], race.lapsMs[12], race.bestMs], [47481, 43522, 43522]);
});

test('les tours sont rattachés à la session la plus récente, si le meilleur temps correspond', () => {
  const { sessions } = parseApexResultsPage(PAGE);
  const out = attachLastRaceLaps(sessions, parseApexLastRace(CONFIG));
  assert.equal(out[0].lapCount, 13);
  assert.equal(out[0].lapsMs[12], 43522);
  assert.ok(out.slice(1).every((s) => s.lapsMs === undefined), 'les autres sessions n’ont pas de tours');
  // Meilleur temps différent : on ne sait pas de quelle session il s’agit, on ne rattache rien.
  const other = attachLastRaceLaps(sessions, { ...parseApexLastRace(CONFIG), bestMs: 43000 });
  assert.ok(other.every((s) => s.lapsMs === undefined));
});

test('configuration absente ou changée : aucun tour, pas d’erreur', () => {
  assert.equal(parseApexLastRace('<html></html>'), null);
  assert.equal(parseApexLastRace('last_race: {"laps":[[1,47481],[3,44843]],"best_time_millisecond":44843}\n'), null, 'numérotation cassée');
  assert.equal(parseApexLastRace('last_race: {"laps":[[1,12]],"best_time_millisecond":12}\n'), null, 'temps absurde');
  assert.equal(parseApexLastRace('last_race: null,\n'), null);
});

test('plusieurs pages : sessions fusionnées sans doublon, import marqué complet seulement si tout est lu', () => {
  const page2 = PAGE.replace('data-first_result="1" data-last_result="10"', 'data-first_result="11" data-last_result="20"');
  const partial = buildApexScan([PAGE, page2], null);
  assert.equal(partial.sessions.length, 10, 'les mêmes sessions relues ne comptent qu’une fois');
  assert.equal(partial.complete, false, '10 sessions lues sur 29 annoncées');
  assert.equal(partial.total, 29);
  const small = buildApexScan([PAGE.replace('data-result_number="29"', 'data-result_number="10"')], null);
  assert.equal(small.complete, true);
});

test('le scan rattache les tours de la dernière course à la session la plus récente', () => {
  const scan = buildApexScan([PAGE], { laps: [[1, 47481], [2, 43522]], best_time_millisecond: 43522 });
  assert.equal(scan.sessions[0].lapCount, 2);
  assert.equal(buildApexScan([PAGE], { laps: 'nimporte quoi' }).sessions[0].lapsMs, undefined);
});
