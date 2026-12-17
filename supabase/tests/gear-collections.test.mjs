import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createDb } from './helpers/db.mjs';

let t, track;
before(async () => {
  t = await createDb();
  track = await t.track('Circuit Garage');
});
after(async () => { await t.db.close(); });

const q = async (sql, params) => (await t.db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`);
const give = (uid, amount) => t.db.query("insert into point_transactions (profile_id, amount, reason) values ($1, $2, 'match')", [uid, amount]);
const owned = async (uid) => (await q('select item_id from user_items where profile_id = $1', [uid])).map((r) => r.item_id);

test('le catalogue est complet : chaque emplacement a de quoi choisir', async () => {
  const rows = await q("select slot, count(*)::int as n from gear_items where rarity <> 'starter' group by slot order by slot");
  assert.equal(rows.length, 5);
  for (const r of rows) assert.ok(r.n >= 6, `${r.slot} : ${r.n} objets`);
  const total = (await one('select count(*)::int as n from gear_items')).n;
  assert.equal(total, 45);
});

test('chaque objet du catalogue a son visuel (et sa version sans ombre) dans l’app', async () => {
  const art = readFileSync(new URL('../../src/features/garage/art.ts', import.meta.url), 'utf8');
  const [plain, flat] = art.split('gearArtFlat');
  for (const { id } of await q('select id from gear_items')) {
    assert.ok(plain.includes(`'${id}': require(`), `${id} : visuel absent de art.ts`);
    assert.ok(flat.includes(`'${id}': require(`), `${id} : version sans ombre absente de art.ts`);
    assert.ok(existsSync(new URL(`../../assets/gear/${id}.svg`, import.meta.url)), `${id}.svg manquant`);
    assert.ok(existsSync(new URL(`../../assets/gear/flat/${id}.svg`, import.meta.url)), `flat/${id}.svg manquant`);
  }
});

test('un nouvel objet s’achète, se paie et s’équipe aussitôt', async () => {
  const p = await newPilot('gc_buy');
  await give(p, 300);
  await t.as(p);
  const { left } = await one("select buy_gear_item('helmet-sunset') as left");
  assert.equal(left, 50);
  assert.equal((await one("select item_id from user_gear where profile_id = $1 and slot = 'helmet'", [p])).item_id, 'helmet-sunset');
});

test('objets de récompense : introuvables à l’achat, même avec tous les points', async () => {
  const p = await newPilot('gc_rew');
  await give(p, 100000);
  await t.as(p);
  for (const id of ['helmet-laurel', 'suit-laurel']) {
    await assert.rejects(t.db.query('select buy_gear_item($1)', [id]), /REWARD_ONLY/);
  }
  assert.deepEqual(await owned(p), []);
  assert.equal((await one('select points from profiles where id = $1', [p])).points, 100200);
});

async function eloLines(pilot, count, at) {
  for (let i = 0; i < count; i++) {
    const other = await newPilot('gc_dummy');
    const cid = await t.acceptedChallenge(pilot, other, track);
    const m = await one("insert into matches (challenge_id, submitted_by, status, confirmed_at) values ($1, $2, 'confirmed', $3) returning id", [cid, pilot, at]);
    await t.db.query('insert into elo_history (match_id, profile_id, elo_before, elo_after, k_factor, created_at) values ($1, $2, 1000, 1020, 24, $3)', [m.id, pilot, at]);
  }
}

test('fin de saison : top 3 → Casque Laurier, n°1 → aussi la Combinaison Laurier, 4e → rien', async () => {
  const ps = [];
  for (let i = 0; i < 4; i++) {
    const p = await newPilot(`gc_s${i}`);
    ps.push(p);
    await eloLines(p, 3 + (3 - i), '2024-02-10T10:00:00Z'); // 1er : 6 matchs … 4e : 3 matchs
  }
  await t.as(null);
  await t.db.query("select close_season('2024-Q1')");
  const gear = async (p) => (await owned(p)).filter((i) => i.endsWith('laurel')).sort();
  assert.deepEqual(await gear(ps[0]), ['helmet-laurel', 'suit-laurel']);
  assert.deepEqual(await gear(ps[1]), ['helmet-laurel']);
  assert.deepEqual(await gear(ps[2]), ['helmet-laurel']);
  assert.deepEqual(await gear(ps[3]), []);
});

test('une récompense reçue peut être équipée ; attribuée deux fois, elle n’est comptée qu’une fois', async () => {
  const p = await newPilot('gc_eq');
  await t.db.query("insert into season_results (season, profile_id, position, season_elo, matches) values ('2023-Q1', $1, 1, 50, 5)", [p]);
  await t.db.query("insert into season_results (season, profile_id, position, season_elo, matches) values ('2023-Q2', $1, 2, 40, 5)", [p]);
  assert.deepEqual((await owned(p)).filter((i) => i.endsWith('laurel')).sort(), ['helmet-laurel', 'suit-laurel']);
  await t.as(p);
  await t.db.query("select equip_gear_item('helmet-laurel')");
  assert.equal((await one("select item_id from user_gear where profile_id = $1 and slot = 'helmet'", [p])).item_id, 'helmet-laurel');
});

test('les objets à acheter n’ont pas de texte de récompense, ceux de récompense en ont un', async () => {
  const rewards = (await q('select id from gear_items where reward_text is not null order by id')).map((r) => r.id);
  assert.deepEqual(rewards, ['gloves-victor', 'helmet-duelist', 'helmet-laurel', 'helmet-record', 'rib-unbeaten', 'shoes-explorer', 'suit-laurel', 'suit-tournament']);
  const free = await q("select id from gear_items where price = 0 and rarity <> 'starter' and unlock_rank is null and reward_text is null");
  assert.deepEqual(free, [], 'aucun objet gratuit réclamable par tous');
});

// ---------- Objets à gagner en jouant ----------
const claim = async (uid) => { await t.as(uid); return (await one('select claim_earned_gear() as ids')).ids.sort(); };
async function elo(pilot, deltas) {
  let at = Date.parse('2025-03-01T10:00:00Z');
  for (const d of deltas) {
    at += 3600_000;
    const other = await newPilot('gc_o');
    const cid = await t.acceptedChallenge(pilot, other, track);
    const m = await one("insert into matches (challenge_id, submitted_by, status, confirmed_at) values ($1, $2, 'confirmed', now()) returning id", [cid, pilot]);
    await t.db.query('insert into elo_history (match_id, profile_id, elo_before, elo_after, k_factor, created_at) values ($1, $2, 1000, $3, 24, $4)', [m.id, pilot, 1000 + d, new Date(at).toISOString()]);
  }
}

test('un débutant ne gagne rien ; claim_earned_gear exige d’être connecté', async () => {
  const p = await newPilot('gc_new');
  assert.deepEqual(await claim(p), []);
  await t.as(null);
  await assert.rejects(t.db.query('select claim_earned_gear()'), /NOT_AUTHENTICATED/);
});

test('Casque Duelliste (10 duels) et Gants Vainqueur (25 victoires) : seuils exacts', async () => {
  const p = await newPilot('gc_cnt');
  await t.db.query('update profiles set wins = 6, losses = 3 where id = $1', [p]);
  assert.deepEqual(await claim(p), []);
  await t.db.query('update profiles set wins = 7, losses = 3 where id = $1', [p]);
  assert.deepEqual(await claim(p), ['helmet-duelist']);
  await t.db.query('update profiles set wins = 24, losses = 0 where id = $1', [p]);
  assert.deepEqual(await claim(p), []); // déjà possédé : rien de nouveau
  await t.db.query('update profiles set wins = 25 where id = $1', [p]);
  assert.deepEqual(await claim(p), ['gloves-victor']);
  assert.deepEqual((await owned(p)).sort(), ['gloves-victor', 'helmet-duelist']);
});

test('Protège-côtes Invaincu : 5 victoires d’affilée ; une défaite au milieu remet à zéro', async () => {
  const broken = await newPilot('gc_brk');
  await elo(broken, [10, 10, 10, 10, -10, 10, 10, 10, 10]); // 4 puis 4
  assert.ok(!(await claim(broken)).includes('rib-unbeaten'));
  const streak = await newPilot('gc_str');
  await elo(streak, [-10, 10, 10, 10, 10, 10]);
  assert.ok((await claim(streak)).includes('rib-unbeaten'));
});

test('Bottines Explorateur : 10 circuits différents (9 ne suffisent pas)', async () => {
  const p = await newPilot('gc_exp');
  const other = await newPilot('gc_exp_o');
  for (let i = 0; i < 9; i++) await t.playMatch(p, other, await t.track());
  assert.ok(!(await claim(p)).includes('shoes-explorer'));
  await t.playMatch(p, other, await t.track());
  assert.ok((await claim(p)).includes('shoes-explorer'));
});

test('Casque Record : détenir un record de circuit', async () => {
  const a = await newPilot('gc_rec_a');
  const b = await newPilot('gc_rec_b');
  const tr = await t.track();
  const cid = await t.acceptedChallenge(a, b, tr, 'lap_time');
  await t.as(a);
  const m = await one('select * from submit_match_result($1, null, null, $2, $3)', [cid, 33000, 34000]);
  await t.as(b);
  await t.db.query('select * from confirm_match($1)', [m.id]);
  assert.ok((await claim(a)).includes('helmet-record'));
  assert.ok(!(await claim(b)).includes('helmet-record'));
});

test('les objets gagnés se réclament une seule fois et ne s’achètent pas', async () => {
  const p = await newPilot('gc_once');
  await t.db.query('update profiles set wins = 10 where id = $1', [p]);
  assert.deepEqual(await claim(p), ['helmet-duelist']);
  assert.deepEqual(await claim(p), []);
  await t.as(p);
  await assert.rejects(t.db.query("select buy_gear_item('helmet-duelist')"), /ALREADY_OWNED/);
  const q2 = await newPilot('gc_once2');
  await t.as(q2);
  await assert.rejects(t.db.query("select buy_gear_item('gloves-victor')"), /REWARD_ONLY/);
});
