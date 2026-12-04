-- Kart Rivals : le bonus de victoire (+30 points) ne va qu'au vainqueur.
-- Avant, il suivait la hausse d'ELO : sur une égalité entre pilotes de niveaux différents (ou une 3e place dans une
-- course contre plus forts), le moins bien classé touchait aussi le bonus sans avoir gagné.
--   - Défi : vainqueur = matches.winner_id (null pour une égalité : pas de bonus).
--   - Course : vainqueur = 1re place (comme race_wins sur la licence).
-- Les points déjà versés ne changent pas. L'annulation d'un résultat par un admin reprend toujours le montant versé.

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
    v_won := exists (select 1 from race_entries where race_id = new.race_id and pilot_id = new.profile_id and position = 1);
  end if;
  insert into point_transactions (profile_id, amount, reason, elo_history_id)
  values (new.profile_id,
          20 + case when v_won then 30 else 0 end,
          case when new.match_id is not null then 'match' else 'race' end::public.point_reason,
          new.id);
  return new;
end $$;
revoke execute on function public.award_result_points() from public, anon, authenticated;
