-- Moteur ELO des défis : submit_match_result → confirm_match (et dispute_match).
begin;
set search_path = public, extensions, tests;
select plan(41);

create temp table ids as
select tests.create_track() as track,
       tests.create_pilot('Lea_new', 1000) as lea,         -- moins de 10 matchs : K = 40
       tests.create_pilot('Max_new', 1000) as max,
       tests.create_pilot('Vet_1400', 1400, 20) as vet,    -- 20 matchs : K = 24
       tests.create_pilot('Ace_1900', 1900, 20) as ace,    -- 1850 et plus : K = 16
       tests.create_pilot('Pro_1900', 1900, 20) as pro,
       tests.create_pilot('Mid_1200', 1200, 10) as mid,
       tests.create_pilot('Outsider', 1000) as outsider,
       tests.create_pilot('Nine_m', 1000, 9) as nine,        -- 9 matchs : encore K 40
       tests.create_pilot('Ten_m', 1000, 10) as ten,         -- 10 matchs : K 24
       tests.create_pilot('Edge_1850', 1850, 20) as e1850,   -- pile 1850 : K 16
       tests.create_pilot('Edge_1849', 1849, 20) as e1849;   -- 1849 : K 24

-- ===== 1. Deux débutants à 1000, Léa gagne =====
create temp table c1 as select tests.accepted_challenge(lea, max, track) as id from ids;

select tests.login((select lea from ids));
create temp table m1 as select * from submit_match_result((select id from c1), 1::smallint, 2::smallint);
select is((select status::text from m1), 'awaiting_confirmation', 'résultat saisi : en attente de confirmation');
select is((select winner_id from m1), (select lea from ids), 'position 1 contre 2 : Léa gagne');
select isnt((select challenger_confirmed_at from m1), null, 'la saisie vaut confirmation pour celui qui saisit');

-- Confirmer deux fois soi-même ne suffit pas.
select is((confirm_match((select id from m1))).status::text, 'awaiting_confirmation', 'une seule confirmation : ELO inchangé');
select is((select elo from profiles where id = (select lea from ids)), 1000, 'ELO de Léa inchangé avant la 2e confirmation');

-- Un pilote extérieur ne peut ni confirmer ni contester.
select tests.login((select outsider from ids));
select throws_ok(format('select confirm_match(%L)', (select id from m1)), 'Match not found', 'un tiers ne peut pas confirmer');
select throws_ok(format('select dispute_match(%L)', (select id from m1)), 'Match not found', 'un tiers ne peut pas contester');

select tests.login((select max from ids));
select is((confirm_match((select id from m1))).status::text, 'confirmed', 'deux confirmations : résultat validé');
select is((select elo from profiles where id = (select lea from ids)), 1020, 'gagnante à 1000 contre 1000 (K 40) : +20');
select is((select elo from profiles where id = (select max from ids)), 980, 'perdant : −20');
select is((select array[wins, losses, draws] from profiles where id = (select lea from ids)), array[1, 0, 0], 'Léa : 1 victoire');
select is((select array[wins, losses, draws] from profiles where id = (select max from ids)), array[0, 1, 0], 'Max : 1 défaite');
select is((select status::text from challenges where id = (select id from c1)), 'completed', 'le défi passe en terminé');
select results_eq(
  format('select profile_id, elo_before, elo_after, delta, k_factor::int from elo_history where match_id = %L order by elo_after desc',
         (select id from m1)),
  format('values (%L::uuid, 1000, 1020, 20, 40), (%L::uuid, 1000, 980, -20, 40)', (select lea from ids), (select max from ids)),
  'historique ELO : avant, après, écart et facteur K des deux pilotes');
select is((select sum(amount)::int from point_transactions where profile_id = (select lea from ids) and reason = 'match'), 50,
          'points : 20 pour le résultat + 30 pour la victoire');
select is((select sum(amount)::int from point_transactions where profile_id = (select max from ids) and reason = 'match'), 20,
          'points : 20 pour le perdant');
select throws_ok(format('select confirm_match(%L)', (select id from m1)), 'Match is not awaiting confirmation',
                 'un résultat validé ne se confirme plus');
select throws_ok(format('select submit_match_result(%L, 2::smallint, 1::smallint)', (select id from c1)),
                 'Challenge must be accepted before submitting a result', 'un défi terminé ne prend plus de résultat');

-- ===== 2. Surprise : un débutant (1000, K 40) bat un pilote à 1400 (K 24) =====
create temp table c2 as select tests.accepted_challenge(outsider, vet, track, 'lap_time') as id from ids;
select tests.login((select vet from ids));
select throws_ok(format('select submit_match_result(%L, null, null, 50000, null)', (select id from c2)),
                 'Both lap times are required', 'au meilleur tour : les deux temps sont obligatoires');
create temp table m2 as select * from submit_match_result((select id from c2), null, null, 50000, 51000);
select is((select winner_id from m2), (select outsider from ids), 'au meilleur tour : le plus rapide gagne');
select tests.login((select outsider from ids));
select lives_ok(format('select confirm_match(%L)', (select id from m2)), 'confirmation du débutant');
-- Probabilité attendue 1/11 : 1000 + 40 × 10/11 = 1036,4 ; 1400 − 24 × 10/11 = 1378,2.
select is((select elo from profiles where id = (select outsider from ids)), 1036, 'exploit contre 1400 : +36');
select is((select elo from profiles where id = (select vet from ids)), 1378, 'favori battu (K 24) : −22');

