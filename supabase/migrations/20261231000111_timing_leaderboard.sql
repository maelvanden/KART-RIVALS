-- Kart Rivals : les chronos importés du circuit entrent dans les records du tour, avec des garde-fous.
--
-- Un chrono importé est lu par l'app sur le téléphone du pilote : le serveur ne peut pas le vérifier lui-même (le
-- chronométrage du circuit n'autorise pas la lecture côté serveur). Il n'entre donc au classement qu'après contrôle :
--   1. Plausibilité (automatique) : un temps plus de 10 % plus rapide que le meilleur temps connu des autres pilotes
--      sur ce circuit est refusé ('rejected', 'implausible'). Un admin peut le rétablir à la main.
--   2. Validation manuelle des places du haut : un temps qui placerait le pilote dans les 5 premiers du circuit attend
--      l'accord d'un admin ('pending', 'top_rank'). Les autres temps passent directement ('approved').
--   3. Signalement : 3 pilotes différents qui signalent un temps le remettent en attente ('pending', 'reported').
-- Seuls les temps 'approved' alimentent les records (vue lap_times_private). L'ELO n'en dépend pas : il ne vient que
-- des matchs entre pilotes. Un temps déjà saisi par ticket (Time Attack) n'est jamais compté deux fois.

alter table public.timing_sessions
  add column review_status text not null default 'pending' check (review_status in ('approved', 'pending', 'rejected')),
  add column review_reason text check (review_reason in ('top_rank', 'implausible', 'reported', 'admin')),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references public.profiles (id) on delete set null;
create index timing_sessions_review_idx on public.timing_sessions (track_id, review_status);

