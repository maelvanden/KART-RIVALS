import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
const newPilot = (prefix) => t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 8)}`);
const post = async (author, body = { caption: 'Belle session' }) => {
  await t.as(author);
  return (await one('select create_post($1::jsonb) as id', [JSON.stringify(body)])).id;
};
const feedIds = async (viewer, filter = 'all') => {
  await t.as(viewer);
  return (await t.db.query('select id from feed($1, null, 50)', [filter])).rows.map((r) => r.id);
};

/** Session Time Attack validée avec ce chrono (le pilote est parti il y a 60 min, ticket il y a 10 min). */
async function validatedSession(pilot, track, lap) {
  await t.as(pilot);
  const { id } = await one('select * from start_time_attack($1)', [track]);
  await t.db.query("update time_attack_sessions set check_in_at = now() - interval '60 minutes', deadline_at = now() + interval '30 minutes' where id = $1", [id]);
  const res = (await one(
    "select record_time_attack_ticket($1, $2, now() - interval '10 minutes', $3, 'p.jpg', now(), 'N', $4, $5, 'x') as r",
    [id, pilot, lap, `n${id}`, `sha-${id}`])).r;
  assert.equal(res.ok, true);
  return id;
}

test('publier : texte, chrono ou média suffit ; une publication vide est refusée', async () => {
  const a = await newPilot('fd_pub');
  assert.ok(await post(a, { caption: 'Salut' }));
  assert.ok(await post(a, { lap_ms: 34500 }));
  await t.as(a);
  await assert.rejects(t.db.query("select create_post('{}'::jsonb)"));
});

test('publier : le média doit être dans son propre dossier, 20 publications par jour', async () => {
  const a = await newPilot('fd_media');
  await t.as(a);
  await assert.rejects(t.db.query(`select create_post('{"media_path":"autre/photo.jpg","media_type":"image"}'::jsonb)`), /Invalid media/);
  assert.ok(await post(a, { media_path: `${a}/photo.jpg`, media_type: 'image' }));
  for (let i = 0; i < 19; i++) await post(a, { caption: `p${i}` });
  await assert.rejects(post(a, { caption: 'de trop' }), /Too many posts today/);
});

test('chrono certifié : lié à un Time Attack validé, le chrono et le circuit sont repris de la session', async () => {
  const a = await newPilot('fd_cert');
  const track = await t.track();
  const session = await validatedSession(a, track, 33210);
  const id = await post(a, { session_id: session, lap_ms: 1 }); // le chrono déclaré est ignoré
  const row = await one('select lap_ms, track_id, certified from feed_posts where id = $1', [id]);
  assert.deepEqual([row.lap_ms, row.track_id, row.certified], [33210, track, true]);
});

test('une session qui n’est pas à soi ou pas validée ne certifie rien', async () => {
  const a = await newPilot('fd_not_mine');
  const b = await newPilot('fd_other');
  const track = await t.track();
  const session = await validatedSession(a, track, 35000);
  await assert.rejects(post(b, { session_id: session }), /Time Attack session not found/);
  await t.as(b);
  const { id: pending } = await one('select * from start_time_attack($1)', [track]);
  await assert.rejects(post(b, { session_id: pending }), /Time Attack session not found/);
});

test('record du circuit : seul le chrono le plus rapide est marqué « record »', async () => {
  const track = await t.track();
  const fast = await newPilot('fd_fast');
  const slow = await newPilot('fd_slow');
  const sFast = await validatedSession(fast, track, 33000);
  const sSlow = await validatedSession(slow, track, 34000);
  const slowPost = await post(slow, { session_id: sSlow });
  const fastPost = await post(fast, { session_id: sFast });
  assert.equal((await one('select is_record from feed_posts where id = $1', [fastPost])).is_record, true);
  assert.equal((await one('select is_record from feed_posts where id = $1', [slowPost])).is_record, false);
});

test('filtres du fil : tout, coéquipiers, records, certifiés', async () => {
  const track = await t.track();
  const me = await newPilot('fd_me');
  const mate = await newPilot('fd_mate');
  const stranger = await newPilot('fd_stranger');
  await t.as(me);
  const req = await one('select * from send_friend_request($1)', [mate]);
  await t.as(mate);
  await t.db.query('select * from respond_friend_request($1, true)', [req.id]);
  const mine = await post(me);
  const mates = await post(mate);
  const strangers = await post(stranger);
  const cert = await post(stranger, { session_id: await validatedSession(stranger, track, 31000) });

  const all = await feedIds(me);
  for (const id of [mine, mates, strangers, cert]) assert.ok(all.includes(id));
  const friends = await feedIds(me, 'friends');
  assert.deepEqual(new Set(friends.filter((i) => [mine, mates, strangers, cert].includes(i))), new Set([mine, mates]));
  assert.ok((await feedIds(me, 'certified')).includes(cert));
  assert.ok(!(await feedIds(me, 'certified')).includes(strangers));
  assert.ok((await feedIds(me, 'records')).includes(cert));
});

test('réactions : on peut cocher et décocher ; plusieurs types ; type inconnu refusé', async () => {
  const author = await newPilot('fd_react_a');
  const fan = await newPilot('fd_react_b');
  const id = await post(author);
  await t.as(fan);
  assert.equal((await one("select toggle_reaction($1, 'fire') as on", [id])).on, true);
  assert.equal((await one("select toggle_reaction($1, 'clap') as on", [id])).on, true);
  let row = (await t.db.query('select reactions, my_reactions from feed($1, null, 50) where id = $2', ['all', id])).rows[0];
  assert.deepEqual(row.reactions, { fire: 1, clap: 1 });
  assert.deepEqual([...row.my_reactions].sort(), ['clap', 'fire']);
  assert.equal((await one("select toggle_reaction($1, 'fire') as on", [id])).on, false);
  row = (await t.db.query('select reactions from feed($1, null, 50) where id = $2', ['all', id])).rows[0];
  assert.deepEqual(row.reactions, { clap: 1 });
  await assert.rejects(t.db.query("select toggle_reaction($1, 'poop')", [id]));
});

test('commentaires : comptés dans le fil, longueur limitée, 30 par heure', async () => {
  const author = await newPilot('fd_com_a');
  const fan = await newPilot('fd_com_b');
  const id = await post(author);
  await t.as(fan);
  await t.db.query("select add_comment($1, 'Bravo !')", [id]);
  assert.equal((await t.db.query('select comments from feed($1, null, 50) where id = $2', ['all', id])).rows[0].comments, 1);
  await assert.rejects(t.db.query('select add_comment($1, $2)', [id, 'x'.repeat(501)]));
  for (let i = 1; i < 30; i++) await t.db.query("select add_comment($1, 'encore')", [id]);
  await assert.rejects(t.db.query("select add_comment($1, 'trop')", [id]), /Too many comments/);
});

test('blocage : plus de publication visible, de réaction ni de commentaire dans les deux sens', async () => {
  const a = await newPilot('fd_bl_a');
  const b = await newPilot('fd_bl_b');
  const pa = await post(a);
  const pb = await post(b);
  await t.as(a);
  await t.db.query('select block_pilot($1)', [b]);
  assert.ok(!(await feedIds(a)).includes(pb));
  assert.ok(!(await feedIds(b)).includes(pa));
  await t.as(b);
  await assert.rejects(t.db.query("select add_comment($1, 'salut')", [pa]), /Pilot unavailable/);
});

test('une publication signalée par 3 pilotes différents est masquée du fil, sauf pour son auteur', async () => {
  const author = await newPilot('fd_hide_a');
  const id = await post(author, { caption: 'contenu litigieux' });
  const reporters = [await newPilot('fd_hide_1'), await newPilot('fd_hide_2'), await newPilot('fd_hide_3')];
  for (const [i, r] of reporters.entries()) {
    await t.as(r);
    await t.db.query("select report_post($1, 'inappropriate')", [id]);
    const visible = (await feedIds(r)).includes(id);
    assert.equal(visible, i < 2, `après ${i + 1} signalement(s)`);
  }
  assert.ok((await feedIds(author)).includes(id));
  const bystander = await newPilot('fd_hide_by');
  assert.ok(!(await feedIds(bystander)).includes(id));
  await t.as(bystander);
  await assert.rejects(t.db.query("select toggle_reaction($1, 'like')", [id]), /Post not found/);
  await assert.rejects(t.db.query("select add_comment($1, 'x')", [id]), /Post not found/);
});

test('un commentaire signalé par 3 pilotes est masqué du compteur ; on ne se signale pas soi-même', async () => {
  const author = await newPilot('fd_cm_a');
  const troll = await newPilot('fd_cm_t');
  const id = await post(author);
  await t.as(troll);
  const cid = (await one("select add_comment($1, 'commentaire insultant') as id", [id])).id;
  await assert.rejects(t.db.query("select report_post($1, 'spam', null, $2)", [id, cid]), /cannot report yourself/);
  for (const r of [await newPilot('fd_cm_1'), await newPilot('fd_cm_2'), await newPilot('fd_cm_3')]) {
    await t.as(r);
    await t.db.query("select report_post($1, 'harassment', null, $2)", [id, cid]);
  }
  assert.notEqual((await one('select hidden_at from post_comments where id = $1', [cid])).hidden_at, null);
  await t.as(author);
  assert.equal((await t.db.query('select comments from feed($1, null, 50) where id = $2', ['all', id])).rows[0].comments, 0);
});

test('pagination : « avant » exclut les publications plus récentes, la limite est respectée', async () => {
  const a = await newPilot('fd_page');
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const id = await post(a, { caption: `n${i}` });
    await t.db.query("update feed_posts set created_at = now() - make_interval(hours => $2) where id = $1", [id, 30 - i]); // n2 le plus récent
    ids.push(id);
  }
  await t.as(a);
  const mine = (await t.db.query("select id, created_at from feed('friends', null, 50) order by created_at desc")).rows;
  assert.deepEqual(mine.map((r) => r.id), [ids[2], ids[1], ids[0]]);
  const older = (await t.db.query("select id from feed('friends', $1, 50)", [mine[0].created_at])).rows.map((r) => r.id);
  assert.deepEqual(older, [ids[1], ids[0]]);
  assert.equal((await t.db.query("select id from feed('friends', null, 2)")).rows.length, 2);
  assert.equal((await t.db.query("select id from feed('friends', null, 0)")).rows.length, 1); // plancher à 1
});
