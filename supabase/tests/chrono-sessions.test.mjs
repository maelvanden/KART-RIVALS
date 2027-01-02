import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';

let t;
before(async () => { t = await createDb(); });
after(async () => { await t.db.close(); });

// Les règles RLS ne s'appliquent qu'à un rôle non propriétaire.
async function asPilot(pilot, sql, params) {
  await t.as(pilot);
  await t.db.exec('grant usage on schema auth to authenticated; set role authenticated');
  try {
    return (await t.db.query(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
  }
}
const add = (pilot, track) =>
  asPilot(
    pilot,
    `insert into chrono_sessions (track_id, session_date, session_label, laps, best_lap_ms)
     values ($1, '2026-12-30', 'Session 20', '[{"n":6,"s":[23890,25973,20262],"ms":70125}]', 70125) returning pilot_id`,
    [track],
  );

test('chaque pilote ne voit et ne supprime que ses séances ; pas de doublon, pas de record créé', async () => {
  const a = await t.pilot('ch_a');
  const b = await t.pilot('ch_b');
  const track = await t.track();
  assert.equal((await add(a, track))[0].pilot_id, a);
  await assert.rejects(add(a, track), /chrono_sessions_once/);
  assert.equal((await asPilot(b, 'select * from chrono_sessions')).length, 0);
  assert.equal((await asPilot(b, 'delete from chrono_sessions returning id')).length, 0);
  assert.equal((await t.db.query('select * from lap_times_private where pilot_id = $1', [a])).rows.length, 0);
  assert.equal((await asPilot(a, 'delete from chrono_sessions returning id')).length, 1);
});

test('des tours illisibles sont refusés ; le quota de lecture se compte par jour', async () => {
  const a = await t.pilot('ch_c');
  const track = await t.track();
  await assert.rejects(
    asPilot(a, `insert into chrono_sessions (track_id, session_date, laps, best_lap_ms) values ($1, '2026-12-30', '{}', 70125)`, [track]),
    /check/,
  );
  await assert.rejects(asPilot(a, 'select register_chrono_scan($1)', [a]), /permission denied/);
  const count = async () => (await t.db.query('select register_chrono_scan($1) as n', [a])).rows[0].n;
  assert.equal(await count(), 1);
  assert.equal(await count(), 2);
});
