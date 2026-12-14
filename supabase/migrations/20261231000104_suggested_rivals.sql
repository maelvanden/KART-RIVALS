-- Kart Rivals : suggestions de rivaux. suggested_rivals(p_limit) propose des pilotes à défier :
--   - de niveau proche (écart d'ELO d'au plus 200),
--   - découvrables, ni bloqués (dans un sens ou dans l'autre), ni suspendus ou bannis,
--   - actifs récemment (un match confirmé dans les 60 derniers jours, ou une position mise à jour dans les 30 derniers),
--   - sans défi en cours (en attente ou accepté) avec moi.
-- Classement : même circuit favori d'abord, puis pilotes à moins de 50 km, puis le reste ; à égalité, l'écart d'ELO le plus faible.
-- `reason` : 'same_track' | 'near' | 'same_level' (l'app en fait une phrase).

create or replace function public.suggested_rivals(p_limit int default 5)
returns table (
  id uuid, username text, avatar_url text, elo int, rank public.rank_tier,
  wins int, losses int, reason text, track_name text
)
language sql stable security definer set search_path = public, extensions as $$
  with me as (
    select pr.id, pr.elo, pr.home_track_id, pr.location from profiles pr where pr.id = auth.uid()
  ),
  cand as (
    select p.id, p.username, p.avatar_url, p.elo, p.rank, p.wins, p.losses,
           case
             when p.home_track_id is not null and p.home_track_id = me.home_track_id then 'same_track'
             when p.location is not null and me.location is not null
                  and st_dwithin(p.location, me.location, 50000) then 'near'
             else 'same_level'
           end as reason,
           p.home_track_id,
           abs(p.elo - me.elo) as gap
      from profiles p, me
     where p.id <> me.id
       and p.is_discoverable
       and abs(p.elo - me.elo) <= 200
       and not public.is_blocked_between(p.id, me.id)
       and not public.is_restricted(p.id)
       and (
         p.location_updated_at > now() - interval '30 days'
         or exists (
           select 1 from matches m join challenges c on c.id = m.challenge_id
            where m.status = 'confirmed' and m.confirmed_at > now() - interval '60 days'
              and p.id in (c.challenger_id, c.opponent_id))
       )
       and not exists (
         select 1 from challenges c
          where c.status in ('pending', 'accepted')
            and p.id in (c.challenger_id, c.opponent_id) and me.id in (c.challenger_id, c.opponent_id))
  )
  select c.id, c.username, c.avatar_url, c.elo, c.rank, c.wins, c.losses, c.reason,
         case when c.reason = 'same_track' then (select t.name from tracks t where t.id = c.home_track_id) end
    from cand c
   where auth.uid() is not null
   order by case c.reason when 'same_track' then 0 when 'near' then 1 else 2 end, c.gap, c.id
   limit least(greatest(coalesce(p_limit, 5), 1), 20);
$$;

revoke execute on function public.suggested_rivals(int) from public, anon;
grant execute on function public.suggested_rivals(int) to authenticated;
