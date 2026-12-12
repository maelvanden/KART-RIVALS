-- Kart Rivals : statistiques des nouveaux trophées (podiums, circuits, Time Attack, records, tournois).
-- Ajout pur : pilot_badge_stats (duels) reste tel quel, l'app lit les deux et ignore celle-ci si elle échoue.
--   - Victoires et podiums de course : compteurs de la licence (déjà corrigés par l'arbitrage admin).
--   - Circuits : tous ceux où le pilote a roulé, en duel, en course ou en Time Attack validé.
--   - Records détenus : circuits où le pilote est n°1 du classement des chronos ET où au moins un autre pilote
--     a un chrono (être seul au classement n'est pas un record). Les chronos viennent des duels au meilleur tour.
--   - Victoires de tournoi : tournois dont il est champion.

create or replace function public.pilot_trophy_stats(p_profile_id uuid)
returns table (
  race_wins int,
  race_podiums int,
  tracks_all int,
  time_attack_validated int,
  records_held int,
  tournaments_won int
)
language sql stable security definer set search_path = public as $$
  select
    coalesce((select p.race_wins from profiles p where p.id = p_profile_id), 0)::int,
    coalesce((select p.race_podiums from profiles p where p.id = p_profile_id), 0)::int,
    (select count(*) from (
       select c.track_id
         from matches m join challenges c on c.id = m.challenge_id
        where m.status = 'confirmed' and p_profile_id in (c.challenger_id, c.opponent_id)
       union
       select r.track_id
         from race_entries e join races r on r.id = e.race_id
        where e.pilot_id = p_profile_id and e.status = 'accepted' and r.status = 'confirmed'
       union
       select s.track_id
         from time_attack_sessions s
        where s.pilot_id = p_profile_id and s.status = 'validated'
     ) visited)::int,
    (select count(*) from time_attack_sessions s where s.pilot_id = p_profile_id and s.status = 'validated')::int,
    (select count(*) from lap_records_private r
      where r.pilot_id = p_profile_id and r.position = 1
        and (select count(*) from lap_records_private o where o.track_id = r.track_id) >= 2)::int,
    (select count(*) from tournaments t where t.champion_id = p_profile_id)::int;
$$;

revoke execute on function public.pilot_trophy_stats(uuid) from public, anon;
grant execute on function public.pilot_trophy_stats(uuid) to authenticated;
