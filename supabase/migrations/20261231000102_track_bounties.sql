-- Kart Rivals : défis sponsorisés des kartings (« Bats 42.500 s ce mois-ci » avec un lot à la clé).
--   - Les admins d'un karting publient un défi : temps cible, période, lot, nombre de gagnants (ou illimité) et un code
--     de retrait facultatif, jamais lisible directement (livré par claim_bounty_prize aux seuls gagnants).
--   - Seuls les chronos certifiés comptent : session Time Attack validée sur le circuit, check-in après le début du défi,
--     ticket avant sa fin, meilleur tour inférieur ou égal au temps cible. Rien n'est stocké : la liste des pilotes
--     qualifiés est recalculée à chaque lecture, donc un chrono annulé après vérification sort du défi tout seul.
--   - Classement par heure du ticket (le premier à rouler sous le temps gagne), un pilote compte une fois. Les comptes de
--     démo, les pilotes bannis et les admins du karting ne peuvent pas gagner.
--   - Notifications : nouveau défi aux pilotes du circuit qui ont accepté les promos ; défi réussi au pilote ; lot gagné
--     aux admins du karting.

create table public.track_bounties (
  id          uuid primary key default gen_random_uuid(),
  track_id    uuid not null references public.tracks (id) on delete cascade,
  title       text not null check (char_length(title) between 3 and 80),
  description text check (char_length(description) <= 1000),
  target_ms   int not null check (target_ms between 10000 and 600000),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  prize       text not null check (char_length(prize) between 3 and 120),
  prize_code  text check (char_length(prize_code) <= 40),
  -- null : tous les pilotes qui battent le temps gagnent.
  max_winners int check (max_winners between 1 and 100),
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at),
  check (ends_at <= starts_at + interval '92 days')
);
create index track_bounties_track_idx on public.track_bounties (track_id, ends_at);
create index track_bounties_ends_idx on public.track_bounties (ends_at);

alter table public.track_bounties enable row level security;
revoke all on public.track_bounties from anon, authenticated;
-- Tout sauf le code de retrait du lot.
grant select (id, track_id, title, description, target_ms, starts_at, ends_at, prize, max_winners, created_by, created_at)
  on public.track_bounties to authenticated;
create policy "bounties readable by pilots" on public.track_bounties for select to authenticated using (true);

