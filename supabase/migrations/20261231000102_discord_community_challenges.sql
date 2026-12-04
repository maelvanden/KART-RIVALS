-- Discord challenges: only public pilots and laps confirmed within the challenge window.
-- Service-only: no new client access to the private lap views.
create or replace function public.discord_challenge_laps(p_track_id uuid, p_start timestamptz, p_end timestamptz)
returns table ("position" bigint, username text, lap_ms int)
language sql stable security definer set search_path = public as $$
  with best as (
    select p.id, p.username, min(l.lap_ms)::int as lap_ms
    from public.lap_times_private l join public.profiles p on p.id = l.pilot_id
    where l.track_id = p_track_id and l.confirmed_at >= p_start and l.confirmed_at < p_end
      and p_end > p_start and p_end <= p_start + interval '31 days'
      and l.lap_ms > 0 and p.is_discoverable and not p.is_demo and p.banned_at is null
    group by p.id, p.username
  )
  select rank() over (order by best.lap_ms), best.username, best.lap_ms
  from best order by best.lap_ms, best.username, best.id limit 10;
$$;
revoke all on function public.discord_challenge_laps(uuid,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.discord_challenge_laps(uuid,timestamptz,timestamptz) to service_role;
