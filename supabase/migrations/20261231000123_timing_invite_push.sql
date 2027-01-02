-- Kart Rivals : invite les pilotes à synchroniser les chronos de leur circuit favori.
-- Une seule notification par pilote, pour toujours : seulement si son circuit favori est compatible, qu'il n'a relié
-- aucun circuit et qu'il reçoit les notifications. Elle suit le réglage « rappels ».

create table public.timing_invites (
  pilot_id uuid primary key references public.profiles (id) on delete cascade,
  sent_at  timestamptz not null default now()
);
alter table public.timing_invites enable row level security;
revoke all on public.timing_invites from anon, authenticated;

create or replace function public.send_timing_invites()
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  for r in
    with invited as (
      insert into timing_invites (pilot_id)
      select p.id
        from profiles p
        join tracks t on t.id = p.home_track_id
        join timing_providers tp on tp.provider = t.timing_provider and tp.enabled
       where t.timing_sync_enabled and t.hidden_at is null
         and not p.is_demo and p.banned_at is null and not public.is_restricted(p.id)
         and exists (select 1 from push_tokens k where k.profile_id = p.id)
         -- Rappels coupés : rien n'est noté, l'invitation pourra partir s'il les réactive.
         and not exists (select 1 from push_prefs pp where pp.profile_id = p.id and not pp.reminders)
         and not exists (select 1 from timing_connections c where c.pilot_id = p.id)
       limit 500
      on conflict do nothing
      returning pilot_id
    )
    select t.name, array_agg(i.pilot_id) as pilots
      from invited i
      join profiles p on p.id = i.pilot_id
      join tracks t on t.id = p.home_track_id
     group by t.id, t.name
  loop
    perform send_push(r.pilots, '⏱️ Tes chronos, sans les saisir',
      'Relie ton compte ' || r.name || ' : tes temps arrivent tout seuls dans Kart Rivals.', '/timing', 'reminders');
  end loop;
end $$;
revoke execute on function public.send_timing_invites() from public, anon, authenticated;

-- Une fois par jour, en fin d'après-midi.
select cron.schedule('timing-invites', '30 16 * * *', 'select public.send_timing_invites()');