-- ========== VERDICT AUTOMATIQUE ==========
-- Interne : appelée par l'import et par la reprise des données existantes.
create or replace function public.timing_review_verdict(p_track uuid, p_pilot uuid, p_lap int)
returns table (status text, reason text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ref int;
  v_better int;
begin
  -- Meilleur temps connu des autres pilotes (chronos certifiés et temps importés déjà acceptés).
  select min(lap_ms) into v_ref from lap_times_private where track_id = p_track and pilot_id <> p_pilot;
  if v_ref is not null and p_lap < v_ref * 0.90 then
    return query select 'rejected'::text, 'implausible'::text;
    return;
  end if;
  -- Combien d'autres pilotes ont un meilleur temps ? Moins de 5 : ce temps entrerait dans le top 5.
  select count(*) into v_better from (
    select pilot_id from lap_times_private
     where track_id = p_track and pilot_id <> p_pilot
     group by pilot_id having min(lap_ms) < p_lap) b;
  if v_better < 5 then
    return query select 'pending'::text, 'top_rank'::text;
  else
    return query select 'approved'::text, null::text;
  end if;
end $$;
revoke execute on function public.timing_review_verdict(uuid, uuid, int) from public, anon, authenticated;

-- ========== IMPORT : même fonction qu'avant, plus le verdict ==========
create or replace function public.import_timing_sessions(p_connection_id uuid, p_sessions jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c timing_connections;
  s jsonb;
  v_laps int[];
  v_existing uuid;
  v_dup uuid;
  v_date date;
  v_best int;
  v_status text;
  v_reason text;
  v_inserted int := 0;
  v_updated int := 0;
  v_skipped int := 0;
begin
  select * into c from timing_connections where id = p_connection_id and pilot_id = auth.uid() for update;
  if c.id is null then
    raise exception 'Unknown connection';
  end if;
  if c.status = 'disconnected' then
    raise exception 'Connection is disconnected';
  end if;
  if jsonb_typeof(p_sessions) <> 'array' or jsonb_array_length(p_sessions) > 500 then
    raise exception 'Invalid sessions';
  end if;

  for s in select * from jsonb_array_elements(p_sessions) loop
    begin
      v_date := (s ->> 'date')::date;
      v_best := (s ->> 'best_lap_ms')::int;
      v_laps := case when jsonb_typeof(s -> 'laps_ms') = 'array'
                     then array(select jsonb_array_elements_text(s -> 'laps_ms')::int) end;
      if coalesce(s ->> 'key', '') = '' or v_date is null or v_best is null
         or v_best not between 10000 and 600000 or v_date > current_date + 1 then
        v_skipped := v_skipped + 1;
        continue;
      end if;

      -- Déjà enregistrée par ticket ? Même circuit, même jour (heure de Paris), même meilleur tour.
      select id into v_dup from time_attack_sessions
       where pilot_id = c.pilot_id and track_id = c.track_id and status = 'validated'
         and best_lap_ms = v_best and (ticket_at at time zone 'Europe/Paris')::date = v_date
       limit 1;

      select id into v_existing from timing_sessions
       where connection_id = c.id and external_session_key = s ->> 'key';

      -- Une session déjà comptée par ticket ne pèse pas deux fois : rien à contrôler.
      if v_dup is not null then
        v_status := 'approved';
        v_reason := null;
      else
        select v.status, v.reason into v_status, v_reason from timing_review_verdict(c.track_id, c.pilot_id, v_best) v;
      end if;

      insert into timing_sessions (connection_id, pilot_id, track_id, provider, external_session_key, session_label,
                                   session_date, kart_category, position, best_lap_ms, lap_count, laps_ms,
                                   duplicate_of_time_attack_id, review_status, review_reason)
      values (c.id, c.pilot_id, c.track_id, c.provider, s ->> 'key', left(s ->> 'label', 120), v_date,
              left(s ->> 'kart', 60), nullif(s ->> 'position', '')::int, v_best,
              coalesce(nullif(s ->> 'lap_count', '')::int, cardinality(v_laps)), v_laps, v_dup, v_status, v_reason)
      on conflict (connection_id, external_session_key) do update
        set session_label = excluded.session_label, kart_category = excluded.kart_category,
            position = excluded.position, best_lap_ms = excluded.best_lap_ms,
            -- Un import sans le détail des tours (page suivante, session plus ancienne) n'efface jamais ceux déjà gardés.
            lap_count = coalesce(excluded.lap_count, timing_sessions.lap_count),
            laps_ms = coalesce(excluded.laps_ms, timing_sessions.laps_ms),
            duplicate_of_time_attack_id = excluded.duplicate_of_time_attack_id,
            -- La décision (admin comprise) tient tant que le temps ne change pas ; s'il change, il est recontrôlé.
            review_status = case when timing_sessions.best_lap_ms = excluded.best_lap_ms
                                 then timing_sessions.review_status else excluded.review_status end,
            review_reason = case when timing_sessions.best_lap_ms = excluded.best_lap_ms
                                 then timing_sessions.review_reason else excluded.review_reason end,
            updated_at = now();

      if v_existing is null then v_inserted := v_inserted + 1; else v_updated := v_updated + 1; end if;
    exception when others then
      -- Une ligne illisible est ignorée, jamais devinée : le reste de l'import continue.
      v_skipped := v_skipped + 1;
    end;
  end loop;

  update timing_connections set last_synced_at = now(), status = 'active', last_error = null where id = c.id;
  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated, 'skipped', v_skipped);
end $$;

-- ========== REPRISE DES SESSIONS DÉJÀ IMPORTÉES ==========
-- Elles ont reçu 'pending' par défaut : on leur applique le même contrôle que pour un nouvel import.
update public.timing_sessions s
   set (review_status, review_reason) = (select v.status, v.reason from public.timing_review_verdict(s.track_id, s.pilot_id, s.best_lap_ms) v)
 where s.duplicate_of_time_attack_id is null;
update public.timing_sessions set review_status = 'approved', review_reason = null
 where duplicate_of_time_attack_id is not null;

-- ========== RECORDS DU TOUR ==========
-- Même vue qu'avant (défis, courses, Time Attack) plus les temps importés acceptés. Un temps importé qui double un
-- ticket Time Attack est exclu : le ticket compte déjà.
create or replace view public.lap_times_private as
  select c.track_id, c.challenger_id as pilot_id, m.challenger_best_lap_ms as lap_ms, m.confirmed_at,
         'challenge'::text as source, m.id as source_id
  from public.matches m join public.challenges c on c.id = m.challenge_id
  where m.status = 'confirmed' and m.challenger_best_lap_ms is not null
    and not exists (select 1 from public.profiles d where d.id = c.challenger_id and d.is_demo)
  union all
  select c.track_id, c.opponent_id, m.opponent_best_lap_ms, m.confirmed_at, 'challenge', m.id
  from public.matches m join public.challenges c on c.id = m.challenge_id
  where m.status = 'confirmed' and m.opponent_best_lap_ms is not null
    and not exists (select 1 from public.profiles d where d.id = c.opponent_id and d.is_demo)
  union all
  select r.track_id, e.pilot_id, e.best_lap_ms, r.confirmed_at, 'race', r.id
  from public.race_entries e join public.races r on r.id = e.race_id
  where r.status = 'confirmed' and e.status = 'accepted' and e.best_lap_ms is not null and r.confirmed_at is not null
    and not exists (select 1 from public.profiles d where d.id = e.pilot_id and d.is_demo)
  union all
  select s.track_id, s.pilot_id, s.best_lap_ms, coalesce(s.validated_at, s.ticket_at), 'time_attack', s.id
  from public.time_attack_sessions s
  where s.status = 'validated' and s.best_lap_ms is not null
    and not exists (select 1 from public.profiles d where d.id = s.pilot_id and d.is_demo)
  union all
  select t.track_id, t.pilot_id, t.best_lap_ms, (t.session_date + time '12:00') at time zone 'Europe/Paris',
         'timing_import', t.id
  from public.timing_sessions t
  where t.review_status = 'approved' and t.duplicate_of_time_attack_id is null
    and not exists (select 1 from public.profiles d where d.id = t.pilot_id and d.is_demo);

revoke all on public.lap_times_private from anon, authenticated;

-- Classement d'un circuit : on y ajoute la source du chrono, pour que l'app puisse l'étiqueter et le signaler.
drop function if exists public.track_lap_records(uuid, int);
create function public.track_lap_records(p_track_id uuid, p_limit int default 10)
returns table ("position" bigint, pilot_id uuid, username text, avatar_url text, rank public.rank_tier, lap_ms int,
               set_at timestamptz, source text, source_id uuid)
language sql stable security definer set search_path = public as $$
  select r.position, p.id, p.username, p.avatar_url, p.rank, r.lap_ms, r.set_at, src.source, src.source_id
  from lap_records_private r
  join profiles p on p.id = r.pilot_id
  -- À temps égal, une source certifiée prime sur un temps importé.
  left join lateral (
    select l.source, l.source_id from lap_times_private l
     where l.track_id = r.track_id and l.pilot_id = r.pilot_id and l.lap_ms = r.lap_ms
     order by (l.source = 'timing_import'), l.confirmed_at
     limit 1) src on true
  where r.track_id = p_track_id
  order by r.lap_ms, r.set_at
  limit least(greatest(p_limit, 1), 50);
$$;
revoke execute on function public.track_lap_records(uuid, int) from public, anon;
grant execute on function public.track_lap_records(uuid, int) to authenticated;

-- ========== SIGNALEMENTS ==========
create table public.timing_session_reports (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.timing_sessions (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  details     text check (char_length(details) <= 500),
  status      text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at  timestamptz not null default now(),
  unique (session_id, reporter_id)
);
create index timing_session_reports_open_idx on public.timing_session_reports (session_id) where status = 'open';
-- Lecture réservée au tableau de bord : ni le pilote signalé ni les autres ne voient qui a signalé.
alter table public.timing_session_reports enable row level security;
revoke all on public.timing_session_reports from anon, authenticated;

-- Signale un temps importé qui compte au classement. À 3 signalements de pilotes différents, il repasse en attente.
create or replace function public.report_timing_session(p_session_id uuid, p_details text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  s timing_sessions;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  select * into s from timing_sessions where id = p_session_id for update;
  if s.id is null or s.review_status <> 'approved' or s.duplicate_of_time_attack_id is not null then
    raise exception 'Unknown lap time';
  end if;
  if s.pilot_id = auth.uid() then
    raise exception 'Cannot report your own lap time';
  end if;
  if (select count(*) from timing_session_reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Too many reports today';
  end if;
  insert into timing_session_reports (session_id, reporter_id, details)
  values (s.id, auth.uid(), nullif(left(btrim(coalesce(p_details, '')), 500), ''))
  on conflict (session_id, reporter_id) do nothing;
  if (select count(*) from timing_session_reports where session_id = s.id and status = 'open') >= 3 then
    update timing_sessions set review_status = 'pending', review_reason = 'reported', reviewed_at = null, reviewed_by = null
     where id = s.id;
  end if;
end $$;

-- ========== ADMIN ==========
-- File d'attente : par pilote et circuit, le temps le plus rapide qui attend une décision (ou refusé d'office), avec
-- le record des autres pilotes pour juger. Les temps plus lents qu'un temps déjà accepté ne comptent pas : ils n'y sont pas.
create or replace function public.admin_timing_review_queue()
returns table (session_id uuid, pilot_id uuid, username text, track_id uuid, track_name text, session_label text,
               session_date date, best_lap_ms int, "position" int, lap_count int, kart_category text,
               review_status text, review_reason text, report_count bigint, track_record_ms int, pilot_sessions bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_app_admin();
  return query
  select q.id, q.pilot_id, p.username, q.track_id, t.name, q.session_label, q.session_date, q.best_lap_ms, q.position,
         q.lap_count, q.kart_category, q.review_status, q.review_reason,
         (select count(*) from timing_session_reports r where r.session_id = q.id and r.status = 'open'),
         (select min(l.lap_ms) from lap_times_private l where l.track_id = q.track_id and l.pilot_id <> q.pilot_id),
         (select count(*) from timing_sessions x where x.pilot_id = q.pilot_id and x.track_id = q.track_id)
  from (
    select distinct on (s.pilot_id, s.track_id, s.review_status) s.*
      from timing_sessions s
     where s.duplicate_of_time_attack_id is null
       and ((s.review_status = 'pending')
            or (s.review_status = 'rejected' and s.review_reason = 'implausible'))
       and not exists (select 1 from timing_sessions a
                        where a.pilot_id = s.pilot_id and a.track_id = s.track_id
                          and a.review_status = 'approved' and a.best_lap_ms <= s.best_lap_ms)
     order by s.pilot_id, s.track_id, s.review_status, s.best_lap_ms
  ) q
  join profiles p on p.id = q.pilot_id
  join tracks t on t.id = q.track_id
  order by (q.review_status = 'pending') desc, q.imported_at;
end $$;

-- Décision. « Accepter » accepte aussi les temps plus lents du même pilote sur ce circuit encore en attente (le plus
-- rapide, déjà accepté, les couvre). « Refuser » ne touche que ce temps : le suivant se présente alors à son tour.
create or replace function public.admin_review_timing_session(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  s timing_sessions;
begin
  perform public.require_app_admin();
  select * into s from timing_sessions where id = p_id for update;
  if s.id is null then
    raise exception 'Unknown lap time';
  end if;
  if p_approve then
    update timing_sessions set review_status = 'approved', review_reason = null, reviewed_at = now(), reviewed_by = auth.uid()
     where id = s.id;
    update timing_sessions set review_status = 'approved', review_reason = null, reviewed_at = now(), reviewed_by = auth.uid()
     where pilot_id = s.pilot_id and track_id = s.track_id and review_status = 'pending' and best_lap_ms >= s.best_lap_ms;
    update timing_session_reports set status = 'dismissed' where session_id = s.id and status = 'open';
  else
    update timing_sessions set review_status = 'rejected', review_reason = 'admin', reviewed_at = now(), reviewed_by = auth.uid()
     where id = s.id;
    update timing_session_reports set status = 'reviewed' where session_id = s.id and status = 'open';
  end if;
  insert into admin_actions (action, profile_id, track_id, details)
  values (case when p_approve then 'approve_timing_session' else 'reject_timing_session' end, s.pilot_id, s.track_id,
          jsonb_strip_nulls(jsonb_build_object('lap_ms', s.best_lap_ms, 'note', nullif(btrim(p_note), ''))));
end $$;

revoke execute on function public.report_timing_session(uuid, text), public.admin_timing_review_queue(),
  public.admin_review_timing_session(uuid, boolean, text) from public, anon;
grant execute on function public.report_timing_session(uuid, text), public.admin_timing_review_queue(),
  public.admin_review_timing_session(uuid, boolean, text) to authenticated;
