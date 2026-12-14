-- Kart Rivals : rappels de défi (notifications push), pour que les défis aboutissent.
--   1. « Ça roule bientôt » : un défi accepté dont l'heure approche (moins d'une heure), aux deux pilotes.
--   2. « Résultat à confirmer » : un résultat saisi il y a plus de 24 h et jamais confirmé, au pilote qui doit confirmer.
--   3. « Défi sans réponse » : un défi reçu qui expire dans moins de 24 h, au pilote défié.
-- Chaque rappel n'est envoyé qu'une fois (journal team_alert_log). Pas de rappel aux pilotes suspendus ou bannis.
-- Les rappels 2 et 3 ne partent qu'entre 9 h et 21 h (Paris) ; le rappel 1 part à toute heure, il est lié à l'horaire du défi.

create or replace function public.challenge_reminders(p_force boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_hour int := extract(hour from now() at time zone 'Europe/Paris');
  v_day boolean := p_force or v_hour between 9 and 20;
  v_minutes int;
begin
  -- 1. Le défi commence bientôt.
  for r in
    select c.id, c.challenger_id, c.opponent_id, c.track_id, c.scheduled_at
      from challenges c
     where c.status = 'accepted'
       and c.scheduled_at > now() and c.scheduled_at <= now() + interval '1 hour'
       and not exists (select 1 from matches m where m.challenge_id = c.id)
  loop
    begin
      insert into team_alert_log (key) values ('remind-soon:' || r.id) on conflict do nothing;
      continue when not found;
      v_minutes := greatest(1, ceil(extract(epoch from (r.scheduled_at - now())) / 60)::int);
      perform send_push(
        array(select p from unnest(array[r.challenger_id, r.opponent_id]) p where not public.is_restricted(p)),
        '🏁 Ça roule bientôt',
        'Ton défi à ' || public.track_name(r.track_id) || ' commence dans ' ||
          case when v_minutes >= 60 then '1 h' else v_minutes || ' min' end || '.',
        '/challenge/' || r.id, 'reminders');
    exception when others then
      raise warning 'challenge_reminders (soon) %: %', r.id, sqlerrm;
    end;
  end loop;

  if not v_day then
    return;
  end if;

  -- 2. Résultat saisi, pas encore confirmé par l'adversaire.
  for r in
    select m.id as match_id, c.id as challenge_id, c.track_id,
           case when m.submitted_by = c.challenger_id then c.opponent_id else c.challenger_id end as confirmer,
           m.submitted_by
      from matches m
      join challenges c on c.id = m.challenge_id
     where m.status = 'awaiting_confirmation' and m.created_at < now() - interval '24 hours'
  loop
    begin
      continue when public.is_restricted(r.confirmer);
      insert into team_alert_log (key) values ('remind-confirm:' || r.match_id) on conflict do nothing;
      continue when not found;
      perform send_push(array[r.confirmer], '⏳ Résultat à confirmer',
        public.pilot_name(r.submitted_by) || ' attend ta confirmation pour ' || public.track_name(r.track_id) || '.',
        '/challenge/' || r.challenge_id, 'reminders');
    exception when others then
      raise warning 'challenge_reminders (confirm) %: %', r.match_id, sqlerrm;
    end;
  end loop;

  -- 3. Défi reçu qui va expirer.
  for r in
    select c.id, c.challenger_id, c.opponent_id, c.track_id
      from challenges c
     where c.status = 'pending' and c.expires_at > now() and c.expires_at <= now() + interval '24 hours'
  loop
    begin
      continue when public.is_restricted(r.opponent_id);
      insert into team_alert_log (key) values ('remind-expire:' || r.id) on conflict do nothing;
      continue when not found;
      perform send_push(array[r.opponent_id], '⚔️ Défi sans réponse',
        public.pilot_name(r.challenger_id) || ' attend ta réponse pour ' || public.track_name(r.track_id) || ' (expire bientôt).',
        '/challenge/' || r.id, 'reminders');
    exception when others then
      raise warning 'challenge_reminders (expire) %: %', r.id, sqlerrm;
    end;
  end loop;
end $$;
revoke execute on function public.challenge_reminders(boolean) from public, anon, authenticated;

select cron.schedule('challenge-reminders', '*/10 * * * *', 'select public.challenge_reminders()');
