import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];

/** Tournoi de `size` places ; `elos` = ELO des pilotes dans l'ordre d'inscription (le premier est l'organisateur). */
async function tournament(size, elos) {
  const track = await t.track();
  const pilots = [];
  for (let i = 0; i < elos.length; i++) pilots.push(await t.pilot(`tn_${Math.random().toString(36).slice(2, 8)}_${i}`, elos[i]));
  await t.as(pilots[0]);
  const { id } = await one('select create_tournament($1, $2, $3) as id', [track, `Coupe ${size} ${Math.random().toString(36).slice(2, 6)}`, size]);
  for (const p of pilots.slice(1)) {
    await t.as(p);
    await t.db.query('select join_tournament($1)', [id]);
  }
  return { id, pilots, track };
}

const matches = async (id) => (await t.db.query('select * from tournament_matches where tournament_id = $1 order by round, slot', [id])).rows;
const tstatus = async (id) => one('select * from tournaments where id = $1', [id]);

/** Fait jouer le duel du tableau : `winner` gagne (saisie par le challenger, confirmée par l'adversaire). */
async function playDuel(tm, winner) {
  const c = await one('select * from challenges where id = $1', [tm.challenge_id]);
  const challengerWins = c.challenger_id === winner;
  await t.as(c.challenger_id);
  const { id } = await one('select * from submit_match_result($1, $2::smallint, $3::smallint)', [c.id, challengerWins ? 1 : 2, challengerWins ? 2 : 1]);
  await t.as(c.opponent_id);
  await t.db.query('select * from confirm_match($1)', [id]);
}

