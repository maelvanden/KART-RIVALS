import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t, admin;
before(async () => {
  t = await createDb();
  admin = await t.pilot('rv_admin');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin]);
});
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);
const review = async (pilot, track, scores = [5, 4, 3, 4], comment = 'Top') => {
  await t.as(pilot);
  await t.db.query('select save_track_review($1, $2, $3, $4, $5, $6)', [track, ...scores, comment]);
  return (await one('select id from track_reviews where track_id = $1 and author_id = $2', [track, pilot])).id;
};
const ratings = async (track) => one('select * from track_ratings() where track_id = $1', [track]);
/** Gérant d'un circuit (admin karting). */
async function manager(track) {
  const m = await newPilot('rv_mgr');
  await t.db.query('insert into track_admins (track_id, profile_id) values ($1, $2)', [track, m]);
  return m;
}

test('un avis : 4 notes de 1 à 5 et un commentaire optionnel ; circuit inconnu et notes hors bornes refusés', async () => {
  const track = await t.track();
  const a = await newPilot('rv_a');
  await review(a, track);
  await t.as(a);
  await assert.rejects(t.db.query("select save_track_review($1, 6, 4, 4, 4)", [track]));
  await assert.rejects(t.db.query("select save_track_review($1, 0, 4, 4, 4)", [track]));
  await assert.rejects(t.db.query("select save_track_review('99999999-9999-4999-8999-999999999999', 4, 4, 4, 4)"), /Track not found/);
});

test('un avis par pilote et par circuit : le second remplace le premier', async () => {
  const track = await t.track();
  const a = await newPilot('rv_replace');
  await review(a, track, [1, 1, 1, 1], 'Décevant');
  await review(a, track, [5, 5, 5, 5], 'Finalement top');
  const rows = (await t.db.query('select track_score, comment from track_reviews where track_id = $1', [track])).rows;
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].track_score, rows[0].comment], [5, 'Finalement top']);
});

test('moyennes : globale et par critère, arrondies à une décimale', async () => {
  const track = await t.track();
  await review(await newPilot('rv_m1'), track, [5, 4, 3, 2]);
  await review(await newPilot('rv_m2'), track, [3, 4, 5, 4]);
  const r = await ratings(track);
  assert.equal(r.reviews, 2);
  assert.deepEqual([Number(r.track), Number(r.karts), Number(r.staff), Number(r.price)], [4, 4, 4, 3]);
  assert.equal(Number(r.overall), 3.8); // (3,5 + 4) / 2 = 3,75 → 3,8
});

test('un circuit sans avis n’apparaît pas dans les moyennes', async () => {
  const track = await t.track();
  assert.equal(await ratings(track), undefined);
});

test('signaler un avis : pas le sien, un seul par pilote ; masqué à 3 pilotes différents et exclu des moyennes', async () => {
  const track = await t.track();
  const author = await newPilot('rv_rep_a');
  const good = await review(await newPilot('rv_rep_g'), track, [5, 5, 5, 5]);
  const bad = await review(author, track, [1, 1, 1, 1], 'Insulte gratuite');
  await t.as(author);
  await assert.rejects(t.db.query("select report_track_review($1, 'spam')", [bad]), /cannot report yourself/);
  await assert.rejects(t.db.query("select report_track_review('99999999-9999-4999-8999-999999999999', 'spam')"), /Review not found/);
  assert.equal(Number((await ratings(track)).overall), 3);
  const reporters = [await newPilot('rv_r1'), await newPilot('rv_r2'), await newPilot('rv_r3')];
  for (const [i, r] of reporters.entries()) {
    await t.as(r);
    await t.db.query("select report_track_review($1, 'harassment')", [bad]);
    if (i === 0) await t.db.query("select report_track_review($1, 'harassment')", [bad]); // doublon ignoré
    const hidden = (await one('select hidden_at from track_reviews where id = $1', [bad])).hidden_at;
    assert.equal(hidden !== null, i === 2, `après ${i + 1} signalement(s)`);
  }
  const r = await ratings(track);
  assert.deepEqual([r.reviews, Number(r.overall)], [1, 5]);
  assert.ok(good);
});

