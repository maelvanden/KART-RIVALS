import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`);
const points = async (p) => (await one('select points from profiles where id = $1', [p])).points;
const fitted = async (p, slot) => (await one('select part_id from user_kart_setup where profile_id = $1 and slot = $2', [p, slot]))?.part_id;

test('le catalogue de la base et les pièces de l’app concordent', async () => {
  const src = readFileSync(new URL('../../src/features/avatar/config.ts', import.meta.url), 'utf8').split('kartParts: KartPart[]')[1];
  const app = [...src.matchAll(/\['([a-z]+)', '([a-z]+)', '([^']+)', (\d+)\]/g)].map((m) => `${m[1]}-${m[2]}:${m[3]}:${m[4]}`).sort();
  const db = (await t.db.query('select id, name, price from kart_parts')).rows.map((r) => `${r.id}:${r.name}:${r.price}`).sort();
  assert.deepEqual(app, db);
});

test('acheter débite une fois et monte la pièce ; revenir à l’origine est gratuit', async () => {
  const p = await newPilot('kp_buy'); // 200 pts de bienvenue
  await t.as(p);
  assert.equal((await one("select buy_kart_part('tires-slick') as left")).left, 50);
  assert.equal(await fitted(p, 'tires'), 'tires-slick');
  await assert.rejects(t.db.query("select buy_kart_part('tires-slick')"), /ALREADY_OWNED/);
  await t.db.query("select equip_kart_part('tires-balloon')");
  assert.equal(await fitted(p, 'tires'), 'tires-balloon');
  await t.db.query("select equip_kart_part('tires-slick')");
  assert.equal(await points(p), 50);
});

test('sans les points, pas d’achat ni de montage ; il faut être connecté', async () => {
  const p = await newPilot('kp_poor');
  await t.as(p);
  await assert.rejects(t.db.query("select buy_kart_part('chassis-gold')"), /NOT_ENOUGH_POINTS/);
  await assert.rejects(t.db.query("select equip_kart_part('chassis-gold')"), /NOT_OWNED/);
  assert.equal(await points(p), 200);
  await t.as(null);
  await assert.rejects(t.db.query("select buy_kart_part('tires-slick')"), /PROFILE_NOT_FOUND/);
});

test('le numéro de course est gratuit, entre 0 et 99', async () => {
  const p = await newPilot('kp_num');
  await t.as(p);
  await t.db.query('select set_kart_number(7)');
  await t.db.query('select set_kart_number(99)');
  assert.equal((await one('select number from user_kart_number where profile_id = $1', [p])).number, 99);
  await assert.rejects(t.db.query('select set_kart_number(100)'), /INVALID_NUMBER/);
  await assert.rejects(t.db.query('select set_kart_number(-1)'), /INVALID_NUMBER/);
  assert.equal(await points(p), 200);
});
