import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const one = async (sql, params) => (await t.db.query(sql, params)).rows[0];
/** Pilote avec un appareil enregistré. */
const pilot = async (prefix, elo) => {
  const id = await t.pilot(`${prefix}_${Math.random().toString(36).slice(2, 7)}`, elo);
  const token = await t.device(id);
  return { id, token };
};
/** Notifications reçues par ce pilote depuis le dernier vidage. */
const inbox = async (p) => (await t.pushes()).filter((m) => m.to === p.token);

test('enregistrer un appareil : jeton Expo valide, plateforme connue, un appareil appartient au dernier pilote connecté', async () => {
  const a = await t.pilot('pu_reg_a');
  const b = await t.pilot('pu_reg_b');
  await t.as(a);
  await assert.rejects(t.db.query("select register_push_token('nimporte-quoi', 'ios')"), /Invalid push token/);
  await assert.rejects(t.db.query("select register_push_token('ExponentPushToken[abc]', 'windows')"), /Invalid push token/);
  await t.db.query("select register_push_token('ExponentPushToken[shared]', 'ios')");
  await t.as(b);
  await t.db.query("select register_push_token('ExponentPushToken[shared]', 'android')");
  const row = await one("select profile_id, platform from push_tokens where token = 'ExponentPushToken[shared]'");
  assert.deepEqual([row.profile_id, row.platform], [b, 'android']);
  await t.db.query("select unregister_push_token('ExponentPushToken[shared]')");
  assert.equal((await one("select count(*)::int as n from push_tokens where token = 'ExponentPushToken[shared]'")).n, 0);
});

test('un compte non connecté ne peut pas enregistrer d’appareil', async () => {
  await t.as(null);
  await assert.rejects(t.db.query("select register_push_token('ExponentPushToken[x]', 'ios')"), /Not authenticated/);
});

test('défi : l’adversaire est prévenu à l’envoi, le challenger à la réponse, jamais l’auteur de l’action', async () => {
  const track = await t.track('Circuit Push');
  const a = await pilot('pu_c_a');
  const b = await pilot('pu_c_b');
  await t.clearPushes();
  await t.as(a.id);
  const cid = (await one("insert into challenges (opponent_id, track_id) values ($1, $2) returning id", [b.id, track])).id;
  assert.deepEqual((await inbox(b)).map((m) => [m.title, m.url]), [['⚔️ Nouveau défi', `/challenge/${cid}`]]);
  assert.match((await inbox(b))[0].body, /Circuit Push/);
  assert.equal((await inbox(a)).length, 0);

  await t.clearPushes();
  await t.as(b.id);
  await t.db.query('select respond_challenge($1, true)', [cid]);
  assert.deepEqual((await inbox(a)).map((m) => m.title), ['✅ Défi accepté']);
  assert.equal((await inbox(b)).length, 0);
});

test('défi refusé : le challenger reçoit « refusé »', async () => {
  const track = await t.track();
  const a = await pilot('pu_d_a');
  const b = await pilot('pu_d_b');
  await t.as(a.id);
  const cid = (await one("insert into challenges (opponent_id, track_id) values ($1, $2) returning id", [b.id, track])).id;
  await t.clearPushes();
  await t.as(b.id);
  await t.db.query('select respond_challenge($1, false)', [cid]);
  assert.deepEqual((await inbox(a)).map((m) => m.title), ['❌ Défi refusé']);
});

