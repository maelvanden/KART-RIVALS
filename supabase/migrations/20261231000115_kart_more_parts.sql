-- Kart Rivals : nez et capot, décorations, siège, phares et néons du kart (achat en points), et numéro au choix.
--   - kart_parts : cinq types de pièces de plus, avec les mêmes fonctions d'achat et de montage.
--   - user_kart_number + set_kart_number : numéro de course (0 à 99), gratuit.

alter table public.kart_parts drop constraint if exists kart_parts_slot_check;
alter table public.kart_parts add constraint kart_parts_slot_check
  check (slot in ('rims', 'tires', 'exhaust', 'chassis', 'spoiler', 'nose', 'decal', 'seat', 'lights', 'neon'));

insert into public.kart_parts (id, slot, name, price, sort) values
  ('nose-origin', 'nose', 'Origine', 0, 0),
  ('nose-sprint', 'nose', 'Sprint', 300, 1),
  ('nose-kz', 'nose', 'Compétition KZ', 500, 2),
  ('nose-endurance', 'nose', 'Endurance', 350, 3),
  ('nose-aero', 'nose', 'Aéro', 600, 4),
  ('nose-mini', 'nose', 'Cadet', 250, 5),
  ('nose-vintage', 'nose', 'Rétro', 450, 6),
  ('nose-scoop', 'nose', 'Prise d’air', 400, 7),
  ('decal-none', 'decal', 'Aucune', 0, 0),
  ('decal-checker', 'decal', 'Damier', 250, 1),
  ('decal-bolts', 'decal', 'Éclairs', 350, 2),
  ('decal-flames', 'decal', 'Flammes', 400, 3),
  ('seat-origin', 'seat', 'Cuir noir', 0, 0),
  ('seat-red', 'seat', 'Cuir rouge', 150, 1),
  ('seat-white', 'seat', 'Cuir blanc', 150, 2),
  ('seat-carbon', 'seat', 'Carbone', 400, 3),
  ('lights-origin', 'lights', 'Ambre', 0, 0),
  ('lights-white', 'lights', 'Blancs', 150, 1),
  ('lights-blue', 'lights', 'Bleus', 250, 2),
  ('lights-rally', 'lights', 'Rampe rallye', 500, 3),
  ('neon-none', 'neon', 'Aucun', 0, 0),
  ('neon-cyan', 'neon', 'Cyan', 200, 1),
  ('neon-pink', 'neon', 'Rose', 200, 2),
  ('neon-volt', 'neon', 'Volt', 200, 3),
  ('neon-violet', 'neon', 'Violet', 200, 4);

create table public.user_kart_number (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  number     smallint not null check (number between 0 and 99),
  updated_at timestamptz not null default now()
);

create or replace function public.set_kart_number(p_number int)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  if p_number is null or p_number < 0 or p_number > 99 then
    raise exception 'INVALID_NUMBER';
  end if;
  insert into user_kart_number (profile_id, number) values (auth.uid(), p_number)
  on conflict (profile_id) do update set number = excluded.number, updated_at = now();
end $$;

alter table public.user_kart_number enable row level security;
revoke all on public.user_kart_number from anon, authenticated;
grant select on public.user_kart_number to authenticated;
create policy "kart numbers readable by signed-in users" on public.user_kart_number
  for select to authenticated using (true);
revoke execute on function public.set_kart_number(int) from public, anon;
grant execute on function public.set_kart_number(int) to authenticated;
