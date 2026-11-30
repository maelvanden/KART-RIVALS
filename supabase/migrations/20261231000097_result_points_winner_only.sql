-- Bonus de victoire (+30 points) réservé au vainqueur.
-- Jusqu'ici, le bonus suivait le signe du gain d'ELO : sur une égalité, le pilote le moins bien classé gagne un peu
-- d'ELO et touchait le bonus comme s'il avait gagné ; en course, un 2e qui battait un favori aussi. Désormais : défi →
-- vainqueur du match ; course → 1re place (comme race_wins). Les points déjà versés ne sont pas repris.

create or replace function public.award_result_points()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_won boolean;
begin
  if new.match_id is null and new.race_id is null then
    return new; -- Time Attack : seul l'abandon passe par elo_history.
  end if;
  if new.match_id is not null then
    v_won := exists (select 1 from matches where id = new.match_id and winner_id = new.profile_id);
  else
    v_won := exists (
      select 1 from race_entries where race_id = new.race_id and pilot_id = new.profile_id and position = 1
    );
  end if;
  insert into point_transactions (profile_id, amount, reason, elo_history_id)
  values (new.profile_id,
          20 + case when v_won then 30 else 0 end,
          case when new.match_id is not null then 'match' else 'race' end::public.point_reason,
          new.id);
  return new;
end $$;

revoke execute on function public.award_result_points() from public, anon, authenticated;