test('résultat : à confirmer pour l’autre pilote, puis « validé » pour les deux, « contesté » pour le déclarant', async () => {
  const track = await t.track();
  const a = await pilot('pu_r_a');
  const b = await pilot('pu_r_b');
  const cid = await t.acceptedChallenge(a.id, b.id, track);
  await t.clearPushes();
  await t.as(a.id);
  const { id: mid } = await one('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]);
  assert.deepEqual((await inbox(b)).map((m) => m.title), ['🏁 Résultat à confirmer']);
  assert.equal((await inbox(a)).length, 0); // l'auteur de l'action n'est pas prévenu

  await t.clearPushes();
  await t.as(b.id);
  await t.db.query('select dispute_match($1)', [mid]);
  assert.deepEqual((await inbox(a)).map((m) => m.title), ['⚠️ Résultat contesté']);

  await t.clearPushes();
  await t.as(a.id);
  const again = await one('select * from submit_match_result($1, 1::smallint, 2::smallint)', [cid]);
  await t.clearPushes();
  await t.as(b.id);
  await t.db.query('select confirm_match($1)', [again.id]);
  const titles = (await inbox(a)).map((m) => m.title);
  assert.ok(titles.includes('🏆 Résultat validé'), titles.join(','));
  assert.match((await inbox(a)).find((m) => m.title === '🏆 Résultat validé').body, new RegExp('ELO est à jour'));
});

test('course : invitation à chaque invité, puis résultats à confirmer aux participants', async () => {
  const track = await t.track();
  const [o, a, b] = [await pilot('pu_rc_o'), await pilot('pu_rc_a'), await pilot('pu_rc_b')];
  await t.clearPushes();
  await t.as(o.id);
  const race = (await one('select create_race($1, $2::uuid[]) as id', [track, [a.id, b.id]])).id;
  assert.deepEqual((await inbox(a)).map((m) => m.title), ['🏁 Invitation à une course']);
  assert.deepEqual((await inbox(b)).map((m) => m.url), [`/race/${race}`]);
  assert.equal((await inbox(o)).length, 0);
  for (const p of [a, b]) { await t.as(p.id); await t.db.query('select respond_race($1, true)', [race]); }
  await t.clearPushes();
  await t.as(o.id);
  await t.db.query('select submit_race_result($1, $2::jsonb)', [race, JSON.stringify([o, a, b].map((p, i) => ({ pilot_id: p.id, position: i + 1 })))]);
  assert.deepEqual((await inbox(a)).map((m) => m.title), ['🏁 Résultats à confirmer']);
  assert.deepEqual((await inbox(b)).map((m) => m.title), ['🏁 Résultats à confirmer']);
});

test('coéquipiers : demande reçue, puis acceptation signalée au demandeur', async () => {
  const a = await pilot('pu_f_a');
  const b = await pilot('pu_f_b');
  await t.clearPushes();
  await t.as(a.id);
  const f = await one('select * from send_friend_request($1)', [b.id]);
  assert.deepEqual((await inbox(b)).map((m) => m.title), ['🤝 Demande de coéquipier']);
  await t.clearPushes();
  await t.as(b.id);
  await t.db.query('select * from respond_friend_request($1, true)', [f.id]);
  assert.deepEqual((await inbox(a)).map((m) => m.title), ['🤝 Nouveau coéquipier']);
});

test('écurie : invitation au pilote, candidature au staff (Team Principal et Directeur Sportif)', async () => {
  const tp = await pilot('pu_t_tp');
  const ds = await pilot('pu_t_ds');
  const guest = await pilot('pu_t_g');
  const applicant = await pilot('pu_t_ap');
  await t.as(tp.id);
  await t.db.query("select create_team('Push Racing', 'PSH')");
  await t.clearPushes();
  const inv = await one('select * from invite_to_team($1)', [ds.id]);
  assert.deepEqual((await inbox(ds)).map((m) => m.title), ['🛡️ Invitation d’écurie']);
  await t.as(ds.id);
  await t.db.query('select respond_team_invite($1, true)', [inv.id]);
  await t.as(tp.id);
  await t.db.query("select set_team_member_role($1, 'directeur_sportif')", [ds.id]);
  await t.db.query('select set_team_recruiting(true)');
  await t.clearPushes();
  await t.as(applicant.id);
  await t.db.query('select apply_to_team((select id from teams where tag = $1))', ['PSH']);
  assert.deepEqual((await inbox(tp)).map((m) => m.title), ['📩 Nouvelle candidature']);
  assert.deepEqual((await inbox(ds)).map((m) => m.title), ['📩 Nouvelle candidature']);
  assert.equal((await inbox(guest)).length, 0);
});

test('session ouverte : l’hôte est prévenu quand un pilote la rejoint, pas quand il s’inscrit lui-même', async () => {
  const host = await pilot('pu_s_h');
  const joiner = await pilot('pu_s_j');
  const track = await t.track();
  await t.clearPushes();
  await t.as(host.id);
  const sid = (await one("select create_open_session($1, now() + interval '2 hours', 4) as id", [track])).id;
  assert.equal((await t.pushes()).length, 0);
  await t.as(joiner.id);
  await t.db.query('select join_open_session($1)', [sid]);
  assert.deepEqual((await inbox(host)).map((m) => [m.title, m.url]), [['🙌 Un pilote te rejoint', `/sessions/${sid}`]]);
});

test('commentaire : l’auteur de la publication est prévenu', async () => {
  const author = await pilot('pu_cm_a');
  const fan = await pilot('pu_cm_b');
  await t.as(author.id);
  const post = (await one(`select create_post('{"caption":"Salut"}'::jsonb) as id`)).id;
  await t.clearPushes();
  await t.as(fan.id);
  await t.db.query("select add_comment($1, 'Bien joué')", [post]);
  const [m] = await inbox(author);
  assert.equal(m.title, '💬 Nouveau commentaire');
  assert.match(m.body, /Bien joué/);
});

test('Radio : un seul message est notifié tant que la conversation n’est pas relue', async () => {
  const a = await pilot('pu_ra_a');
  const b = await pilot('pu_ra_b');
  await t.as(a.id);
  const req = await one('select * from send_friend_request($1)', [b.id]);
  await t.as(b.id);
  await t.db.query('select * from respond_friend_request($1, true)', [req.id]);
  const conv = (await one('select get_direct_conversation($1) as id', [a.id])).id;
  await t.db.query("update conversation_members set last_read_at = now() - interval '1 minute' where conversation_id = $1", [conv]);
  await t.clearPushes();
  await t.as(a.id);
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'premier')", [conv, a.id]);
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'deuxième')", [conv, a.id]);
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'troisième')", [conv, a.id]);
  const received = await inbox(b);
  assert.equal(received.length, 1);
  assert.equal(received[0].url, `/radio/${conv}`);
  assert.equal((await inbox(a)).length, 0);
  // Après lecture, le message suivant notifie de nouveau.
  await t.db.query("update conversation_members set last_read_at = now() + interval '1 second' where conversation_id = $1", [conv]);
  await t.clearPushes();
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'quatrième')", [conv, a.id]);
  assert.equal((await inbox(b)).length, 1);
});

