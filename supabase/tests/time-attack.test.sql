-- Time Attack : check-in, validation du ticket (record_time_attack_ticket, appelée par l'Edge Function) et abandons.
begin;
set search_path = public, extensions, tests;
select plan(32);

create temp table ids as
select tests.create_track() as track,
       tests.create_pilot('Lea_TA', 1200) as lea,
       tests.create_pilot('Max_TA', 1200) as max,
       tests.create_pilot('Dnf_TA', 1200) as dnf,
       tests.create_pilot('Upl_TA', 1200) as upl;

-- Appel de l'Edge Function : ticket lu le <ticket_at>, reçu maintenant.
create function pg_temp.record(p_session uuid, p_pilot uuid, p_ticket_at timestamptz, p_lap int,
                               p_name_key text default 'leadupont', p_sha text default 'sha-1',
                               p_received_at timestamptz default now())
returns jsonb language sql as $$
  select public.record_time_attack_ticket(p_session, p_pilot, p_ticket_at, p_lap, p_pilot || '/' || p_session || '/t.jpg',
                                          p_received_at, 'Léa Dupont', p_name_key, p_sha, 'texte OCR')
$$;

-- ===== Check-in =====
select tests.login((select lea from ids));
select throws_ok('select start_time_attack(gen_random_uuid())', 'Unknown track', 'circuit inconnu refusé');
create temp table s1 as select * from start_time_attack((select track from ids));
select is((select status::text from s1), 'on_track', 'check-in : session en piste');
select is((select check_in_at from s1), now(), 'heure du check-in prise par le serveur');
select is((select deadline_at - check_in_at from s1), interval '90 minutes', 'échéance : 90 minutes après le check-in');
select throws_ok(format('select start_time_attack(%L)', (select track from ids)),
                 'A Time Attack session is already in progress', 'une seule session en piste à la fois');

-- ===== Refus =====
select is(pg_temp.record((select id from s1), (select max from ids), now() + interval '1 minute', 47312) ->> 'code',
          'SESSION_NOT_FOUND', 'session d’un autre pilote : introuvable');
select throws_ok(format('select pg_temp.record(%L, %L, now() + interval ''1 minute'', 47312, p_received_at => now() + interval ''1 minute'')',
                        (select id from s1), (select lea from ids)),
                 'Invalid received_at', 'heure de réception dans le futur refusée');
select throws_ok(format('select pg_temp.record(%L, %L, now() + interval ''1 minute'', 47312, p_received_at => now() - interval ''6 minutes'')',
                        (select id from s1), (select lea from ids)),
                 'Invalid received_at', 'heure de réception trop ancienne refusée');
select is(pg_temp.record((select id from s1), (select lea from ids), now(), 47312) ->> 'code',
          'TICKET_BEFORE_CHECK_IN', 'règle d’or : un ticket à l’heure exacte du check-in est refusé');
select is(pg_temp.record((select id from s1), (select lea from ids), now() - interval '30 minutes', 47312) ->> 'code',
          'TICKET_BEFORE_CHECK_IN', 'ticket d’avant le check-in refusé');
select is(pg_temp.record((select id from s1), (select lea from ids), now() + interval '11 minutes', 47312) ->> 'code',
          'TICKET_IN_FUTURE', 'ticket daté de plus de 10 min après la réception : heure mal lue');
select is((select array[status::text, rejection_count::text, last_rejection_code] from time_attack_sessions where id = (select id from s1)),
          array['on_track', '3', 'TICKET_IN_FUTURE'], 'les refus sont comptés, la session reste en piste');

-- ===== Validation =====
select is(pg_temp.record((select id from s1), (select lea from ids), now() + interval '10 minutes', 47312) ->> 'ok',
          'true', 'ticket valide (tolérance de 10 min sur l’horloge du circuit)');
select is((select array[status::text, best_lap_ms::text, ticket_name_key] from time_attack_sessions where id = (select id from s1)),
          array['validated', '47312', 'leadupont'], 'session validée avec le meilleur tour du ticket');
select isnt((select validated_at from time_attack_sessions where id = (select id from s1)), null, 'date de validation enregistrée');
select is((select sum(amount)::int from point_transactions where profile_id = (select lea from ids) and reason = 'time_attack'), 30,
          'Time Attack validé : +30 points');
select is(pg_temp.record((select id from s1), (select lea from ids), now() + interval '2 minutes', 46000) ->> 'code',
          'SESSION_CLOSED', 'une session validée ne prend plus de ticket');
select is((select sum(amount)::int from point_transactions where profile_id = (select lea from ids) and reason = 'time_attack'), 30,
          'pas de points en double');

-- ===== Un ticket ne valide qu'une session, tous pilotes confondus =====
select tests.login((select max from ids));
create temp table s2 as select * from start_time_attack((select track from ids));
select is(pg_temp.record((select id from s2), (select max from ids), now() + interval '10 minutes', 47312, 'leadupont', 'sha-2') ->> 'code',
          'TICKET_ALREADY_USED', 'même heure, même nom, même tour : le ticket d’un ami est refusé');
select is(pg_temp.record((select id from s2), (select max from ids), now() + interval '9 minutes', 48100, 'maxmartin', 'sha-1') ->> 'code',
          'TICKET_ALREADY_USED', 'même photo (empreinte) refusée');
select is(pg_temp.record((select id from s2), (select max from ids), now() + interval '10 minutes', 48100, 'maxmartin', 'sha-2') ->> 'ok',
          'true', 'même session de karting, autre pilote sur la feuille : accepté');

-- ===== Échéance et abandon =====
select tests.login((select dnf from ids));
create temp table s3 as select * from start_time_attack((select track from ids));
update time_attack_sessions set check_in_at = now() - interval '100 minutes', deadline_at = now() - interval '10 minutes'
 where id = (select id from s3);
select is(pg_temp.record((select id from s3), (select dnf from ids), now() - interval '50 minutes', 47900, 'dnf', 'sha-3') ->> 'code',
          'DEADLINE_PASSED', 'ticket reçu après l’échéance refusé');

-- Pilote qui a bien envoyé sa photo avant l'échéance (lecture ratée) : vérification manuelle plutôt que DNF.
select tests.login((select upl from ids));
create temp table s4 as select * from start_time_attack((select track from ids));
update time_attack_sessions set check_in_at = now() - interval '100 minutes', deadline_at = now() - interval '10 minutes'
 where id = (select id from s4);
insert into storage.objects (bucket_id, name, created_at)
select 'time-attack-tickets', upl || '/' || (select id from s4) || '/photo.jpg', now() - interval '20 minutes' from ids;

select tests.login(null);
select is(expire_time_attack_sessions(), 2, 'le planificateur traite les deux sessions échues');
select is((select array[status::text, elo_penalty::text] from time_attack_sessions where id = (select id from s3)),
          array['dnf', '15'], 'sans ticket : abandon (DNF)');
select is((select elo from profiles where id = (select dnf from ids)), 1185, 'abandon : −15 ELO');
select is((select array[delta, k_factor::int] from elo_history where time_attack_id = (select id from s3)), array[-15, 0],
          'abandon inscrit dans l’historique ELO');
select is((select count(*)::int from point_transactions where profile_id = (select dnf from ids) and reason <> 'welcome'), 0,
          'un abandon ne rapporte pas de points');
select is((select array[status::text, review_auto::text] from time_attack_sessions where id = (select id from s4)),
          array['pending_review', 'true'], 'photo envoyée avant l’échéance : vérification manuelle');
select is((select elo from profiles where id = (select upl from ids)), 1200, 'en vérification : pas de pénalité');
select is(expire_time_attack_sessions(), 0, 'rien à traiter au passage suivant');

-- ===== Droits et pause =====
select set_config('t.session', (select id::text from s2), true);
set local role authenticated;
select throws_ok($$ select public.record_time_attack_ticket(current_setting('t.session')::uuid, gen_random_uuid(), now(), 47000,
                                                            'x', now(), 'x', 'x', 'x', 'x') $$,
                 '42501', null, 'un pilote ne peut pas valider un ticket lui-même (réservé à l’Edge Function)');
reset role;

update app_settings set time_attack_enabled = false;
select tests.login((select lea from ids));
select throws_ok(format('select start_time_attack(%L)', (select track from ids)), 'Time Attack is paused',
                 'Time Attack en pause : check-in refusé par le serveur');

select * from finish();
rollback;
