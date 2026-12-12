// Rejoue les vraies migrations de supabase/migrations dans PGlite (Postgres en WebAssembly).
// Les extensions et schémas fournis par Supabase (PostGIS, pg_cron, auth, storage…) sont remplacés par des
// bouchons minimaux : on teste la logique SQL de l'app (ELO, points, missions, Time Attack), pas Supabase.
import { readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PGLITE_PACKAGE || new URL('../../../package.json', import.meta.url));
const { PGlite } = require('@electric-sql/pglite');
const MIGRATIONS = new URL('../../migrations/', import.meta.url);

const STUBS = `
create role anon; create role authenticated; create role service_role; create role supabase_admin;
create schema auth; create schema extensions; create schema storage; create schema cron; create schema net; create schema realtime;
create publication supabase_realtime;
create domain extensions.geography as text;
create domain extensions.geometry as text;
create function extensions.st_setsrid(a anyelement, b int) returns text language sql immutable as $$ select a::text $$;
create function extensions.st_makepoint(x float8, y float8) returns text language sql immutable as $$ select x || ',' || y $$;
create function extensions.st_distance(a text, b text) returns float8 language sql immutable as $$ select 0::float8 $$;
create function extensions.st_dwithin(a text, b text, d float8) returns boolean language sql immutable as $$ select true $$;
create function extensions.st_x(a text) returns float8 language sql immutable as $$ select split_part(a, ',', 1)::float8 $$;
create function extensions.st_y(a text) returns float8 language sql immutable as $$ select split_part(a, ',', 2)::float8 $$;
create function extensions.geo_dist(a text, b text) returns float8 language sql immutable as $$ select 0::float8 $$;
create operator public.<-> (leftarg = text, rightarg = text, function = extensions.geo_dist);
create table net._calls(id bigserial primary key, url text, body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb default null, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language plpgsql as $$ declare v bigint; begin insert into net._calls (url, body, headers) values (url, body, headers) returning id into v; return v; end $$;
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.schedule(a text, b text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.unschedule(a text) returns boolean language sql as $$ select true $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb, created_at timestamptz default now());
create function storage.foldername(n text) returns text[] language sql immutable as $$ select string_to_array(n, '/') $$;
create function storage.filename(n text) returns text language sql immutable as $$ select n $$;
create table auth.users(
  instance_id uuid, id uuid primary key default gen_random_uuid(), aud text, role text, email text, encrypted_password text,
  email_confirmed_at timestamptz, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}',
  created_at timestamptz default now(), updated_at timestamptz, confirmation_token text, recovery_token text,
  email_change_token_new text, email_change text);
create table auth.identities(provider_id text, user_id uuid, identity_data jsonb, provider text,
  last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select 'authenticated' $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
`;

function adapt(sql) {
  return sql
    .replace(/create extension[^;]*;/gi, '')
    .replace(/create index[^;]*using gist[^;]*;/gi, '')
    .replace(/extensions\.geography\(\s*Point\s*,\s*4326\s*\)/gi, 'extensions.geography');
}

let counter = 0;
const id = (prefix) => `${prefix.repeat(8)}-0000-4000-8000-${String(++counter).padStart(12, '0')}`;

/** Base neuve avec toutes les migrations appliquées, plus des aides pour écrire les tests. */
export async function createDb() {
  const db = new PGlite();
  await db.exec(STUBS);
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    try {
      await db.exec(adapt(await readFile(new URL(f, MIGRATIONS), 'utf8')));
    } catch (e) {
      throw new Error(`Migration ${f} : ${e.message}`);
    }
  }
  const helpers = {
    db,
    /** Se fait passer pour ce pilote (auth.uid()). */
    async as(uid) {
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? '']);
    },
    async track(name) {
      const tid = id('a');
      name ??= `Circuit test ${counter}`;
      await db.query("insert into tracks (id, name, city, location) values ($1, $2, 'Angers', '0,0')", [tid, name]);
      return tid;
    },
    async pilot(username, elo = 1000) {
      const uid = id('b');
      await db.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${username}@test.local`]);
      await db.query('insert into profiles (id, username, elo) values ($1, $2, $3)', [uid, username, elo]);
      return uid;
    },
    async profile(uid) {
      return (await db.query('select * from profiles where id = $1', [uid])).rows[0];
    },
    async points(uid) {
      const { rows } = await db.query('select coalesce(sum(amount), 0)::int as sum from point_transactions where profile_id = $1', [uid]);
      return rows[0].sum;
    },
    /** Enregistre un appareil pour ce pilote : il peut alors recevoir des notifications push. */
    async device(uid, platform = 'ios') {
      await db.query('insert into push_tokens (token, profile_id, platform) values ($1, $2, $3)', [`ExponentPushToken[${uid}]`, uid, platform]);
      return `ExponentPushToken[${uid}]`;
    },
    /** Notifications envoyées au service d'Expo depuis le dernier vidage : [{ to, title, body, url }]. */
    async pushes() {
      const { rows } = await db.query('select body from net._calls order by id');
      return rows.flatMap((r) => r.body).map((m) => ({ to: m.to, title: m.title, body: m.body, url: m.data?.url }));
    },
    async clearPushes() { await db.query('delete from net._calls'); },
    /** Défi accepté entre deux pilotes, prêt pour la saisie du résultat. */
    async acceptedChallenge(a, b, trackId, format = 'position') {
      const cid = id('c');
      await db.query(
        "insert into challenges (id, challenger_id, opponent_id, track_id, format, status) values ($1, $2, $3, $4, $5, 'accepted')",
        [cid, a, b, trackId, format],
      );
      return cid;
    },
    /** Défi saisi par `a` (gagnant : positions 1 / 2) puis confirmé par `b`. Renvoie le match. */
    async playMatch(a, b, trackId, { aWins = true } = {}) {
      const cid = await helpers.acceptedChallenge(a, b, trackId);
      await helpers.as(a);
      const { rows } = await db.query('select * from submit_match_result($1, $2::smallint, $3::smallint)', [cid, aWins ? 1 : 2, aWins ? 2 : 1]);
      await helpers.as(b);
      const res = await db.query('select * from confirm_match($1)', [rows[0].id]);
      return res.rows[0];
    },
  };
  return helpers;
}
