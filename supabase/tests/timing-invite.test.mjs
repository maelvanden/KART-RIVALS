import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

const send = async () => { await t.clearPushes(); await t.db.query('select send_timing_invites()'); return t.pushes(); };
const favorite = (pilot, track) => t.db.query('update profiles set home_track_id = $2 where id = $1', [pilot, track]);

test('une seule invitation, aux pilotes dont le circuit favori est compatible et qui n’ont rien relié', async () => {
  const compatible = await t.track('Circuit compatible');
  await t.db.query("update tracks set timing_provider = 'apex', timing_external_id = '9100' where id = $1", [compatible]);
  const other = await t.track('Circuit sans chrono');
  const pilots = {};
  for (const name of ['ti_ok', 'ti_other', 'ti_linked', 'ti_muted', 'ti_nodevice']) {
    pilots[name] = await t.pilot(name);
    await favorite(pilots[name], name === 'ti_other' ? other : compatible);
    if (name !== 'ti_nodevice') await t.device(pilots[name]);
  }
  await t.as(pilots.ti_linked);
  await t.db.query("select link_timing_provider('apex', $1, '9100', '1')", [compatible]);
  await t.db.query('insert into push_prefs (profile_id, reminders) values ($1, false)', [pilots.ti_muted]);
  await t.as(null);

  const pushes = await send();
  assert.deepEqual(pushes.map((p) => p.to), [`ExponentPushToken[${pilots.ti_ok}]`]);
  assert.equal(pushes[0].url, '/timing');
  assert.match(pushes[0].body, /Circuit compatible/);
  assert.deepEqual(await send(), [], 'jamais deux fois');

  await t.db.query('update push_prefs set reminders = true where profile_id = $1', [pilots.ti_muted]);
  assert.deepEqual((await send()).map((p) => p.to), [`ExponentPushToken[${pilots.ti_muted}]`]);
});

test('la fonction est réservée au serveur', async () => {
  await t.db.query('set role authenticated');
  try {
    await assert.rejects(t.db.query('select send_timing_invites()'), /permission denied/);
  } finally {
    await t.db.query('reset role');
  }
});
