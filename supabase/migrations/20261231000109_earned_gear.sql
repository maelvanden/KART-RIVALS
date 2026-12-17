-- Kart Rivals : des objets de garage à gagner en jouant (pas seulement à acheter).
--   Casque Duelliste  : 10 duels joués          Gants Vainqueur     : 25 victoires
--   Protège-côtes Invaincu : 5 victoires d'affilée   Bottines Explorateur : rouler sur 10 circuits
--   Combinaison Tournoi : gagner un tournoi     Casque Record       : détenir un record de circuit
-- claim_earned_gear() : le pilote connecté récupère les objets dont il remplit la condition ; renvoie les nouveaux.
-- L'appli l'appelle à l'ouverture du garage (idempotent : un objet déjà possédé n'est pas redonné).

insert into public.gear_items (id, slot, name, rarity, price, unlock_rank, sort, reward_text) values
  ('helmet-duelist',   'helmet',        'Casque Duelliste',        'rare',      0, null, 9,  'Joue 10 duels.'),
  ('helmet-record',    'helmet',        'Casque Record',           'legendary', 0, null, 10, 'Détiens un record de circuit.'),
  ('suit-tournament',  'suit',          'Combinaison Tournoi',     'epic',      0, null, 9,  'Gagne un tournoi.'),
  ('gloves-victor',    'gloves',        'Gants Vainqueur',         'rare',      0, null, 7,  'Remporte 25 victoires.'),
  ('shoes-explorer',   'shoes',         'Bottines Explorateur',    'rare',      0, null, 7,  'Roule sur 10 circuits différents.'),
  ('rib-unbeaten',     'rib_protector', 'Protège-côtes Invaincu',  'epic',      0, null, 7,  'Enchaîne 5 victoires d''affilée.')
on conflict (id) do nothing;

create or replace function public.claim_earned_gear()
returns text[]
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_profile profiles;
  v_stats record;
  v_streak int;
  v_new text[] := '{}';
  v_id text;
  v_earned text[] := '{}';
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  select * into v_profile from profiles where id = v_uid;
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  select * into v_stats from pilot_trophy_stats(v_uid);

  select coalesce(max(n), 0) into v_streak from (
    select count(*) as n from (
      select row_number() over (order by created_at, id) - row_number() over (partition by delta > 0 order by created_at, id) as grp, delta
        from elo_history where profile_id = v_uid
    ) x where delta > 0 group by grp
  ) y;

  if v_profile.wins + v_profile.losses >= 10 then v_earned := array_append(v_earned, 'helmet-duelist'::text); end if;
  if v_profile.wins >= 25 then v_earned := array_append(v_earned, 'gloves-victor'::text); end if;
  if v_streak >= 5 then v_earned := array_append(v_earned, 'rib-unbeaten'::text); end if;
  if v_stats.tracks_all >= 10 then v_earned := array_append(v_earned, 'shoes-explorer'::text); end if;
  if v_stats.tournaments_won >= 1 then v_earned := array_append(v_earned, 'suit-tournament'::text); end if;
  if v_stats.records_held >= 1 then v_earned := array_append(v_earned, 'helmet-record'::text); end if;

  foreach v_id in array v_earned loop
    insert into user_items (profile_id, item_id) values (v_uid, v_id) on conflict do nothing;
    if found then v_new := array_append(v_new, v_id); end if;
  end loop;
  return v_new;
end $$;
revoke execute on function public.claim_earned_gear() from public, anon;
grant execute on function public.claim_earned_gear() to authenticated;