test('support : un message du pilote prévient les admins, une réponse de l’équipe prévient le pilote', async () => {
  const admin = await pilot('pu_sp_adm');
  await t.db.query('insert into app_admins (profile_id) values ($1)', [admin.id]);
  const p = await pilot('pu_sp_p');
  await t.as(p.id);
  const conv = (await one('select get_support_conversation() as id')).id;
  await t.clearPushes();
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'Bonjour, un souci')", [conv, p.id]);
  const toAdmin = await inbox(admin);
  assert.equal(toAdmin.length, 1);
  assert.match(toAdmin[0].title, /^Support · /);
  await t.clearPushes();
  await t.as(admin.id);
  await t.db.query("insert into messages (conversation_id, sender_id, body) values ($1, $2, 'On regarde')", [conv, admin.id]);
  assert.deepEqual((await inbox(p)).map((m) => m.title), ['Équipe Kart Rivals']);
});

test('un pilote qui a bloqué l’auteur ne reçoit pas sa notification', async () => {
  const a = await pilot('pu_bl_a');
  const b = await pilot('pu_bl_b');
  await t.as(b.id);
  await t.db.query('select block_pilot($1)', [a.id]);
  await t.clearPushes();
  await t.as(a.id);
  await t.db.query("select send_push(array[$1::uuid], 'Titre', 'Corps', '/x')", [b.id]);
  assert.equal((await inbox(b)).length, 0);
});

test('un pilote sans appareil ne génère aucun envoi ; plusieurs appareils reçoivent tous la notification', async () => {
  const a = await pilot('pu_dev_a');
  const nodevice = await t.pilot(`pu_nodev_${Math.random().toString(36).slice(2, 6)}`);
  const multi = await pilot('pu_multi');
  await t.db.query("insert into push_tokens (token, profile_id, platform) values ('ExponentPushToken[second]', $1, 'android')", [multi.id]);
  await t.clearPushes();
  await t.as(a.id);
  await t.db.query("select send_push(array[$1::uuid, $2::uuid], 'Salut', 'À tous', '/')", [nodevice, multi.id]);
  const sent = await t.pushes();
  assert.deepEqual(sent.map((m) => m.to).sort(), [multi.token, 'ExponentPushToken[second]'].sort());
  await t.clearPushes();
  await t.db.query("select send_push(array[$1::uuid], 'Salut', 'Personne', '/')", [nodevice]);
  assert.equal((await t.pushes()).length, 0);
});

test('envoi par lots de 100 appareils, titre et corps tronqués aux limites d’Expo', async () => {
  const a = await pilot('pu_batch_a');
  const ids = [];
  for (let i = 0; i < 120; i++) {
    const id = await t.pilot(`pu_b${i}_${Math.random().toString(36).slice(2, 5)}`);
    await t.db.query('insert into push_tokens (token, profile_id, platform) values ($1, $2, $3)', [`ExponentPushToken[b${id}]`, id, 'ios']);
    ids.push(id);
  }
  await t.clearPushes();
  await t.as(a.id);
  await t.db.query('select send_push($1::uuid[], $2, $3, $4)', [ids, 'T'.repeat(200), 'C'.repeat(400), '/']);
  const calls = (await t.db.query('select jsonb_array_length(body) as n from net._calls order by id')).rows.map((r) => r.n);
  assert.deepEqual(calls, [100, 20]);
  const [m] = await t.pushes();
  assert.equal(m.title.length, 80);
  assert.equal(m.body.length, 180);
});

test('une erreur d’envoi ne bloque jamais l’action qui l’a déclenchée', async () => {
  const track = await t.track();
  const a = await pilot('pu_err_a');
  const b = await pilot('pu_err_b');
  await t.db.query('alter table net._calls rename to _calls_off'); // le service de push « tombe »
  try {
    await t.as(a.id);
    const cid = (await one("insert into challenges (opponent_id, track_id) values ($1, $2) returning id", [b.id, track])).id;
    assert.ok(cid);
  } finally {
    await t.db.query('alter table net._calls_off rename to _calls');
  }
});
