-- Kart Rivals : couleurs du kart 3D, à acheter avec les points.
--   - kart_colors : catalogue et prix (les teintes sont embarquées dans l'app, src/features/avatar/config.ts).
--     Les 6 livrées d'origine restent offertes à tous.
--   - user_kart_colors : couleurs achetées ; user_kart : couleur portée (pas de ligne = Rosso).
--   - buy_kart_color / equip_kart_color : seules façons d'écrire (le client n'a qu'un accès en lecture).
-- Table à part de gear_items : les versions de l'app déjà installées ne voient pas un emplacement inconnu.

create table public.kart_colors (
  id    text primary key check (id ~ '^[a-z0-9-]+$'),
  name  text not null,
  price int not null check (price >= 0),
  sort  smallint not null default 0
);

insert into public.kart_colors (id, name, price, sort) values
  ('rosso', 'Rosso', 0, 0),
  ('azur', 'Azur', 0, 1),
  ('argent', 'Argent', 0, 2),
  ('volt', 'Volt', 0, 3),
  ('inferno', 'Inferno', 0, 4),
  ('glacier', 'Glacier', 0, 5),
  ('emeraude', 'Émeraude', 150, 6),
  ('soleil', 'Soleil', 150, 7),
  ('nuit', 'Nuit', 150, 8),
  ('bubblegum', 'Bubblegum', 250, 9),
  ('lagon', 'Lagon', 250, 10),
  ('amethyste', 'Améthyste', 250, 11),
  ('crepuscule', 'Crépuscule', 400, 12),
  ('toxique', 'Toxique', 400, 13),
  ('carbone', 'Carbone', 600, 14),
  ('or', 'Or massif', 900, 15);

create table public.user_kart_colors (
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  color_id    text not null references public.kart_colors (id),
  acquired_at timestamptz not null default now(),
  primary key (profile_id, color_id)
);

create table public.user_kart (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  color_id   text not null references public.kart_colors (id),
  updated_at timestamptz not null default now()
);

-- Achète une couleur et la met aussitôt sur le kart. Renvoie le nouveau solde.
create or replace function public.buy_kart_color(p_color_id text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_color kart_colors;
  v_profile profiles;
begin
  -- Verrou sur le profil : deux achats simultanés ne dépensent pas deux fois les mêmes points.
  select * into v_profile from profiles where id = auth.uid() for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  select * into v_color from kart_colors where id = p_color_id;
  if not found then
    raise exception 'ITEM_NOT_FOUND';
  end if;
  if v_color.price = 0
     or exists (select 1 from user_kart_colors where profile_id = v_profile.id and color_id = v_color.id) then
    raise exception 'ALREADY_OWNED';
  end if;
  if v_profile.points < v_color.price then
    raise exception 'NOT_ENOUGH_POINTS';
  end if;

  insert into user_kart_colors (profile_id, color_id) values (v_profile.id, v_color.id);
  insert into point_transactions (profile_id, amount, reason, item_id, note)
  values (v_profile.id, -v_color.price, 'purchase', 'kart-' || v_color.id, 'Couleur de kart ' || v_color.name);
  insert into user_kart (profile_id, color_id) values (v_profile.id, v_color.id)
  on conflict (profile_id) do update set color_id = excluded.color_id, updated_at = now();

  return v_profile.points - v_color.price;
end $$;

-- Porte une couleur offerte ou déjà achetée.
create or replace function public.equip_kart_color(p_color_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_color kart_colors;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  select * into v_color from kart_colors where id = p_color_id;
  if not found then
    raise exception 'ITEM_NOT_FOUND';
  end if;
  if v_color.price > 0
     and not exists (select 1 from user_kart_colors where profile_id = auth.uid() and color_id = v_color.id) then
    raise exception 'NOT_OWNED';
  end if;
  insert into user_kart (profile_id, color_id) values (auth.uid(), v_color.id)
  on conflict (profile_id) do update set color_id = excluded.color_id, updated_at = now();
end $$;

alter table public.kart_colors enable row level security;
alter table public.user_kart_colors enable row level security;
alter table public.user_kart enable row level security;

revoke all on public.kart_colors, public.user_kart_colors, public.user_kart from anon, authenticated;
grant select on public.kart_colors, public.user_kart_colors, public.user_kart to authenticated;

create policy "kart colors readable by signed-in users" on public.kart_colors
  for select to authenticated using (true);
create policy "kart collections readable by signed-in users" on public.user_kart_colors
  for select to authenticated using (true);
create policy "kart color readable by signed-in users" on public.user_kart
  for select to authenticated using (true);

revoke execute on function public.buy_kart_color(text), public.equip_kart_color(text) from public, anon;
grant execute on function public.buy_kart_color(text), public.equip_kart_color(text) to authenticated;
