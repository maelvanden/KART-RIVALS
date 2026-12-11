-- Moteur ELO des défis, points gagnés en roulant et pénalité d'abandon du Time Attack.
-- Lancer : npx supabase test db (base locale démarrée par npx supabase start).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(42);

-- ---------- Jeu de données ----------
create function pg_temp.pilot(p_id uuid, p_name text) returns void language sql as $$
  insert into auth.users (id, email) values (p_id, p_name || '@test.local');
  insert into public.profiles (id, username) values (p_id, p_name);
$$;

-- Agit comme le pilote connecté (auth.uid()), avec les droits d'un client de l'appli.
create function pg_temp.as_pilot(p_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.as_admin() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

-- Défi accepté entre deux pilotes.
create function pg_temp.accepted_challenge(p_a uuid, p_b uuid, p_format race_format default 'position') returns uuid
language sql as $$
  insert into public.challenges (challenger_id, opponent_id, track_id, format, status, responded_at)
  values (p_a, p_b, '00000000-0000-0000-0000-0000000000ff', p_format, 'accepted', now())
  returning id;
$$;

insert into public.tracks (id, name, city, location)
values ('00000000-0000-0000-0000-0000000000ff', 'Circuit Test', 'Testville', 'POINT(2.35 48.85)');

select pg_temp.pilot('00000000-0000-0000-0000-00000000000a', 'pilote_a');
select pg_temp.pilot('00000000-0000-0000-0000-00000000000b', 'pilote_b');
select pg_temp.pilot('00000000-0000-0000-0000-00000000000c', 'pilote_c');

\set a '\'00000000-0000-0000-0000-00000000000a\'::uuid'
\set b '\'00000000-0000-0000-0000-00000000000b\'::uuid'
\set c '\'00000000-0000-0000-0000-00000000000c\'::uuid'

select is((select points from profiles where id = :a), 200, 'Inscription : 200 points de bienvenue');

-- ---------- Droits du client ----------
select pg_temp.as_pilot(:a);
select throws_ok(
  $$ update public.profiles set elo = 3000 where id = '00000000-0000-0000-0000-00000000000a' $$,
  '42501', null, 'Un pilote ne peut pas modifier son ELO');
select throws_ok(
  $$ update public.profiles set points = 99999 where id = '00000000-0000-0000-0000-00000000000a' $$,
  '42501', null, 'Un pilote ne peut pas modifier ses points');
select pg_temp.as_admin();

-- ---------- Défi au classement : A bat B, deux débutants à 1000 ----------
create temp table t (k text primary key, id uuid);
grant all on t to authenticated;
insert into t values ('c1', pg_temp.accepted_challenge(:a, :b));

select pg_temp.as_pilot(:a);
insert into t select 'm1', id from public.submit_match_result((select id from t where k = 'c1'), 1::smallint, 2::smallint);
select is((select winner_id from matches where id = (select id from t where k = 'm1')), :a, 'Le vainqueur est déduit des positions');
select isnt((select challenger_confirmed_at from matches where id = (select id from t where k = 'm1')), null,
  'Saisir le résultat vaut validation');
select throws_ok(
  format('select public.submit_match_result(%L, 2::smallint, 1::smallint)', (select id from t where k = 'c1')),
  'A result has already been submitted', 'Un résultat en attente ne peut pas être réécrit');

-- Un pilote extérieur ne peut ni valider ni contester.
select pg_temp.as_pilot(:c);
select throws_ok(format('select public.confirm_match(%L)', (select id from t where k = 'm1')),
  'Match not found', 'Un pilote extérieur ne peut pas valider');
select throws_ok(format('select public.dispute_match(%L)', (select id from t where k = 'm1')),
  'Match not found', 'Un pilote extérieur ne peut pas contester');

-- Revalider de son côté ne change rien tant que l'adversaire n'a pas validé.
select pg_temp.as_pilot(:a);
select public.confirm_match((select id from t where k = 'm1'));
select pg_temp.as_admin();
select is((select elo from profiles where id = :a), 1000, 'Pas d''ELO tant qu''un seul pilote a validé');

select pg_temp.as_pilot(:b);
select is((public.confirm_match((select id from t where k = 'm1'))).status, 'confirmed'::match_status,
  'La validation adverse confirme le match');
select pg_temp.as_admin();

select is((select elo from profiles where id = :a), 1020, 'Débutant (K=40) à ELO égal : +20 au vainqueur');
select is((select elo from profiles where id = :b), 980, 'Débutant (K=40) à ELO égal : −20 au perdant');
select is((select array[wins, losses] from profiles where id = :a), array[1, 0], 'Victoire comptée');
select is((select array[wins, losses] from profiles where id = :b), array[0, 1], 'Défaite comptée');
select is((select count(*)::int from elo_history where match_id = (select id from t where k = 'm1')), 2,
  'Une ligne d''historique ELO par pilote');
select is((select k_factor::int from elo_history where match_id = (select id from t where k = 'm1') and profile_id = :a), 40,
  'Facteur K enregistré');
select is((select status from challenges where id = (select id from t where k = 'c1')), 'completed'::challenge_status,
  'Le défi passe à terminé');
select is((select points from profiles where id = :a), 250, 'Vainqueur : +20 points de résultat, +30 de victoire');
select is((select points from profiles where id = :b), 220, 'Perdant : +20 points de résultat');

select pg_temp.as_pilot(:b);
select throws_ok(format('select public.confirm_match(%L)', (select id from t where k = 'm1')),
  'Match is not awaiting confirmation', 'Un match confirmé ne se valide pas deux fois');
select throws_ok(format('select public.dispute_match(%L)', (select id from t where k = 'm1')),
  'Match is not awaiting confirmation', 'Un match confirmé ne se conteste plus');
select pg_temp.as_admin();

-- ---------- Contestation puis ressaisie, au chrono ----------
insert into t values ('c2', pg_temp.accepted_challenge(:a, :b, 'lap_time'));
select pg_temp.as_pilot(:b);
select throws_ok(format('select public.submit_match_result(%L, 1::smallint, 2::smallint)', (select id from t where k = 'c2')),
  'Both lap times are required', 'Un défi au chrono exige les deux temps');
-- B se déclare vainqueur, A conteste.
insert into t select 'm2', id from public.submit_match_result((select id from t where k = 'c2'), null, null, 52000, 51000);
select pg_temp.as_pilot(:a);
select is((public.dispute_match((select id from t where k = 'm2'), 'Faux chrono')).status, 'disputed'::match_status,
  'Le résultat est contesté');
select pg_temp.as_admin();
select is((select array[challenger_confirmed_at, opponent_confirmed_at] from matches where id = (select id from t where k = 'm2')),
  array[null, null]::timestamptz[], 'La contestation efface les validations');
select is((select elo from profiles where id = :a), 1020, 'Pas d''ELO sur un résultat contesté');

-- A ressaisit le bon résultat, B l'accepte.
select pg_temp.as_pilot(:a);
select public.submit_match_result((select id from t where k = 'c2'), null, null, 50500, 51000);
select pg_temp.as_admin();
select is((select array[status::text, winner_id::text] from matches where id = (select id from t where k = 'm2')),
  array['awaiting_confirmation', '00000000-0000-0000-0000-00000000000a'],
  'Le résultat ressaisi remplace le contesté');
select pg_temp.as_pilot(:b);
select public.confirm_match((select id from t where k = 'm2'));
select pg_temp.as_admin();
-- A 1020 contre B 980 : espérance de A ≈ 0,557 → +18 / −18.
select is((select elo from profiles where id = :a), 1038, 'Le favori gagne moins (+18)');
select is((select elo from profiles where id = :b), 962, 'Le moins bien classé perd moins (−18)');

-- ---------- Égalité ----------
insert into t values ('c3', pg_temp.accepted_challenge(:c, :b));
select pg_temp.as_pilot(:c);
insert into t select 'm3', id from public.submit_match_result((select id from t where k = 'c3'), 1::smallint, 1::smallint);
select pg_temp.as_pilot(:b);
select public.confirm_match((select id from t where k = 'm3'));
select pg_temp.as_admin();
select is((select winner_id from matches where id = (select id from t where k = 'm3')), null, 'Positions égales : pas de vainqueur');
select is((select array[elo, draws] from profiles where id = :c), array[998, 1], 'Égalité contre moins bien classé : le favori perd un peu (−2)');
select is((select array[elo, draws] from profiles where id = :b), array[964, 1], 'Égalité contre mieux classé : l''outsider gagne un peu (+2)');
select is((select points from profiles where id = :c), 220, 'Égalité : +20 points, sans bonus de victoire');

-- ---------- Facteur K des pilotes confirmés et des légendes ----------
update profiles set elo = 1900, wins = 20 where id = :a;
update profiles set elo = 1900, wins = 20, losses = 0, draws = 0 where id = :c;
insert into t values ('c4', pg_temp.accepted_challenge(:a, :c));
select pg_temp.as_pilot(:a);
insert into t select 'm4', id from public.submit_match_result((select id from t where k = 'c4'), 1::smallint, 2::smallint);
select pg_temp.as_pilot(:c);
select public.confirm_match((select id from t where k = 'm4'));
select pg_temp.as_admin();
select is((select array[elo, k_factor::int] from profiles p join elo_history h on h.profile_id = p.id
            where p.id = :a and h.match_id = (select id from t where k = 'm4')), array[1908, 16],
  'Légende (≥ 1850, 10 matchs et plus) : K=16');

update profiles set elo = 1500, wins = 20, losses = 0, draws = 0 where id in (:a, :c);
insert into t values ('c5', pg_temp.accepted_challenge(:a, :c));
select pg_temp.as_pilot(:a);
insert into t select 'm5', id from public.submit_match_result((select id from t where k = 'c5'), 1::smallint, 2::smallint);
select pg_temp.as_pilot(:c);
select public.confirm_match((select id from t where k = 'm5'));
select pg_temp.as_admin();
select is((select elo from profiles where id = :a), 1512, 'Pilote confirmé (10 matchs et plus) : K=24');

-- ---------- Time Attack : abandon ----------
select pg_temp.as_pilot(:b);
insert into t select 'ta', id from public.start_time_attack('00000000-0000-0000-0000-0000000000ff');
select throws_ok($$ select public.start_time_attack('00000000-0000-0000-0000-0000000000ff') $$,
  'A Time Attack session is already in progress', 'Un seul Time Attack à la fois');
select pg_temp.as_admin();

select is(public.expire_time_attack_sessions(), 0, 'Rien n''expire avant l''échéance');
select is((select status from time_attack_sessions where id = (select id from t where k = 'ta')), 'on_track'::time_attack_status,
  'Toujours en piste avant l''échéance');

-- 90 min + 5 min de grâce dépassées, sans ticket.
update time_attack_sessions set check_in_at = now() - interval '2 hours', deadline_at = now() - interval '30 minutes'
 where id = (select id from t where k = 'ta');
select is((select elo from profiles where id = :b), 964, 'ELO avant abandon');
select is(public.expire_time_attack_sessions(), 1, 'La session sans ticket expire');
select is((select array[status::text, elo_penalty::text] from time_attack_sessions where id = (select id from t where k = 'ta')),
  array['dnf', '15'], 'Abandon : DNF et 15 ELO de pénalité');
select is((select elo from profiles where id = :b), 949, 'Abandon : −15 ELO');
select is((select points from profiles where id = :b), 260, 'Un abandon ne rapporte aucun point');

select * from finish();
rollback;