test('ordre du tableau : les deux meilleures têtes de série ne se croisent qu’en finale', async () => {
  assert.deepEqual((await one('select tournament_seed_order(8) as o')).o, [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual((await one('select tournament_seed_order(4) as o')).o, [1, 4, 2, 3]);
  const o16 = (await one('select tournament_seed_order(16) as o')).o;
  assert.equal(new Set(o16).size, 16);
  assert.equal(o16[0], 1);
  assert.equal(o16[1], 16);
});

test('nombre de tours, libellés et minimum de pilotes pour lancer', async () => {
  assert.deepEqual((await t.db.query('select tournament_rounds(s) as r from unnest(array[4, 8, 16, 32]) s')).rows.map((r) => r.r), [2, 3, 4, 5]);
  assert.equal((await one('select tournament_round_label(3, 3) as l')).l, 'Finale');
  assert.equal((await one('select tournament_round_label(2, 3) as l')).l, 'Demi-finale');
  assert.deepEqual((await t.db.query('select tournament_min_pilots(s) as m from unnest(array[4, 8, 16, 32]) s')).rows.map((r) => r.m), [3, 4, 9, 17]);
});

test('création : taille autorisée, nom valide, organisateur inscrit', async () => {
  const track = await t.track();
  const org = await t.pilot('tn_org');
  await t.as(org);
  await assert.rejects(t.db.query("select create_tournament($1, 'Coupe', 6)", [track]), /4, 8, 16 or 32/);
  await assert.rejects(t.db.query("select create_tournament($1, 'ab', 8)", [track]), /3 to 60/);
  const { id } = await one("select create_tournament($1, 'Coupe valide', 8) as id", [track]);
  assert.equal((await one('select count(*)::int as n from tournament_entries where tournament_id = $1 and pilot_id = $2', [id, org])).n, 1);
  assert.equal((await tstatus(id)).status, 'registration');
});

test('inscription : doublon, tournoi complet et tournoi clos refusés', async () => {
  const track = await t.track();
  const org = await t.pilot('tn_full_org');
  await t.as(org);
  const { id } = await one("select create_tournament($1, 'Petit tableau', 4) as id", [track]);
  await assert.rejects(t.db.query('select join_tournament($1)', [id]), /Already registered/);
  for (let i = 0; i < 3; i++) { const p = await t.pilot(`tn_full_${i}`); await t.as(p); await t.db.query('select join_tournament($1)', [id]); }
  assert.equal((await tstatus(id)).status, 'running'); // tableau complet : tirage automatique
  const late = await t.pilot('tn_late');
  await t.as(late);
  await assert.rejects(t.db.query('select join_tournament($1)', [id]), /closed|full/);
});

test('tableau complet : tirage par ELO, 1er contre 4e et 2e contre 3e, duels créés', async () => {
  const { id, pilots } = await tournament(4, [1100, 1400, 1300, 1200]);
  const t1 = await tstatus(id);
  assert.equal(t1.status, 'running');
  const round1 = (await matches(id)).filter((m) => m.round === 1);
  assert.equal(round1.length, 2);
  const [m0, m1] = round1;
  assert.deepEqual([m0.pilot_a, m0.pilot_b], [pilots[1], pilots[0]]); // 1400 contre 1100
  assert.deepEqual([m1.pilot_a, m1.pilot_b], [pilots[2], pilots[3]]); // 1300 contre 1200
  assert.ok(m0.challenge_id && m1.challenge_id);
  const c = await one('select status::text, tournament_id from challenges where id = $1', [m0.challenge_id]);
  assert.deepEqual([c.status, c.tournament_id], ['accepted', id]);
});

test('le vainqueur d’un duel monte ; la finale se lance quand les deux demies sont jouées', async () => {
  const { id, pilots } = await tournament(4, [1100, 1400, 1300, 1200]);
  let ms = await matches(id);
  await playDuel(ms[0], pilots[0]); // l'outsider 1100 bat 1400
  ms = await matches(id);
  const final = ms.find((m) => m.round === 2);
  assert.equal(final.pilot_a, pilots[0]);
  assert.equal(final.challenge_id, null); // l'autre demi n'est pas jouée
  await playDuel(ms[1], pilots[2]);
  const final2 = (await matches(id)).find((m) => m.round === 2);
  assert.ok(final2.challenge_id, 'la finale doit avoir son duel');
  assert.deepEqual(new Set([final2.pilot_a, final2.pilot_b]), new Set([pilots[0], pilots[2]]));
});

test('finale jouée : champion, finaliste, 300 et 100 points, tournoi terminé', async () => {
  const { id, pilots } = await tournament(4, [1100, 1400, 1300, 1200]);
  let ms = await matches(id);
  await playDuel(ms[0], pilots[1]);
  await playDuel(ms[1], pilots[2]);
  const final = (await matches(id)).find((m) => m.round === 2);
  const beforeChamp = await t.points(pilots[1]);
  const beforeRunner = await t.points(pilots[2]);
  await playDuel(final, pilots[1]);
  const done = await tstatus(id);
  assert.equal(done.status, 'completed');
  assert.equal(done.champion_id, pilots[1]);
  assert.equal(done.runner_up_id, pilots[2]);
  const gained = async (p) => (await one("select coalesce(sum(amount), 0)::int as s from point_transactions where profile_id = $1 and reason = 'tournament'", [p])).s;
  assert.equal(await gained(pilots[1]), 300);
  assert.equal(await gained(pilots[2]), 100);
  assert.ok((await t.points(pilots[1])) > beforeChamp && (await t.points(pilots[2])) > beforeRunner);
});

test('un duel de tableau ne peut pas finir sur une égalité', async () => {
  const { id, pilots } = await tournament(4, [1000, 1000, 1000, 1000]);
  const [m] = await matches(id);
  const c = await one('select * from challenges where id = $1', [m.challenge_id]);
  await t.as(c.challenger_id);
  await assert.rejects(t.db.query('select * from submit_match_result($1, 1::smallint, 1::smallint)', [c.id]), /cannot end in a tie/);
});

test('un duel de tableau ne s’annule pas : il faut déclarer forfait', async () => {
  const { id } = await tournament(4, [1000, 1000, 1000, 1000]);
  const [m] = await matches(id);
  const c = await one('select * from challenges where id = $1', [m.challenge_id]);
  await t.as(c.challenger_id);
  await assert.rejects(t.db.query('select cancel_challenge($1)', [c.id]), /cannot be cancelled: forfeit/);
});

test('forfait : l’adversaire passe au tour suivant', async () => {
  const { id, pilots } = await tournament(4, [1100, 1400, 1300, 1200]);
  const [m] = await matches(id);
  await t.as(pilots[0]); // 1100 abandonne face à 1400
  await t.db.query('select forfeit_tournament_match($1)', [m.id]);
  const ms = await matches(id);
  assert.equal(ms[0].winner_id, pilots[1]);
  assert.equal(ms.find((x) => x.round === 2).pilot_a, pilots[1]);
});

test('annuler le tournoi gèle le tableau ; seul l’organisateur peut lancer', async () => {
  const track = await t.track();
  const org = await t.pilot('tn_cancel_org');
  await t.as(org);
  const { id } = await one("select create_tournament($1, 'À annuler', 8) as id", [track]);
  const other = await t.pilot('tn_cancel_other');
  await t.as(other);
  await t.db.query('select join_tournament($1)', [id]);
  await assert.rejects(t.db.query('select start_tournament($1)', [id]), /Only the organizer/);
  await t.as(org);
  await assert.rejects(t.db.query('select start_tournament($1)', [id]), /Not enough pilots/);
  await t.db.query('select cancel_tournament($1)', [id]);
  assert.equal((await tstatus(id)).status, 'cancelled');
});

test('tableau partiel (5 inscrits sur 8) : les cases vides qualifient d’office', async () => {
  const track = await t.track();
  const pilots = [];
  for (let i = 0; i < 5; i++) pilots.push(await t.pilot(`tn_bye_${i}`, 1500 - i * 50));
  await t.as(pilots[0]);
  const { id } = await one("select create_tournament($1, 'Avec exempts', 8) as id", [track]);
  for (const p of pilots.slice(1)) { await t.as(p); await t.db.query('select join_tournament($1)', [id]); }
  await t.as(pilots[0]);
  await t.db.query('select start_tournament($1)', [id]);
  const ms = await matches(id);
  const byes = ms.filter((m) => m.round === 1 && m.outcome === 'bye');
  assert.equal(byes.length, 3); // 8 places − 5 pilotes
  assert.equal(ms.filter((m) => m.round === 1 && m.challenge_id).length, 1);
  assert.equal((await tstatus(id)).status, 'running');
});
