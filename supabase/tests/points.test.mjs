import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const tx = async (uid) => (await t.db.query('select reason::text, amount from point_transactions where profile_id = $1 order by id', [uid])).rows;

test('un nouveau pilote reçoit 200 points de bienvenue, une seule fois', async () => {
  const p = await t.pilot('pts_welcome');
  assert.deepEqual(await tx(p), [{ reason: 'welcome', amount: 200 }]);
  assert.equal((await t.profile(p)).points, 200);
  await assert.rejects(t.db.query("insert into point_transactions (profile_id, amount, reason) values ($1, 200, 'welcome')", [p]));
});

test('défi validé : +50 pour le vainqueur (20 + 30), +20 pour le perdant', async () => {
  const track = await t.track();
  const a = await t.pilot('pts_win');
  const b = await t.pilot('pts_lose');
  await t.playMatch(a, b, track, { aWins: true });
  assert.equal((await t.profile(a)).points, 250);
  assert.equal((await t.profile(b)).points, 220);
  assert.deepEqual((await tx(a)).map((r) => r.reason), ['welcome', 'match']);
});

test('un nul rapporte 20 points aux deux pilotes si l’ELO ne monte pas', async () => {
  const track = await t.track();
  const a = await t.pilot('pts_draw_a', 1200);
  const b = await t.pilot('pts_draw_b', 1000);
  const cid = await t.acceptedChallenge(a, b, track);
  await t.as(a);
  const { rows } = await t.db.query('select * from submit_match_result($1, 1::smallint, 1::smallint)', [cid]);
  await t.as(b);
  await t.db.query('select * from confirm_match($1)', [rows[0].id]);
  assert.equal((await t.profile(a)).points, 220); // favori : ELO en baisse
  assert.equal((await t.profile(b)).points, 250); // outsider : ELO en hausse
});

test('le solde profiles.points égale toujours la somme du journal', async () => {
  const track = await t.track();
  const a = await t.pilot('pts_sum_a');
  const b = await t.pilot('pts_sum_b');
  await t.playMatch(a, b, track, { aWins: true });
  await t.playMatch(b, a, track, { aWins: true });
  for (const p of [a, b]) assert.equal((await t.profile(p)).points, await t.points(p));
});

test('achat : débite les points, ajoute l’objet et l’équipe ; rachat refusé', async () => {
  const p = await t.pilot('pts_buy');
  const { rows: items } = await t.db.query("select id, price, slot from gear_items where rarity <> 'starter' and price > 0 and price <= 200 and unlock_rank is null order by price limit 1");
  assert.ok(items.length, 'aucun objet abordable dans le catalogue');
  const item = items[0];
  await t.as(p);
  const left = await t.db.query('select buy_gear_item($1) as left', [item.id]);
  assert.equal(left.rows[0].left, 200 - item.price);
  assert.equal((await t.profile(p)).points, 200 - item.price);
  const worn = await t.db.query('select item_id from user_gear where profile_id = $1 and slot = $2', [p, item.slot]);
  assert.equal(worn.rows[0].item_id, item.id);
  await assert.rejects(t.db.query('select buy_gear_item($1)', [item.id]), /ALREADY_OWNED/);
});

test('achat : points insuffisants, objet inconnu, rang requis', async () => {
  const p = await t.pilot('pts_poor');
  await t.as(p);
  await assert.rejects(t.db.query("select buy_gear_item('inexistant')"), /ITEM_NOT_FOUND/);
  const { rows: dear } = await t.db.query("select id from gear_items where rarity <> 'starter' and price > 200 and unlock_rank is null limit 1");
  if (dear.length) await assert.rejects(t.db.query('select buy_gear_item($1)', [dear[0].id]), /NOT_ENOUGH_POINTS/);
  const { rows: ranked } = await t.db.query('select id from gear_items where unlock_rank is not null limit 1');
  if (ranked.length) await assert.rejects(t.db.query('select buy_gear_item($1)', [ranked[0].id]), /RANK_REQUIRED|NOT_ENOUGH_POINTS/);
  assert.equal((await t.profile(p)).points, 200); // rien n’a été débité
});

test('le solde ne peut jamais devenir négatif', async () => {
  const p = await t.pilot('pts_floor');
  await assert.rejects(t.db.query("insert into point_transactions (profile_id, amount, reason) values ($1, -500, 'purchase')", [p]));
  assert.equal((await t.profile(p)).points, 200);
});
