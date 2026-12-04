import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require=createRequire(process.env.PGLITE_PACKAGE || new URL('../../../../package.json',import.meta.url));
const { PGlite }=require('@electric-sql/pglite');
test('challenge SQL keeps public validated laps in-window, per-pilot bests and tied ranks; RPC is service-only',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table profiles(id uuid primary key,username text,is_discoverable boolean,is_demo boolean,banned_at timestamptz);
 create table lap_times_private(track_id uuid,pilot_id uuid,lap_ms int,confirmed_at timestamptz);
 insert into profiles values
 ('00000000-0000-0000-0000-000000000001','Public',true,false,null),
 ('00000000-0000-0000-0000-000000000002','Private',false,false,null),
 ('00000000-0000-0000-0000-000000000003','Demo',true,true,null),
 ('00000000-0000-0000-0000-000000000004','Banned',true,false,now()),
 ('00000000-0000-0000-0000-000000000005','Tie',true,false,null);
 insert into lap_times_private values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',34000,'2026-12-03'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',36000,'2026-12-05'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',35000,'2026-12-06'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',30000,'2026-12-11'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002',10000,'2026-12-05'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003',10000,'2026-12-05'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000004',10000,'2026-12-05'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005',35000,'2026-12-05');`);
 await db.exec(await readFile(new URL('../../../migrations/20261231000102_discord_community_challenges.sql',import.meta.url),'utf8'));
 const sql="select * from discord_challenge_laps('10000000-0000-0000-0000-000000000001','2026-12-04','2026-12-11')";
 const {rows}=await db.query(sql);assert.deepEqual(rows.map(r=>[r.username,r.lap_ms,Number(r.position)]),[['Public',35000,1],['Tie',35000,1]]);
 const perms=await db.query("select has_function_privilege('anon','discord_challenge_laps(uuid,timestamptz,timestamptz)','execute') as anon,has_function_privilege('authenticated','discord_challenge_laps(uuid,timestamptz,timestamptz)','execute') as auth,has_function_privilege('service_role','discord_challenge_laps(uuid,timestamptz,timestamptz)','execute') as service");assert.deepEqual(perms.rows[0],{anon:false,auth:false,service:true});
 }finally{await db.close();}
});
