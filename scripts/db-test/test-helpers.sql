-- Aides des tests pgTAP (schéma « tests », créé après les migrations par scripts/db-test/run.sh).

create schema if not exists tests;

-- Pilote avec compte auth ; wins fixe le nombre de matchs joués (facteur K : 40 sous 10 matchs).
create or replace function tests.create_pilot(p_username text, p_elo int default 1000, p_wins int default 0)
returns uuid language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role) values (v_id, lower(p_username) || '@test.local', 'authenticated', 'authenticated');
  insert into public.profiles (id, username, elo, wins) values (v_id, p_username, p_elo, p_wins);
  return v_id;
end $$;

create or replace function tests.create_track(p_name text default 'Circuit Test', p_city text default 'Angers')
returns uuid language sql as $$
  insert into public.tracks (name, city, location)
  values (p_name, p_city, extensions.st_setsrid(extensions.st_makepoint(-0.55, 47.47), 4326)::extensions.geography)
  returning id
$$;

-- Le pilote connecté pour la suite de la transaction (comme le JWT de Supabase) ; null = déconnecté.
create or replace function tests.login(p_id uuid)
returns void language sql as $$
  select set_config('request.jwt.claims',
                    case when p_id is null then '' else json_build_object('sub', p_id, 'role', 'authenticated')::text end,
                    true)
$$;

-- Défi déjà accepté entre deux pilotes.
create or replace function tests.accepted_challenge(p_challenger uuid, p_opponent uuid, p_track uuid,
                                                    p_format public.race_format default 'position')
returns uuid language sql as $$
  insert into public.challenges (challenger_id, opponent_id, track_id, format, status, responded_at)
  values (p_challenger, p_opponent, p_track, p_format, 'accepted', now())
  returning id
$$;

grant usage on schema tests to authenticated, service_role;
grant execute on all functions in schema tests to authenticated, service_role;
