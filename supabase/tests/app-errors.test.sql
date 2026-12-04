-- Suivi des plantages : envoi par l'appli, regroupement, alertes, garde-fous et panel admin.
begin;
set search_path = public, extensions, tests;
select plan(20);

create temp table ids as
select tests.create_pilot('Lea_err') as lea, tests.create_pilot('Max_err') as max, tests.create_pilot('Admin_err') as admin;
insert into app_admins (profile_id) select admin from ids;
insert into push_tokens (profile_id, token, platform) select admin, 'ExponentPushToken[admin]', 'ios' from ids;
delete from net.requests;

create function pg_temp.err(p_message text, p_kind text default 'render', p_route text default '/track/1')
returns jsonb language sql as $$
  select jsonb_build_object('kind', p_kind, 'message', p_message, 'stack', 'at TrackScreen (bundle:1:42)',
                            'route', p_route, 'app_version', '1.2.0', 'platform', 'ios', 'occurred_at', now())
$$;

-- ===== Envoi =====
select tests.login((select lea from ids));
set local role authenticated;
select is(report_app_errors(jsonb_build_array(pg_temp.err('Cannot read property ''elo'' of undefined (id 12)'))), 1,
          'un pilote connecté envoie une erreur');
reset role;
select is((select profile_id from app_errors), (select lea from ids), 'rattachée au pilote');
select is((select count(*)::int from net.requests where body::text like '%Nouveau plantage%'), 1,
          'nouveau plantage : alerte aux admins appli');

select tests.login((select max from ids));
select is(report_app_errors(jsonb_build_array(pg_temp.err('Cannot read property ''elo'' of undefined (id 987)'),
                                              pg_temp.err('Network glitch', 'error', '/feed'))), 2, 'envoi groupé');
select is((select count(distinct fingerprint)::int from app_errors), 2, 'mêmes erreurs aux nombres près : même groupe');
select is((select count(*)::int from net.requests where body::text like '%Nouveau plantage%'), 2,
          'pas de nouvelle alerte pour un plantage déjà connu');

select tests.login(null);
set local role anon;
select is(report_app_errors(jsonb_build_array(pg_temp.err('Crash before login', 'fatal', '/'))), 1,
          'un plantage avant connexion est accepté');
reset role;
select is((select profile_id from app_errors where message = 'Crash before login'), null, 'sans pilote');

-- ===== Garde-fous =====
select tests.login((select lea from ids));
select is(report_app_errors(jsonb_build_array(jsonb_build_object('kind', 'bogus', 'message', 'x'),
                                              jsonb_build_object('kind', 'error', 'message', '  '))), 0,
          'type inconnu ou message vide ignorés');
select throws_ok($$ select report_app_errors('{"message": "x"}') $$, 'Invalid error report', 'il faut un tableau');
select throws_ok($$ select report_app_errors('[{"message": "x", "occurred_at": "pas une date"}]') $$, 'Invalid error report',
                 'date illisible refusée');
select is(report_app_errors((select jsonb_agg(pg_temp.err('Loop ' || i)) from generate_series(1, 30) i)), 20,
          'au plus 20 erreurs par envoi');
select is(report_app_errors((select jsonb_agg(pg_temp.err('Loop ' || i)) from generate_series(1, 20) i)), 20, 'second envoi');
select is(report_app_errors((select jsonb_agg(pg_temp.err('Loop ' || i)) from generate_series(1, 20) i)), 19,
          'au plus 60 erreurs par heure et par pilote');
select is((select length(message) from app_errors order by id desc limit 1) <= 500, true, 'messages tronqués');

-- ===== Panel =====
select tests.login((select max from ids));
select throws_ok('select * from admin_app_errors()', 'Only app admins can do this', 'panel réservé aux admins appli');

select tests.login((select admin from ids));
select is((select array[occurrences, pilots] from admin_app_errors() where message like 'Cannot read%'), array[2, 2],
          'groupe : 2 occurrences, 2 pilotes touchés');
select lives_ok(format('select admin_resolve_app_error(%L)', (select fingerprint from app_errors where message like 'Cannot read%' limit 1)),
                'marqué corrigé');
select is((select count(*)::int from admin_app_errors() where message like 'Cannot read%'), 0, 'un groupe corrigé disparaît de la liste');

-- Il revient s'il se reproduit après la correction.
update app_error_resolutions set resolved_at = now() - interval '1 minute';
delete from net.requests;
select tests.login((select lea from ids));
select report_app_errors(jsonb_build_array(pg_temp.err('Cannot read property ''elo'' of undefined (id 5)')));
select tests.login((select admin from ids));
select is((select regressed from admin_app_errors() where message like 'Cannot read%'), true,
          'plantage revenu après correction : réaffiché et signalé');

select * from finish();
rollback;