-- Lot réclamé par un gagnant (code affiché), puis remis par le karting.
create table public.bounty_claims (
  bounty_id  uuid not null references public.track_bounties (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  claimed_at timestamptz not null default now(),
  handed_at  timestamptz,
  primary key (bounty_id, profile_id)
);
alter table public.bounty_claims enable row level security;
revoke all on public.bounty_claims from anon, authenticated;

-- ========== PILOTES QUALIFIÉS (interne) ==========
create or replace function public.bounty_qualifiers_raw(p_bounty uuid)
returns table ("position" int, pilot_id uuid, lap_ms int, qualified_at timestamptz, is_winner boolean)
language sql stable security definer set search_path = public as $$
  with b as (select * from track_bounties where id = p_bounty),
  firsts as (
    select distinct on (s.pilot_id) s.pilot_id, s.best_lap_ms, s.ticket_at
      from b
      join time_attack_sessions s
        on s.track_id = b.track_id and s.status = 'validated' and s.best_lap_ms is not null
       and s.best_lap_ms <= b.target_ms and s.check_in_at >= b.starts_at and s.ticket_at <= b.ends_at
      join profiles p on p.id = s.pilot_id
     where not p.is_demo and p.banned_at is null
       and not exists (select 1 from track_admins a where a.track_id = b.track_id and a.profile_id = s.pilot_id)
     order by s.pilot_id, s.ticket_at, s.best_lap_ms
  ),
  ranked as (
    select (row_number() over (order by f.ticket_at, f.best_lap_ms, f.pilot_id))::int as pos, f.*
      from firsts f
  )
  select r.pos, r.pilot_id, r.best_lap_ms, r.ticket_at, (select b.max_winners is null or r.pos <= b.max_winners from b)
    from ranked r
   order by r.pos;
$$;
revoke execute on function public.bounty_qualifiers_raw(uuid) from public, anon, authenticated;

-- ========== LECTURE ==========
-- Défis en cours, à venir et terminés depuis moins de 30 jours (tous circuits ou un seul), avec la situation du pilote.
create or replace function public.track_bounties_list(p_track_id uuid default null)
returns table (
  id uuid, track_id uuid, track_name text, track_city text, track_postal_code text,
  title text, description text, target_ms int, starts_at timestamptz, ends_at timestamptz,
  prize text, max_winners int, has_code boolean, created_at timestamptz,
  qualifiers int, winners int, my_best_ms int, my_position int, i_won boolean, i_claimed boolean
)
language sql stable security definer set search_path = public as $$
  select b.id, b.track_id, t.name, t.city, t.postal_code,
         b.title, b.description, b.target_ms, b.starts_at, b.ends_at,
         b.prize, b.max_winners, b.prize_code is not null, b.created_at,
         (select count(*)::int from bounty_qualifiers_raw(b.id)),
         (select count(*)::int from bounty_qualifiers_raw(b.id) q where q.is_winner),
         (select min(s.best_lap_ms) from time_attack_sessions s
           where s.pilot_id = auth.uid() and s.track_id = b.track_id and s.status = 'validated'
             and s.check_in_at >= b.starts_at and s.ticket_at <= b.ends_at),
         me.position, coalesce(me.is_winner, false),
         exists (select 1 from bounty_claims c where c.bounty_id = b.id and c.profile_id = auth.uid())
    from track_bounties b
    join tracks t on t.id = b.track_id
    left join lateral (select q.position, q.is_winner from bounty_qualifiers_raw(b.id) q
                        where q.pilot_id = auth.uid()) me on true
   where (p_track_id is null or b.track_id = p_track_id)
     and b.ends_at > now() - interval '30 days'
   order by (b.ends_at < now()), (b.starts_at > now()), b.ends_at
   limit 100;
$$;

-- Pilotes qualifiés d'un défi. Les dates de retrait et de remise ne sont visibles que des admins du karting.
create or replace function public.bounty_qualifiers(p_id uuid)
returns table ("position" int, pilot_id uuid, username text, avatar_url text, rank public.rank_tier,
               lap_ms int, qualified_at timestamptz, is_winner boolean, claimed_at timestamptz, handed_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  v_manager boolean := public.is_track_manager((select track_id from track_bounties where id = p_id));
begin
  return query
    select q.position, q.pilot_id, p.username, p.avatar_url, p.rank, q.lap_ms, q.qualified_at, q.is_winner,
           case when v_manager then c.claimed_at end, case when v_manager then c.handed_at end
      from bounty_qualifiers_raw(p_id) q
      join profiles p on p.id = q.pilot_id
      left join bounty_claims c on c.bounty_id = p_id and c.profile_id = q.pilot_id
     order by q.position
     limit 200;
end $$;

-- Code de retrait, pour le formulaire de modification (admins du karting).
create or replace function public.manage_track_bounty(p_id uuid)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_track_manager((select track_id from track_bounties where id = p_id)) then
    raise exception 'Only the track admins can publish challenges';
  end if;
  return (select prize_code from track_bounties where id = p_id);
end $$;

-- ========== PUBLICATION (admins du karting) ==========
-- p_id null = création. Champs : title, description, target_ms, starts_at, ends_at, prize, prize_code, max_winners.
-- Une fois le défi commencé, le temps cible, le début et le nombre de gagnants sont figés et la fin ne peut que reculer.
create or replace function public.save_track_bounty(p_track_id uuid, p_data jsonb, p_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  old track_bounties;
  v_id uuid;
  v_track uuid;
  v_target int := (p_data->>'target_ms')::int;
  v_start timestamptz := coalesce(nullif(p_data->>'starts_at', '')::timestamptz, now());
  v_end timestamptz := nullif(p_data->>'ends_at', '')::timestamptz;
  v_max int := nullif(p_data->>'max_winners', '')::int;
begin
  if p_id is not null then
    select * into old from track_bounties where id = p_id;
    if old.id is null then
      raise exception 'Challenge not found';
    end if;
    v_track := old.track_id;
  else
    v_track := p_track_id;
  end if;
  if not public.is_track_manager(v_track) then
    raise exception 'Only the track admins can publish challenges';
  end if;
  if v_end is null or v_end <= now() then
    raise exception 'The challenge must end in the future';
  end if;

  if p_id is null then
    if (select count(*) from track_bounties where track_id = v_track and ends_at > now()) >= 5 then
      raise exception 'Too many running challenges';
    end if;
    -- Pas de défi rétroactif : les chronos d'avant la publication ne comptent pas.
    v_start := greatest(v_start, now());
    insert into track_bounties (track_id, title, description, target_ms, starts_at, ends_at, prize, prize_code, max_winners)
    values (v_track, btrim(p_data->>'title'), nullif(btrim(p_data->>'description'), ''), v_target, v_start, v_end,
            btrim(p_data->>'prize'), nullif(upper(btrim(p_data->>'prize_code')), ''), v_max)
    returning id into v_id;
  else
    if old.starts_at <= now() then
      if v_target is distinct from old.target_ms or v_max is distinct from old.max_winners
         or v_start is distinct from old.starts_at then
        raise exception 'Challenge already started';
      end if;
      if v_end < old.ends_at then
        raise exception 'The end of a running challenge can only be pushed back';
      end if;
    else
      v_start := greatest(v_start, now());
    end if;
    update track_bounties set
      title = btrim(p_data->>'title'),
      description = nullif(btrim(p_data->>'description'), ''),
      target_ms = v_target,
      starts_at = v_start,
      ends_at = v_end,
      prize = btrim(p_data->>'prize'),
      prize_code = nullif(upper(btrim(p_data->>'prize_code')), ''),
      max_winners = v_max
    where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- Un défi qui a déjà des gagnants ne disparaît pas (sauf par un admin appli, pour la modération).
create or replace function public.delete_track_bounty(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_track_manager((select track_id from track_bounties where id = p_id)) then
    raise exception 'Only the track admins can publish challenges';
  end if;
  if not public.is_app_admin() and exists (select 1 from bounty_qualifiers_raw(p_id)) then
    raise exception 'Challenge already has winners';
  end if;
  delete from track_bounties where id = p_id;
end $$;

-- Le karting note qu'il a remis le lot à un gagnant (ou annule cette remise).
create or replace function public.set_bounty_prize_handed(p_id uuid, p_pilot uuid, p_handed boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_track_manager((select track_id from track_bounties where id = p_id)) then
    raise exception 'Only the track admins can publish challenges';
  end if;
  if not exists (select 1 from bounty_qualifiers_raw(p_id) q where q.pilot_id = p_pilot and q.is_winner) then
    raise exception 'This pilot did not win this challenge';
  end if;
  insert into bounty_claims (bounty_id, profile_id, claimed_at, handed_at)
  values (p_id, p_pilot, now(), case when p_handed then now() end)
  on conflict (bounty_id, profile_id) do update set handed_at = case when p_handed then now() end;
end $$;

-- ========== GAGNANTS ==========
-- Livre le code de retrait (null : le pilote montre l'écran à l'accueil) ; jusqu'à 30 jours après la fin du défi.
create or replace function public.claim_bounty_prize(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  b track_bounties;
begin
  select * into b from track_bounties where id = p_id;
  if b.id is null then
    raise exception 'Challenge not found';
  end if;
  if not exists (select 1 from bounty_qualifiers_raw(p_id) q where q.pilot_id = auth.uid() and q.is_winner) then
    raise exception 'This pilot did not win this challenge';
  end if;
  if b.ends_at < now() - interval '30 days' then
    raise exception 'Prize claim period is over';
  end if;
  insert into bounty_claims (bounty_id, profile_id) values (p_id, auth.uid()) on conflict do nothing;
  return b.prize_code;
end $$;

revoke execute on function
  public.track_bounties_list(uuid), public.bounty_qualifiers(uuid), public.manage_track_bounty(uuid),
  public.save_track_bounty(uuid, jsonb, uuid), public.delete_track_bounty(uuid),
  public.set_bounty_prize_handed(uuid, uuid, boolean), public.claim_bounty_prize(uuid)
from public, anon;
grant execute on function
  public.track_bounties_list(uuid), public.bounty_qualifiers(uuid), public.manage_track_bounty(uuid),
  public.save_track_bounty(uuid, jsonb, uuid), public.delete_track_bounty(uuid),
  public.set_bounty_prize_handed(uuid, uuid, boolean), public.claim_bounty_prize(uuid)
to authenticated;

-- ========== NOTIFICATIONS ==========
-- Nouveau défi : pilotes du circuit qui ont accepté les promos.
create or replace function public.push_on_track_bounty()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform send_push(
    array(select p.id from profiles p
           where p.promo_push is true and p.banned_at is null and not p.is_demo
             and public.is_track_pilot(new.track_id, p.id)),
    '🏆 Défi · ' || track_name(new.track_id),
    'Bats ' || format_lap_ms(new.target_ms) || ' s : ' || new.prize,
    '/bounty/' || new.id);
  return new;
end $$;
revoke execute on function public.push_on_track_bounty() from public, anon, authenticated;
create trigger track_bounties_push after insert on public.track_bounties
  for each row execute function public.push_on_track_bounty();

-- Chrono validé (ticket lu ou vérification manuelle) : le pilote apprend qu'il a réussi un défi, le karting qu'un lot
-- est gagné. Seulement au premier chrono qualifiant du pilote pour ce défi.
create or replace function public.push_on_bounty_qualified()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  b track_bounties;
  q record;
begin
  for b in
    select * from track_bounties
     where track_id = new.track_id and new.best_lap_ms <= target_ms
       and new.check_in_at >= starts_at and new.ticket_at <= ends_at
  loop
    if exists (select 1 from time_attack_sessions s
                where s.pilot_id = new.pilot_id and s.track_id = new.track_id and s.id <> new.id
                  and s.status = 'validated' and s.best_lap_ms <= b.target_ms
                  and s.check_in_at >= b.starts_at and s.ticket_at <= b.ends_at) then
      continue;
    end if;
    select * into q from bounty_qualifiers_raw(b.id) x where x.pilot_id = new.pilot_id;
    if q.pilot_id is null then
      continue;
    end if;
    perform send_push(
      array[new.pilot_id],
      '🏆 Défi réussi · ' || track_name(b.track_id),
      case when q.is_winner then 'Tu as battu ' || format_lap_ms(b.target_ms) || ' s : récupère ton lot (' || b.prize || ').'
           else 'Tu as battu ' || format_lap_ms(b.target_ms) || ' s, mais tous les lots sont déjà partis. Bravo quand même !'
      end,
      '/bounty/' || b.id);
    if q.is_winner then
      perform send_push(
        array(select profile_id from track_admins where track_id = b.track_id),
        '🏆 Lot gagné · ' || b.title,
        pilot_name(new.pilot_id) || ' a bouclé un tour en ' || format_lap_ms(new.best_lap_ms) || ' s.',
        '/bounty/' || b.id);
    end if;
  end loop;
  return new;
exception when others then
  raise warning 'push_on_bounty_qualified: %', sqlerrm;
  return new;
end $$;
revoke execute on function public.push_on_bounty_qualified() from public, anon, authenticated;
create trigger time_attack_bounty_push after update of status on public.time_attack_sessions
  for each row when (new.status = 'validated' and old.status is distinct from new.status)
  execute function public.push_on_bounty_qualified();
