import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin;
before(async () => {
  t = await createDb();
  admin = await t.pilot('shop_admin');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
});
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = async (prefix) => {
  const id = await t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`);
  await t.device(id);
  return id;
};
const item = async (where = "rarity <> 'starter' and price > 0 and unlock_rank is null") =>
  one(`select id, name, slot, price from gear_items where ${where} order by price, id limit 1`);
const lastAction = async (action, profile) =>
  one('select details from admin_actions where action = $1 and profile_id = $2 order by id desc limit 1', [action, profile]);

test('toute l’administration de la boutique est réservée aux admins appli', async () => {
  const p = await newPilot('shop_nope');
  const g = await item();
  await t.as(p);
  await assert.rejects(t.db.query('select admin_pilot_wallet($1)', [p]), /Only app admins/);
  await assert.rejects(t.db.query("select admin_adjust_points($1, 50, 'cadeau')", [p]), /Only app admins/);
  await assert.rejects(t.db.query('select admin_grant_item($1, $2)', [p, g.id]), /Only app admins/);
  await assert.rejects(t.db.query('select admin_revoke_item($1, $2)', [p, g.id]), /Only app admins/);
  await assert.rejects(t.db.query('select * from admin_gear_catalog()'), /Only app admins/);
  await assert.rejects(t.db.query('select admin_set_gear_price($1, 10)', [g.id]), /Only app admins/);
});

test('ajuster les points : crédit, journal, trace admin et notification', async () => {
  const p = await newPilot('shop_credit');
  await t.as(admin);
  await t.clearPushes();
  const balance = (await one("select admin_adjust_points($1, 150, 'Geste commercial') as b", [p])).b;
  assert.equal(balance, 350); // 200 de bienvenue + 150
  assert.equal((await t.profile(p)).points, 350);
  const tx = await one("select amount, reason::text, note from point_transactions where profile_id = $1 and reason = 'admin_adjustment'", [p]);
  assert.deepEqual([tx.amount, tx.reason, tx.note], [150, 'admin_adjustment', 'Geste commercial']);
  const log = await lastAction('adjust_points', p);
  assert.deepEqual([log.details.amount, log.details.before, log.details.after], [150, 200, 350]);
  const [push] = (await t.pushes()).filter((m) => m.to === `ExponentPushToken[${p}]`);
  assert.equal(push.title, '🎁 +150 points');
  assert.match(push.body, /Geste commercial/);
  assert.equal(push.url, '/shop');
});

test('retirer des points : plafonné au solde, jamais négatif ; rien à retirer = refus', async () => {
  const p = await newPilot('shop_debit');
  await t.as(admin);
  assert.equal((await one("select admin_adjust_points($1, -50, 'Correction') as b", [p])).b, 150);
  assert.equal((await one("select admin_adjust_points($1, -1000, 'Triche avérée') as b", [p])).b, 0); // plafonné aux 150 restants
  assert.equal((await t.profile(p)).points, 0);
  assert.equal((await one("select amount from point_transactions where profile_id = $1 order by id desc limit 1", [p])).amount, -150);
  await assert.rejects(t.db.query("select admin_adjust_points($1, -10, 'Encore')", [p]), /no points to remove/);
});

test('ajuster les points : montant non nul et ≤ 5000, motif de 3 caractères, pilote existant', async () => {
  const p = await newPilot('shop_guard');
  await t.as(admin);
  await assert.rejects(t.db.query("select admin_adjust_points($1, 0, 'zéro')", [p]), /Invalid points amount/);
  await assert.rejects(t.db.query("select admin_adjust_points($1, 5001, 'trop')", [p]), /Invalid points amount/);
  await assert.rejects(t.db.query("select admin_adjust_points($1, 10, 'ab')", [p]), /reason is required/);
  await assert.rejects(t.db.query("select admin_adjust_points($1, 10, null)", [p]), /reason is required/);
  await assert.rejects(t.db.query("select admin_adjust_points('99999999-9999-4999-8999-999999999999', 10, 'test')"), /Pilot not found/);
  assert.equal((await t.profile(p)).points, 200);
});

test('offrir un objet : ajouté au garage, tracé, pilote prévenu ; déjà possédé ou inconnu refusé', async () => {
  const p = await newPilot('shop_grant');
  const g = await item();
  await t.as(admin);
  await t.clearPushes();
  await t.db.query("select admin_grant_item($1, $2, 'Récompense tournoi')", [p, g.id]);
  assert.equal((await one('select count(*)::int as n from user_items where profile_id = $1 and item_id = $2', [p, g.id])).n, 1);
  assert.equal((await t.profile(p)).points, 200); // offert : aucun point débité
  assert.equal((await lastAction('grant_item', p)).details.reason, 'Récompense tournoi');
  const [push] = (await t.pushes()).filter((m) => m.to === `ExponentPushToken[${p}]`);
  assert.equal(push.title, '🎁 Nouvel objet dans ton garage');
  assert.match(push.body, new RegExp(g.name));
  await assert.rejects(t.db.query('select admin_grant_item($1, $2)', [p, g.id]), /ALREADY_OWNED/);
  await assert.rejects(t.db.query("select admin_grant_item($1, 'inexistant')", [p]), /ITEM_NOT_FOUND/);
  const starter = await item("rarity = 'starter'");
  await assert.rejects(t.db.query('select admin_grant_item($1, $2)', [p, starter.id]), /ALREADY_OWNED/);
  await assert.rejects(t.db.query('select admin_grant_item($1, $2)', ['99999999-9999-4999-8999-999999999999', g.id]), /Pilot not found/);
});

test('un objet offert ne contourne pas le rang requis pour l’acheter, mais peut être équipé', async () => {
  const p = await newPilot('shop_equip');
  const g = await item();
  await t.as(admin);
  await t.db.query('select admin_grant_item($1, $2)', [p, g.id]);
  await t.as(p);
  await t.db.query('select equip_gear_item($1)', [g.id]);
  assert.equal((await one('select item_id from user_gear where profile_id = $1 and slot = $2', [p, g.slot])).item_id, g.id);
});

test('retirer un objet : sorti de la collection et du garage porté, tracé, pilote prévenu ; pas possédé = refus', async () => {
  const p = await newPilot('shop_revoke');
  const g = await item();
  await t.as(admin);
  await t.db.query('select admin_grant_item($1, $2)', [p, g.id]);
  await t.as(p);
  await t.db.query('select equip_gear_item($1)', [g.id]);
  await t.as(admin);
  await t.clearPushes();
  await t.db.query("select admin_revoke_item($1, $2, 'Compte piraté')", [p, g.id]);
  assert.equal((await one('select count(*)::int as n from user_items where profile_id = $1', [p])).n, 0);
  assert.equal((await one('select count(*)::int as n from user_gear where profile_id = $1', [p])).n, 0);
  assert.equal((await lastAction('revoke_item', p)).details.item_id, g.id);
  assert.equal((await t.pushes()).find((m) => m.to === `ExponentPushToken[${p}]`).title, 'Objet retiré de ton garage');
  await assert.rejects(t.db.query('select admin_revoke_item($1, $2)', [p, g.id]), /NOT_OWNED/);
  await assert.rejects(t.db.query("select admin_revoke_item($1, 'inexistant')", [p]), /ITEM_NOT_FOUND/);
});

test('portefeuille d’un pilote : solde, gains et dépenses sur 30 jours, transactions et objets', async () => {
  const p = await newPilot('shop_wallet');
  const g = await item("rarity <> 'starter' and price > 0 and price <= 200 and unlock_rank is null");
  await t.as(p);
  await t.db.query('select buy_gear_item($1)', [g.id]);
  await t.as(admin);
  await t.db.query("select admin_adjust_points($1, 100, 'Bonus')", [p]);
  const w = (await one('select admin_pilot_wallet($1) as w', [p])).w;
  assert.equal(w.points, 300 - g.price);
  assert.equal(w.earned_30d, 300); // bienvenue + bonus
  assert.equal(w.spent_30d, g.price);
  assert.equal(w.transactions.length, 3);
  assert.equal(w.transactions[0].reason, 'admin_adjustment'); // plus récente d'abord
  assert.deepEqual(w.items.map((i) => [i.id, i.worn]), [[g.id, true]]);
  await assert.rejects(t.db.query("select admin_pilot_wallet('99999999-9999-4999-8999-999999999999')"), /Pilot not found/);
});

test('prix : modifiable entre 1 et 100000, tracé ; un objet gratuit ne se met pas en vente ; sans changement = rien', async () => {
  const g = await item();
  const free = await item("rarity <> 'starter' and price = 0");
  await t.as(admin);
  await assert.rejects(t.db.query('select admin_set_gear_price($1, 0)', [g.id]), /Invalid price/);
  await assert.rejects(t.db.query('select admin_set_gear_price($1, 100001)', [g.id]), /Invalid price/);
  await assert.rejects(t.db.query("select admin_set_gear_price('inexistant', 10)"), /ITEM_NOT_FOUND/);
  if (free) await assert.rejects(t.db.query('select admin_set_gear_price($1, 10)', [free.id]), /not for sale/);
  const before = (await one("select count(*)::int as n from admin_actions where action = 'set_gear_price'")).n;
  await t.db.query('select admin_set_gear_price($1, $2)', [g.id, g.price]);
  assert.equal((await one("select count(*)::int as n from admin_actions where action = 'set_gear_price'")).n, before);
  await t.db.query('select admin_set_gear_price($1, $2)', [g.id, g.price + 7]);
  assert.equal((await one('select price from gear_items where id = $1', [g.id])).price, g.price + 7);
  const log = await one("select details from admin_actions where action = 'set_gear_price' order by id desc limit 1");
  assert.deepEqual([log.details.before, log.details.after], [g.price, g.price + 7]);
});

test('le nouveau prix s’applique à l’achat suivant', async () => {
  const p = await newPilot('shop_reprice');
  const g = await item("rarity <> 'starter' and price > 0 and price <= 150 and unlock_rank is null and id not in (select item_id from user_items)");
  await t.as(admin);
  await t.db.query('select admin_set_gear_price($1, 201)', [g.id]); // plus que les 200 points de bienvenue
  await t.as(p);
  await assert.rejects(t.db.query('select buy_gear_item($1)', [g.id]), /NOT_ENOUGH_POINTS/);
  await t.as(admin);
  await t.db.query('select admin_set_gear_price($1, 100)', [g.id]);
  await t.as(p);
  assert.equal((await one('select buy_gear_item($1) as left', [g.id])).left, 100);
});

test('catalogue admin : possesseurs et achats des 30 derniers jours', async () => {
  const p = await newPilot('shop_catalog');
  const g = await item("rarity <> 'starter' and price > 0 and price <= 200 and unlock_rank is null and id not in (select item_id from user_items)");
  await t.as(p);
  await t.db.query('select buy_gear_item($1)', [g.id]);
  await t.as(admin);
  const row = await one('select owners, bought_30d from admin_gear_catalog() where id = $1', [g.id]);
  assert.deepEqual([row.owners, row.bought_30d], [1, 1]);
});
