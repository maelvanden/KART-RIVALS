-- Kart Rivals : un chrono importé du circuit compte tout de suite comme un chrono.
-- La validation manuelle des temps du top 5 est retirée (sur un circuit avec peu de pilotes, tout restait en attente).
-- Restent : le refus des temps plus de 10 % sous le record connu, le signalement (3 pilotes) et la suspension.

create or replace function public.timing_review_verdict(p_track uuid, p_pilot uuid, p_lap int)
returns table (status text, reason text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ref int;
begin
  select min(lap_ms) into v_ref from lap_times_private where track_id = p_track and pilot_id <> p_pilot;
  if v_ref is not null and p_lap < v_ref * 0.90 then
    return query select 'rejected'::text, 'implausible'::text;
  else
    return query select 'approved'::text, null::text;
  end if;
end $$;
revoke execute on function public.timing_review_verdict(uuid, uuid, int) from public, anon, authenticated;

-- Les temps qui attendaient à cause de cette règle comptent désormais. Signalés et refusés ne bougent pas.
update public.timing_sessions set review_status = 'approved', review_reason = null
 where review_status = 'pending' and review_reason = 'top_rank';

-- ========== CLASSEMENT TIME ATTACK : tickets et temps importés ==========
-- « imported » : le meilleur tour affiché vient du circuit (non certifié). À temps égal, le ticket prime.
drop function if exists public.time_attack_leaderboard(uuid, int);
create function public.time_attack_leaderboard(p_track_id uuid, p_limit int default 100)
returns table ("position" bigint, pilot_id uuid, username text, avatar_url text, rank public.rank_tier,
               lap_ms int, set_at timestamptz, sessions bigint, imported boolean)
language sql stable security definer set search_path = public as $$
  with best as (
    select distinct on (l.pilot_id) l.pilot_id, l.lap_ms, l.confirmed_at as set_at,
           l.source = 'timing_import' as imported, count(*) over (partition by l.pilot_id) as sessions
    from lap_times_private l
    where l.track_id = p_track_id and l.source in ('time_attack', 'timing_import')
    order by l.pilot_id, l.lap_ms, (l.source = 'timing_import'), l.confirmed_at
  )
  select rank() over (order by b.lap_ms), b.pilot_id, p.username, p.avatar_url, p.rank, b.lap_ms, b.set_at,
         b.sessions, b.imported
  from best b
  join profiles p on p.id = b.pilot_id and p.banned_at is null
  order by b.lap_ms, b.set_at
  limit least(greatest(p_limit, 1), 200);
$$;
revoke execute on function public.time_attack_leaderboard(uuid, int) from public, anon;
grant execute on function public.time_attack_leaderboard(uuid, int) to authenticated;

create or replace function public.time_attack_tracks()
returns table (track_id uuid, track_name text, city text, pilots bigint, best_lap_ms int)
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.city, count(distinct l.pilot_id), min(l.lap_ms)
  from lap_times_private l
  join tracks t on t.id = l.track_id
  join profiles p on p.id = l.pilot_id and p.banned_at is null
  where l.source in ('time_attack', 'timing_import')
  group by t.id, t.name, t.city
  order by count(distinct l.pilot_id) desc, t.name;
$$;

-- ========== PROGRESSION DU PILOTE ==========
create or replace function public.my_lap_progress()
returns table (track_id uuid, track_name text, lap_ms int, driven_at timestamptz, source text)
language sql stable security definer set search_path = public as $$
  with laps as (
    select c.track_id,
           case when c.challenger_id = auth.uid() then m.challenger_best_lap_ms else m.opponent_best_lap_ms end as lap_ms,
           coalesce(least(c.scheduled_at, m.confirmed_at), m.confirmed_at) as driven_at,
           'challenge'::text as source
    from matches m
    join challenges c on c.id = m.challenge_id
    where m.status = 'confirmed' and auth.uid() in (c.challenger_id, c.opponent_id)

    union all
    select r.track_id, e.best_lap_ms, coalesce(least(r.scheduled_at, r.confirmed_at), r.confirmed_at), 'race'
    from race_entries e
    join races r on r.id = e.race_id
    where r.status = 'confirmed' and e.pilot_id = auth.uid()

    union all
    select s.track_id, s.best_lap_ms, coalesce(s.ticket_at, s.validated_at, s.check_in_at), 'time_attack'
    from time_attack_sessions s
    where s.status = 'validated' and s.pilot_id = auth.uid()

    union all
    select t.track_id, t.best_lap_ms, (t.session_date + time '12:00') at time zone 'Europe/Paris', 'timing_import'
    from timing_sessions t
    join timing_connections tc on tc.id = t.connection_id and tc.status <> 'suspended'
    where t.review_status = 'approved' and t.duplicate_of_time_attack_id is null and t.pilot_id = auth.uid()
  )
  select l.track_id, t.name, l.lap_ms, l.driven_at, l.source
  from laps l
  join tracks t on t.id = l.track_id
  where l.lap_ms is not null and l.lap_ms > 0 and l.driven_at is not null
  order by l.driven_at
  limit 1000;
$$;
