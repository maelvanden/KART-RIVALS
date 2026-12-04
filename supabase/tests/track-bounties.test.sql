-- Défis sponsorisés des kartings : publication, pilotes qualifiés par Time Attack certifié, lots et notifications.
begin;
set search_path = public, extensions, tests;
select plan(20);

create temp table ids as
select tests.create_track('SpeedPark Test') as track,
       tests.create_pilot('Boss_Kart') as boss,
       tests.create_pilot('Lea_B') as lea,
       tests.create_pilot('Max_B') as max,
       tests.create_pilot('Tom_B') as tom;
insert into track_admins (track_id, profile_id) select track, boss from ids;
update profiles set promo_push = true, home_track_id = (select track from ids) where id in (select lea from ids union select max from ids);
insert into push_tokens (profile_id, token, platform) select lea, 'ExponentPushToken[lea]', 'ios' from ids;

-- Chrono certifié (session validée) d'un pilote sur le circuit, ticket <minutes> après maintenant.
create function pg_temp.lap(p_pilot uuid, p_ms int, p_minutes int) returns void language sql as $$
  insert into time_attack_sessions (pilot_id, track_id) select p_pilot, track from pg_temp.ids;
  update time_attack_sessions
     set status = 'validated', best_lap_ms = p_ms, ticket_at = now() + make_interval(mins => p_minutes), validated_at = now()
   where pilot_id = p_pilot and status = 'on_track';
$$;

select tests.login((select lea from ids));
select throws_ok(format($$select save_track_bounty(%L, '{"title":"Bats 42.5","target_ms":42500,"ends_at":"2099-01-01","prize":"Session"}')$$,
                        (select track from ids)),
                 'Only the track admins can publish challenges', 'un pilote ne lance pas de défi');

select tests.login((select boss from ids));
delete from net.requests;
create temp table b as
select save_track_bounty((select track from ids),
                         jsonb_build_object('title', 'Bats 42.500', 'target_ms', 42500, 'starts_at', now() - interval '1 day',
                                            'ends_at', now() + interval '20 days', 'prize', 'Session offerte',
                                            'prize_code', 'gift42', 'max_winners', 1)) as id;
select is((select starts_at from track_bounties where id = (select id from b)), now(), 'pas de défi rétroactif : il commence à la publication');
select is((select count(*)::int from net.requests where body::text like '%Bats 42.500 s : Session offerte%'), 1,
          'nouveau défi notifié aux pilotes du circuit');
select throws_ok(format($$select save_track_bounty(null, jsonb_build_object('title','x','target_ms',41000,
                          'starts_at',(select starts_at from track_bounties where id = %1$L),'ends_at',now() + interval '20 days',
                          'prize','Session offerte','max_winners',1), %1$L)$$, (select id from b)),
                 'Challenge already started', 'défi commencé : le temps à battre est figé');
select throws_ok(format($$select save_track_bounty(null, jsonb_build_object('title','Bats 42.500','target_ms',42500,
                          'starts_at',(select starts_at from track_bounties where id = %1$L),'ends_at',now() + interval '2 days',
                          'prize','Session offerte','max_winners',1), %1$L)$$, (select id from b)),
                 'The end of a running challenge can only be pushed back', 'défi commencé : la fin ne peut que reculer');

-- Chronos : Léa d'abord (42.400), Max ensuite et plus vite (41.000), Tom trop lent, le patron du karting exclu.
select pg_temp.lap(boss, 40000, 5) from ids;
select pg_temp.lap(tom, 43000, 10) from ids;
select tests.login(null);
delete from net.requests;
select pg_temp.lap(lea, 42400, 20) from ids;
select pg_temp.lap(max, 41000, 30) from ids;
select is((select count(*)::int from net.requests where body::text like '%Défi réussi%'), 1,
          'défi réussi notifié (Léa a un appareil enregistré)');

select tests.login((select boss from ids));
select results_eq(
  format('select position, username, lap_ms, is_winner from bounty_qualifiers(%L)', (select id from b)),
  $$values (1, 'Lea_B', 42400, true), (2, 'Max_B', 41000, false)$$,
  'premier à rouler sous le temps gagne ; trop lents et admins du karting exclus');
select throws_ok(format('select delete_track_bounty(%L)', (select id from b)), 'Challenge already has winners',
                 'un défi déjà réussi ne se supprime plus');

-- Côté pilotes
select tests.login((select max from ids));
select is((select array[qualifiers, winners, my_position] from track_bounties_list() where id = (select id from b)),
          array[2, 1, 2], 'Max : qualifié 2e, un seul lot');
select ok(not (select i_won from track_bounties_list() where id = (select id from b)), 'Max n’a pas de lot');
select throws_ok(format('select claim_bounty_prize(%L)', (select id from b)), 'This pilot did not win this challenge',
                 'pas de code pour un non-gagnant');
set local role authenticated;
select throws_ok('select prize_code from public.track_bounties', '42501', null, 'le code n’est jamais lisible directement');
reset role;
select throws_ok(format('select manage_track_bounty(%L)', (select id from b)), 'Only the track admins can publish challenges',
                 'le code n’est lisible que du karting');

select tests.login((select lea from ids));
select is(claim_bounty_prize((select id from b)), 'GIFT42', 'la gagnante affiche son code (en majuscules)');
select ok((select i_claimed from track_bounties_list() where id = (select id from b)), 'retrait enregistré');
select is((select claimed_at from bounty_qualifiers((select id from b)) where username = 'Lea_B'), null,
          'les dates de retrait restent privées pour les pilotes');

select tests.login((select boss from ids));
select lives_ok(format('select set_bounty_prize_handed(%L, %L)', (select id from b), (select lea from ids)), 'lot remis');
select isnt((select handed_at from bounty_qualifiers((select id from b)) where username = 'Lea_B'), null, 'remise visible du karting');
select throws_ok(format('select set_bounty_prize_handed(%L, %L)', (select id from b), (select max from ids)),
                 'This pilot did not win this challenge', 'pas de remise à un non-gagnant');

-- Un chrono annulé après vérification sort du défi tout seul.
update time_attack_sessions set status = 'rejected' where pilot_id = (select lea from ids);
select is((select array_agg(username order by position) from bounty_qualifiers((select id from b)) where is_winner), array['Max_B'],
          'chrono de Léa annulé : Max récupère le lot');

select * from finish();
rollback;
