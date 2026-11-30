-- Remontée des plantages : écriture limitée, lecture réservée aux admins appli.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'pilote@test.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'admin@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-0000000000e1', 'pilote_e1'),
  ('00000000-0000-0000-0000-0000000000e2', 'admin_e2');
insert into app_admins (profile_id) values ('00000000-0000-0000-0000-0000000000e2');

create function pg_temp.as_user(p_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- Hors connexion.
select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
select lives_ok($$ select report_client_error('Boum avant connexion', null, '/(auth)') $$, 'Un plantage avant connexion est remonté');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select lives_ok(
  $$ select report_client_error(repeat('x', 900), repeat('s', 9000), '/challenge/[id]', true, 'ios', '1.2.0', 'abc') $$,
  'Message et pile trop longs sont tronqués au lieu d''être refusés');
select report_client_error('   ');
select throws_ok($$ select * from client_errors $$, '42501', null, 'Un pilote ne lit pas la table');
select throws_ok($$ select * from admin_client_error_groups() $$, 'Not allowed', 'Un pilote ne lit pas les plantages');

-- Une boucle d'erreurs côté appli ne remplit pas la base.
select report_client_error('Boucle') from generate_series(1, 50);

reset role;
select is((select count(*)::int from client_errors where user_id = '00000000-0000-0000-0000-0000000000e1'), 30,
  '30 plantages par compte et par heure au maximum (message vide ignoré)');
select is((select array[char_length(message), char_length(stack)] from client_errors where fatal), array[500, 4000],
  'Message limité à 500 caractères, pile à 4000');
select is((select user_id from client_errors where message = 'Boum avant connexion'), null, 'Pas de compte avant connexion');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select is((select occurrences from admin_client_error_groups() where message = 'Boucle'), 29,
  'L''admin voit les plantages regroupés');
select is((select pilots from admin_client_error_groups() where message = 'Boucle'), 1, 'avec le nombre de pilotes touchés');

select * from finish();
rollback;