test('réponse de l’exploitant : réservée aux gérants du circuit, 3 à 500 caractères', async () => {
  const track = await t.track();
  const other = await t.track();
  const mgr = await manager(track);
  const rid = await review(await newPilot('rv_rp_a'), track);
  const outsider = await newPilot('rv_rp_out');
  await t.as(outsider);
  await assert.rejects(t.db.query("select reply_to_review($1, 'Merci à vous')", [rid]), /Only the track admins/);
  const otherMgr = await manager(other); // gérant d'un autre circuit
  await t.as(otherMgr);
  await assert.rejects(t.db.query("select reply_to_review($1, 'Merci à vous')", [rid]), /Only the track admins/);
  await t.as(mgr);
  await assert.rejects(t.db.query("select reply_to_review($1, 'ok')", [rid]), /3 to 500/);
  await assert.rejects(t.db.query('select reply_to_review($1, $2)', [rid, 'x'.repeat(501)]), /3 to 500/);
  await t.db.query("select reply_to_review($1, 'Merci pour votre retour')", [rid]);
  assert.equal((await one('select body from track_review_replies where review_id = $1', [rid])).body, 'Merci pour votre retour');
});

test('une seule réponse par avis : la seconde la modifie ; un admin appli peut répondre aussi', async () => {
  const track = await t.track();
  const mgr = await manager(track);
  const rid = await review(await newPilot('rv_rp_b'), track);
  await t.as(mgr);
  await t.db.query("select reply_to_review($1, 'Première réponse')", [rid]);
  await t.db.query("select reply_to_review($1, 'Réponse corrigée')", [rid]);
  const rows = (await t.db.query('select body from track_review_replies where review_id = $1', [rid])).rows;
  assert.deepEqual(rows.map((r) => r.body), ['Réponse corrigée']);
  await t.as(admin);
  await t.db.query("select reply_to_review($1, 'Réponse de l’équipe')", [rid]);
  assert.equal((await one('select body from track_review_replies where review_id = $1', [rid])).body, 'Réponse de l’équipe');
});

test('on ne répond pas à un avis masqué', async () => {
  const track = await t.track();
  const mgr = await manager(track);
  const rid = await review(await newPilot('rv_rp_hid'), track);
  await t.db.query('update track_reviews set hidden_at = now() where id = $1', [rid]);
  await t.as(mgr);
  await assert.rejects(t.db.query("select reply_to_review($1, 'Bonjour')", [rid]), /Review not found/);
});

test('retirer une réponse : le gérant ou l’équipe ; l’équipe laisse une trace au journal', async () => {
  const track = await t.track();
  const mgr = await manager(track);
  const outsider = await newPilot('rv_del_out');
  const r1 = await review(await newPilot('rv_del_a'), track);
  const r2 = await review(await newPilot('rv_del_b'), track);
  await t.as(mgr);
  await t.db.query("select reply_to_review($1, 'Réponse du gérant')", [r1]);
  await t.db.query("select reply_to_review($1, 'Réponse déplacée')", [r2]);
  await t.as(outsider);
  await assert.rejects(t.db.query('select delete_review_reply($1)', [r1]), /Only the track admins/);
  await t.as(mgr);
  await t.db.query('select delete_review_reply($1)', [r1]);
  assert.equal((await one('select count(*)::int as n from track_review_replies where review_id = $1', [r1])).n, 0);
  assert.equal((await one("select count(*)::int as n from admin_actions where action = 'delete_review_reply'")).n, 0); // gérant : pas de trace
  await t.as(admin);
  await t.db.query('select delete_review_reply($1)', [r2]);
  const log = await one("select details from admin_actions where action = 'delete_review_reply' and track_id = $1", [track]);
  assert.equal(log.details.excerpt, 'Réponse déplacée');
  await assert.rejects(t.db.query('select delete_review_reply($1)', [r2]), /Reply not found/);
});

test('la réponse disparaît avec l’avis supprimé par son auteur', async () => {
  const track = await t.track();
  const mgr = await manager(track);
  const rid = await review(await newPilot('rv_cascade'), track);
  await t.as(mgr);
  await t.db.query("select reply_to_review($1, 'Merci beaucoup')", [rid]);
  await t.db.query('delete from track_reviews where id = $1', [rid]);
  assert.equal((await one('select count(*)::int as n from track_review_replies where review_id = $1', [rid])).n, 0);
});
