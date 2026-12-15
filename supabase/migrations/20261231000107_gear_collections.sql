-- Kart Rivals : plus d'objets dans le garage, dont des récompenses de saison.
--   - 10 nouveaux objets à acheter : collections Glace, Coucher de soleil et Camouflage (2 par emplacement).
--   - gear_items.reward_text : un objet qui ne s'achète pas et ne se réclame pas, il se gagne. Le texte dit comment.
--   - Récompenses de saison (à la fermeture d'une saison, via season_results) :
--       Casque Laurier : top 3 de la saison ; Combinaison Laurier : n°1 de la saison.
-- À appliquer après 105 (saisons) : l'attribution repose sur season_results.

alter table public.gear_items add column if not exists reward_text text;

-- La règle « tout objet hors location s'achète ou se gagne par un rang » accepte aussi les récompenses (reward_text).
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.gear_items'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%unlock_rank IS NOT NULL%' and pg_get_constraintdef(oid) not ilike '%reward_text%'
  loop
    execute format('alter table public.gear_items drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.gear_items drop constraint if exists gear_items_purchasable_or_earned;
alter table public.gear_items add constraint gear_items_purchasable_or_earned
  check (rarity = 'starter' or price > 0 or unlock_rank is not null or reward_text is not null);

insert into public.gear_items (id, slot, name, rarity, price, unlock_rank, sort, reward_text) values
  ('helmet-ice',     'helmet', 'Casque Glace',               'common',    150, null, 6,  null),
  ('helmet-sunset',  'helmet', 'Casque Coucher de soleil',   'rare',      450, null, 7,  null),
  ('helmet-laurel',  'helmet', 'Casque Laurier',             'legendary', 0,   null, 8,  'Termine dans les 3 premiers d''une saison.'),

  ('suit-camo',      'suit', 'Combinaison Camouflage',       'common',    150, null, 6,  null),
  ('suit-sunset',    'suit', 'Combinaison Coucher de soleil','rare',      450, null, 7,  null),
  ('suit-laurel',    'suit', 'Combinaison Laurier',          'legendary', 0,   null, 8,  'Termine n°1 d''une saison.'),

  ('gloves-ice',     'gloves', 'Gants Glace',                'common',    100, null, 5,  null),
  ('gloves-sunset',  'gloves', 'Gants Coucher de soleil',    'rare',      300, null, 6,  null),

  ('shoes-camo',     'shoes', 'Bottines Camouflage',         'common',    100, null, 5,  null),
  ('shoes-sunset',   'shoes', 'Bottines Coucher de soleil',  'rare',      300, null, 6,  null),

  ('rib-ice',        'rib_protector', 'Protège-côtes Glace',      'common', 120, null, 5, null),
  ('rib-camo',       'rib_protector', 'Protège-côtes Camouflage', 'rare',   350, null, 6, null)
on conflict (id) do nothing;

-- Achat : les objets de récompense ne s'achètent pas, même gratuits (code REWARD_ONLY).
create or replace function public.buy_gear_item(p_item_id text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_item gear_items;
  v_profile profiles;
begin
  select * into v_profile from profiles where id = auth.uid() for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  select * into v_item from gear_items where id = p_item_id;
  if not found then
    raise exception 'ITEM_NOT_FOUND';
  end if;
  if v_item.rarity = 'starter'
     or exists (select 1 from user_items where profile_id = v_profile.id and item_id = v_item.id) then
    raise exception 'ALREADY_OWNED';
  end if;
  if v_item.reward_text is not null then
    raise exception 'REWARD_ONLY';
  end if;
  if v_item.unlock_rank is not null and v_profile.rank < v_item.unlock_rank then
    raise exception 'RANK_REQUIRED';
  end if;
  if v_profile.points < v_item.price then
    raise exception 'NOT_ENOUGH_POINTS';
  end if;

  insert into user_items (profile_id, item_id) values (v_profile.id, v_item.id);
  if v_item.price > 0 then
    insert into point_transactions (profile_id, amount, reason, item_id)
    values (v_profile.id, -v_item.price, 'purchase', v_item.id);
  end if;
  insert into user_gear (profile_id, slot, item_id) values (v_profile.id, v_item.slot, v_item.id)
  on conflict (profile_id, slot) do update set item_id = excluded.item_id, updated_at = now();

  return v_profile.points - v_item.price;
end $$;

-- Récompenses de saison : attribuées dès l'archivage du classement (trigger sur season_results).
create or replace function public.award_season_gear()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.position <= 3 then
    insert into user_items (profile_id, item_id) values (new.profile_id, 'helmet-laurel') on conflict do nothing;
  end if;
  if new.position = 1 then
    insert into user_items (profile_id, item_id) values (new.profile_id, 'suit-laurel') on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.award_season_gear() from public, anon, authenticated;

drop trigger if exists season_results_gear on public.season_results;
create trigger season_results_gear after insert on public.season_results
  for each row execute function public.award_season_gear();

-- Attribution rétroactive : les saisons déjà archivées donnent aussi leurs récompenses.
insert into public.user_items (profile_id, item_id)
select profile_id, 'helmet-laurel' from public.season_results where position <= 3
on conflict do nothing;
insert into public.user_items (profile_id, item_id)
select profile_id, 'suit-laurel' from public.season_results where position = 1
on conflict do nothing;