-- ===== 3. Égalité 1200 (K 24) contre 1000 (K 40) : le moins bien classé gagne des points =====
create temp table c3 as select tests.accepted_challenge(mid, lea, track) as id from ids;
update profiles set elo = 1000 where id = (select lea from ids);
select tests.login((select mid from ids));
create temp table m3 as select * from submit_match_result((select id from c3), 2::smallint, 2::smallint);
select is((select winner_id from m3), null, 'même position : égalité');
select tests.login((select lea from ids));
select lives_ok(format('select confirm_match(%L)', (select id from m3)), 'égalité confirmée');
select is((select elo from profiles where id = (select mid from ids)), 1194, 'égalité : le favori perd 6 points');
select is((select elo from profiles where id = (select lea from ids)), 1010, 'égalité : l’outsider gagne 10 points');
select is((select draws from profiles where id = (select mid from ids)), 1, 'égalité comptée');
select results_eq(
  format('select h.delta > 0, t.amount from elo_history h join point_transactions t on t.elo_history_id = h.id
           where h.match_id = %L order by h.delta', (select id from m3)),
  $$values (false, 20), (true, 20)$$,
  'égalité : 20 points chacun, pas de bonus de victoire même pour celui qui gagne de l’ELO');

-- ===== 4. Haut niveau (K 16) =====
create temp table c4 as select tests.accepted_challenge(ace, pro, track) as id from ids;
select tests.login((select ace from ids));
create temp table m4 as select * from submit_match_result((select id from c4), 2::smallint, 1::smallint);
select tests.login((select pro from ids));
select lives_ok(format('select confirm_match(%L)', (select id from m4)), 'confirmation');
select is((select array[elo, (select k_factor::int from elo_history where match_id = (select id from m4) and profile_id = p.id)]
             from profiles p where id = (select pro from ids)), array[1908, 16], 'à 1900 : K 16, +8 pour le vainqueur');

-- ===== 5. Contestation puis nouvelle saisie =====
create temp table c5 as select tests.accepted_challenge(max, outsider, track) as id from ids;
select tests.login((select max from ids));
create temp table m5 as select * from submit_match_result((select id from c5), 1::smallint, 2::smallint);
select tests.login((select outsider from ids));
select is((dispute_match((select id from m5), 'J’étais devant')).status::text, 'disputed', 'résultat contesté');
select throws_ok(format('select confirm_match(%L)', (select id from m5)), 'Match is not awaiting confirmation',
                 'un résultat contesté ne se confirme pas');
select is((submit_match_result((select id from c5), 2::smallint, 1::smallint)).winner_id, (select outsider from ids),
          'après contestation, le résultat se ressaisit');

-- ===== 6. Frontières du facteur K =====
create temp table c6 as select tests.accepted_challenge(nine, ten, track) as id from ids;
select tests.login((select nine from ids));
create temp table m6 as select * from submit_match_result((select id from c6), 1::smallint, 2::smallint);
select tests.login((select ten from ids));
select lives_ok(format('select confirm_match(%L)', (select id from m6)), 'confirmation');
select is((select array_agg(k_factor::int order by elo_after desc) from elo_history where match_id = (select id from m6)), array[40, 24],
          '9 matchs : K 40 ; 10 matchs : K 24');

create temp table c7 as select tests.accepted_challenge(e1850, e1849, track) as id from ids;
select tests.login((select e1850 from ids));
create temp table m7 as select * from submit_match_result((select id from c7), 2::smallint, 1::smallint);
select tests.login((select e1849 from ids));
select lives_ok(format('select confirm_match(%L)', (select id from m7)), 'confirmation');
select is(array[(select elo from profiles where id = (select e1850 from ids)), (select elo from profiles where id = (select e1849 from ids))],
          array[1842, 1861], 'à 1850 : K 16 (−8) ; à 1849 : K 24 (+12)');

-- ===== 7. Course à plusieurs : bonus de victoire à la 1re place seulement =====
create temp table r1 as select gen_random_uuid() as id;
insert into races (id, organizer_id, track_id, status) select (select id from r1), max, track, 'awaiting_confirmation' from ids;
insert into race_entries (race_id, pilot_id, status, position)
select (select id from r1), p, 'accepted', pos
  from ids, lateral (values (max, 1), (ace, 2), (outsider, 3)) v(p, pos);
-- ELO en hausse pour les trois : seul le premier touche le bonus.
insert into elo_history (race_id, profile_id, elo_before, elo_after, k_factor)
select (select id from r1), p, 1000, 1010, 40 from ids, lateral (values (max), (ace), (outsider)) v(p);
select is((select amount from point_transactions t join elo_history h on h.id = t.elo_history_id
            where h.race_id = (select id from r1) and h.profile_id = (select max from ids)), 50, 'course : le premier touche 20 + 30');
select is((select amount from point_transactions t join elo_history h on h.id = t.elo_history_id
            where h.race_id = (select id from r1) and h.profile_id = (select ace from ids)), 20, 'course : 2e, 20 points');
select is((select amount from point_transactions t join elo_history h on h.id = t.elo_history_id
            where h.race_id = (select id from r1) and h.profile_id = (select outsider from ids)), 20,
          'course : 3e avec ELO en hausse, toujours 20 points');

select * from finish();
rollback;
