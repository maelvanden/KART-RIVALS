-- Kart Rivals : saisons. Une saison = un trimestre civil (heure de Paris), code « 2026-Q4 ».
-- L'ELO n'est JAMAIS remis à zéro : le classement de saison compte l'ELO gagné pendant le trimestre (somme des
-- variations de elo_history), avec au moins 3 matchs. Tout le monde repart donc de 0 à chaque saison, sans toucher
-- au niveau des pilotes.
--   - season_bounds(code) / current_season() : dates et code de la saison.
--   - season_leaderboard(code) : top 100 de la saison (la saison en cours par défaut).
--   - close_season(code) : archive le top 10 dans season_results et prévient les pilotes concernés (une seule fois).
--   - cron : le 1er de chaque trimestre, ferme la saison qui vient de s'achever.
--   - pilot_trophy_stats : ajoute season_podiums (top 3) et season_titles (n°1).

create table if not exists public.season_results (
  season     text not null check (season ~ '^[0-9]{4}-Q[1-4]$'),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  position   int  not null check (position between 1 and 10),
  season_elo int  not null,
  matches    int  not null,
  closed_at  timestamptz not null default now(),
  primary key (season, profile_id)
);
alter table public.season_results enable row level security;
revoke all on public.season_results from anon, authenticated;

create or replace function public.season_bounds(p_code text)
returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql immutable as $$
declare
  v_year int;
  v_q int;
begin
  if p_code is null or p_code !~ '^[0-9]{4}-Q[1-4]$' then
    raise exception 'Invalid season';
  end if;
  v_year := substr(p_code, 1, 4)::int;
  v_q := substr(p_code, 7, 1)::int;
  starts_at := make_timestamptz(v_year, (v_q - 1) * 3 + 1, 1, 0, 0, 0, 'Europe/Paris');
  ends_at := case when v_q = 4 then make_timestamptz(v_year + 1, 1, 1, 0, 0, 0, 'Europe/Paris')
                  else make_timestamptz(v_year, v_q * 3 + 1, 1, 0, 0, 0, 'Europe/Paris') end;
  return next;
end $$;

create or replace function public.season_code(p_at timestamptz default now())
returns text language sql immutable as $$
  select to_char(p_at at time zone 'Europe/Paris', 'YYYY') || '-Q' || extract(quarter from p_at at time zone 'Europe/Paris')::int;
$$;

create or replace function public.current_season()
returns table (code text, starts_at timestamptz, ends_at timestamptz)
language sql stable as $$
  select c, b.starts_at, b.ends_at from (select public.season_code() as c) s, lateral public.season_bounds(s.c) b;
$$;
grant execute on function public.season_bounds(text), public.season_code(timestamptz), public.current_season() to authenticated;

-- Classement d'une saison : ELO gagné pendant le trimestre, 3 matchs minimum, pilotes bannis exclus.
create or replace function public.season_leaderboard(p_season text default null)
returns table (id uuid, username text, avatar_url text, elo int, rank public.rank_tier, wins int, losses int,
               "position" bigint, season_elo int, season_matches int)
language sql stable security definer set search_path = public as $$
  with b as (select * from public.season_bounds(coalesce(p_season, public.season_code()))),
  agg as (
    select h.profile_id, sum(h.delta)::int as net, count(*)::int as n
      from elo_history h, b
     where h.created_at >= b.starts_at and h.created_at < b.ends_at
     group by h.profile_id
    having count(*) >= 3
  )
  select p.id, p.username, p.avatar_url, p.elo, p.rank, p.wins, p.losses,
         rank() over (order by a.net desc), a.net, a.n
    from agg a
    join profiles p on p.id = a.profile_id
   where p.banned_at is null
   order by a.net desc, a.n desc, p.username
   limit 100;
$$;
revoke execute on function public.season_leaderboard(text) from public, anon;
grant execute on function public.season_leaderboard(text) to authenticated;

-- Archive le top 10 d'une saison terminée et prévient les pilotes. Idempotente : sans effet la deuxième fois.
create or replace function public.close_season(p_season text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_ends timestamptz;
  v_label text;
  r record;
  n int := 0;
begin
  select b.ends_at into v_ends from public.season_bounds(p_season) b;
  if v_ends > now() then
    raise exception 'Season not finished';
  end if;
  insert into team_alert_log (key) values ('season-close:' || p_season) on conflict do nothing;
  if not found then
    return 0;
  end if;
  v_label := 'T' || substr(p_season, 7, 1) || ' ' || substr(p_season, 1, 4);
  for r in select * from public.season_leaderboard(p_season) order by 8, 1 limit 10 loop
    insert into season_results (season, profile_id, position, season_elo, matches)
    values (p_season, r.id, r.position::int, r.season_elo, r.season_matches);
    n := n + 1;
    perform send_push(array[r.id],
      case r.position when 1 then '🥇 Champion de la saison ' || v_label
                      when 2 then '🥈 Podium de la saison ' || v_label
                      when 3 then '🥉 Podium de la saison ' || v_label
                      else '🏁 Saison ' || v_label || ' terminée' end,
      'Tu finis ' || r.position || case when r.position = 1 then 'er' else 'e' end || ' avec ' ||
        case when r.season_elo >= 0 then '+' else '' end || r.season_elo || ' ELO. Une nouvelle saison commence !',
      '/(tabs)/leaderboard', 'seasons');
  end loop;
  return n;
end $$;
revoke execute on function public.close_season(text) from public, anon, authenticated;

-- Le 1er de chaque trimestre : ferme la saison qui vient de se terminer.
create or replace function public.close_ended_season()
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.close_season(public.season_code(now() - interval '1 day'));
end $$;
revoke execute on function public.close_ended_season() from public, anon, authenticated;

select cron.schedule('close-ended-season', '0 3 1 1,4,7,10 *', 'select public.close_ended_season()');

-- Trophées : podiums et titres de saison.
drop function if exists public.pilot_trophy_stats(uuid);
create function public.pilot_trophy_stats(p_profile_id uuid)
returns table (
  race_wins int,
  race_podiums int,
  tracks_all int,
  time_attack_validated int,
  records_held int,
  tournaments_won int,
  season_podiums int,
  season_titles int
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
    (select count(*) from tournaments t where t.champion_id = p_profile_id)::int,
    (select count(*) from season_results s where s.profile_id = p_profile_id and s.position <= 3)::int,
    (select count(*) from season_results s where s.profile_id = p_profile_id and s.position = 1)::int;
$$;
revoke execute on function public.pilot_trophy_stats(uuid) from public, anon;
grant execute on function public.pilot_trophy_stats(uuid) to authenticated;
