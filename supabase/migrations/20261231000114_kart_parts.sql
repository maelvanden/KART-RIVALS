-- Kart Rivals : pièces du kart 3D (jantes, pneus, échappement, châssis, aileron), à acheter avec les points.
--   - kart_parts : catalogue et prix (les formes sont embarquées dans l'app). Une pièce d'origine offerte par type.
--   - user_kart_parts : pièces achetées ; user_kart_setup : pièce montée par type (pas de ligne = origine).
--   - buy_kart_part / equip_kart_part : seules façons d'écrire (le client n'a qu'un accès en lecture).

create table public.kart_parts (
  id    text primary key check (id ~ '^[a-z0-9-]+$'),
  slot  text not null check (slot in ('rims', 'tires', 'exhaust', 'chassis', 'spoiler')),
  name  text not null,
  price int not null check (price >= 0),
  sort  smallint not null default 0,
  unique (id, slot)
);

insert into public.kart_parts (id, slot, name, price, sort) values
  ('rims-origin', 'rims', 'Origine', 0, 0),
  ('rims-star', 'rims', 'Étoile', 200, 1),
  ('rims-turbine', 'rims', 'Turbine', 400, 2),
  ('rims-neon', 'rims', 'Néon', 700, 3),
  ('tires-balloon', 'tires', 'Ballon', 0, 0),
  ('tires-slick', 'tires', 'Slick', 150, 1),
  ('tires-whitewall', 'tires', 'Flanc blanc', 300, 2),
  ('tires-glow', 'tires', 'Liseré néon', 600, 3),
  ('exhaust-origin', 'exhaust', 'Origine', 0, 0),
  ('exhaust-twin', 'exhaust', 'Double sortie', 250, 1),
  ('exhaust-stacks', 'exhaust', 'Cheminées', 400, 2),
  ('exhaust-flames', 'exhaust', 'Crache-feu', 800, 3),
  ('chassis-origin', 'chassis', 'Origine', 0, 0),
  ('chassis-black', 'chassis', 'Noir mat', 200, 1),
  ('chassis-chrome', 'chassis', 'Chromé', 500, 2),
  ('chassis-gold', 'chassis', 'Doré', 900, 3),
  ('spoiler-none', 'spoiler', 'Aucun', 0, 0),
  ('spoiler-sport', 'spoiler', 'Sport', 350, 1),
  ('spoiler-gt', 'spoiler', 'GT', 700, 2);

create table public.user_kart_parts (
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  part_id     text not null references public.kart_parts (id),
  acquired_at timestamptz not null default now(),
  primary key (profile_id, part_id)
);

create table public.user_kart_setup (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  slot       text not null,
  part_id    text not null,
  updated_at timestamptz not null default now(),
  primary key (profile_id, slot),
  foreign key (part_id, slot) references public.kart_parts (id, slot)
);

-- Achète une pièce et la monte aussitôt. Renvoie le nouveau solde.
create or replace function public.buy_kart_part(p_part_id text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_part kart_parts;
  v_profile profiles;
begin
  -- Verrou sur le profil : deux achats simultanés ne dépensent pas deux fois les mêmes points.
  select * into v_profile from profiles where id = auth.uid() for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  select * into v_part from kart_parts where id = p_part_id;
  if not found then
    raise exception 'ITEM_NOT_FOUND';
  end if;
  if v_part.price = 0
     or exists (select 1 from user_kart_parts where profile_id = v_profile.id and part_id = v_part.id) then
    raise exception 'ALREADY_OWNED';
  end if;
  if v_profile.points < v_part.price then
    raise exception 'NOT_ENOUGH_POINTS';
  end if;

  insert into user_kart_parts (profile_id, part_id) values (v_profile.id, v_part.id);
  insert into point_transactions (profile_id, amount, reason, item_id, note)
  values (v_profile.id, -v_part.price, 'purchase', 'kart-' || v_part.id, 'Pièce de kart : ' || v_part.name);
  insert into user_kart_setup (profile_id, slot, part_id) values (v_profile.id, v_part.slot, v_part.id)
  on conflict (profile_id, slot) do update set part_id = excluded.part_id, updated_at = now();

  return v_profile.points - v_part.price;
end $$;

-- Monte une pièce offerte ou déjà achetée.
create or replace function public.equip_kart_part(p_part_id text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_part kart_parts;
begin
  if not exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  select * into v_part from kart_parts where id = p_part_id;
  if not found then
    raise exception 'ITEM_NOT_FOUND';
  end if;
  if v_part.price > 0
     and not exists (select 1 from user_kart_parts where profile_id = auth.uid() and part_id = v_part.id) then
    raise exception 'NOT_OWNED';
  end if;
  insert into user_kart_setup (profile_id, slot, part_id) values (auth.uid(), v_part.slot, v_part.id)
  on conflict (profile_id, slot) do update set part_id = excluded.part_id, updated_at = now();
end $$;

alter table public.kart_parts enable row level security;
alter table public.user_kart_parts enable row level security;
alter table public.user_kart_setup enable row level security;

revoke all on public.kart_parts, public.user_kart_parts, public.user_kart_setup from anon, authenticated;
grant select on public.kart_parts, public.user_kart_parts, public.user_kart_setup to authenticated;

create policy "kart parts readable by signed-in users" on public.kart_parts
  for select to authenticated using (true);
create policy "kart part collections readable by signed-in users" on public.user_kart_parts
  for select to authenticated using (true);
create policy "kart setup readable by signed-in users" on public.user_kart_setup
  for select to authenticated using (true);

revoke execute on function public.buy_kart_part(text), public.equip_kart_part(text) from public, anon;
grant execute on function public.buy_kart_part(text), public.equip_kart_part(text) to authenticated;
