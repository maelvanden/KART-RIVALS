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
const worn = async (p) => (await one('select color_id from user_kart where profile_id = $1', [p]))?.color_id;

test('le catalogue de la base et les couleurs de l’app concordent (identifiants et prix)', async () => {
  const src = readFileSync(new URL('../../src/features/avatar/config.ts', import.meta.url), 'utf8').split('kartLiveries')[1];
  const app = [...src.matchAll(/id: '([a-z-]+)', name: '[^']+', price: (\d+)/g)].map((m) => `${m[1]}:${m[2]}`);
  const db = (await t.db.query('select id, price from kart_colors order by sort')).rows.map((r) => `${r.id}:${r.price}`);
  assert.deepEqual(app, db);
});

test('acheter débite les points une seule fois et peint le kart', async () => {
  const p = await newPilot('kc_buy'); // 200 pts de bienvenue
  await t.as(p);
  assert.equal((await one("select buy_kart_color('soleil') as left")).left, 50);
  assert.equal(await worn(p), 'soleil');
  await assert.rejects(t.db.query("select buy_kart_color('soleil')"), /ALREADY_OWNED/);
  assert.equal(await points(p), 50);
});

test('sans assez de points, rien n’est acheté ; une couleur non achetée ne se porte pas', async () => {
  const p = await newPilot('kc_poor');
  await t.as(p);
  await assert.rejects(t.db.query("select buy_kart_color('or')"), /NOT_ENOUGH_POINTS/);
  await assert.rejects(t.db.query("select equip_kart_color('or')"), /NOT_OWNED/);
  await t.db.query("select equip_kart_color('azur')");
  assert.equal(await worn(p), 'azur');
  assert.equal(await points(p), 200);
});

test('il faut être connecté', async () => {
  await t.as(null);
  await assert.rejects(t.db.query("select buy_kart_color('soleil')"), /PROFILE_NOT_FOUND/);
  await assert.rejects(t.db.query("select equip_kart_color('azur')"), /PROFILE_NOT_FOUND/);
});
