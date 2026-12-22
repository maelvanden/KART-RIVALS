-- Kart Rivals : contrôles de la synchronisation des chronos (interrupteurs, un compte chronométrage = un compte pilote,
-- outils du staff).
--
--   - Interrupteur par fournisseur (`timing_providers.enabled`) et par circuit (`tracks.timing_sync_enabled`) : coupé,
--     plus personne ne peut relier ni importer, côté serveur. À utiliser tant qu'un accord du fournisseur manque, ou si
--     le portail change.
--   - Un numéro de membre d'un circuit ne se relie qu'à UN compte Kart Rivals (liaison non coupée) ; un pilote peut
--     relier plusieurs circuits. La liaison doit viser le circuit et l'identifiant de centre enregistrés par l'équipe.
--   - Le staff peut suspendre une liaison (ses temps sortent des records), la rétablir, ou la transférer à un autre
--     pilote (compte légitimement changé). Toute intervention est tracée dans le journal admin.

-- ========== INTERRUPTEURS ==========
create table public.timing_providers (
  provider   text primary key check (provider ~ '^[a-z0-9_]{2,32}$'),
  enabled    boolean not null default true,
  note       text check (char_length(note) <= 200),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
alter table public.timing_providers enable row level security;
revoke all on public.timing_providers from anon, authenticated;
grant select on public.timing_providers to authenticated;
create policy "everyone reads timing providers" on public.timing_providers for select to authenticated using (true);
-- Écriture réservée aux fonctions admin ci-dessous.
insert into public.timing_providers (provider) values ('apex');

alter table public.tracks add column if not exists timing_sync_enabled boolean not null default true;

-- ========== UN COMPTE CHRONOMÉTRAGE = UN COMPTE PILOTE ==========
alter table public.timing_connections drop constraint timing_connections_status_check;
alter table public.timing_connections add constraint timing_connections_status_check
  check (status in ('active', 'error', 'disconnected', 'suspended'));
create unique index timing_connections_member_key
  on public.timing_connections (provider, external_center_id, external_member_id) where status <> 'disconnected';

-- ========== LIAISON ET IMPORT : contrôles côté serveur ==========
create or replace function public.timing_assert_open(p_provider text, p_track_id uuid)
returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from timing_providers where provider = p_provider and enabled) then
    raise exception 'Provider disabled';
  end if;
  if exists (select 1 from tracks where id = p_track_id and not timing_sync_enabled) then
    raise exception 'Track sync disabled';
  end if;
end $$;
revoke execute on function public.timing_assert_open(text, uuid) from public, anon, authenticated;

create or replace function public.link_timing_provider(
  p_provider text,
  p_track_id uuid,
  p_center_id text,
  p_member_id text
)
returns public.timing_connections
language plpgsql security definer set search_path = public as $$
declare
  c timing_connections;
  t tracks;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  select * into t from tracks where id = p_track_id;
  if t.id is null then
    raise exception 'Unknown track';
  end if;
  -- Le circuit et l'identifiant de centre sont ceux enregistrés par l'équipe : le client ne peut pas en inventer.
  if t.timing_provider is distinct from p_provider or t.timing_external_id is distinct from trim(p_center_id) then
    raise exception 'Track not compatible';
  end if;
  perform timing_assert_open(p_provider, p_track_id);
  if exists (select 1 from timing_connections
              where pilot_id = auth.uid() and provider = p_provider and external_center_id = trim(p_center_id)
                and status = 'suspended') then
    raise exception 'Connection suspended';
  end if;
  begin
    insert into timing_connections (pilot_id, provider, track_id, external_center_id, external_member_id)
    values (auth.uid(), p_provider, p_track_id, trim(p_center_id), trim(p_member_id))
    on conflict (pilot_id, provider, external_center_id) do update
      set external_member_id = excluded.external_member_id,
          track_id = excluded.track_id,
          status = 'active',
          last_error = null,
          disconnected_at = null
    returning * into c;
  exception when unique_violation then
    raise exception 'Member already linked';
  end;
  return c;
end $$;

-- Import : même fonction que la migration 111, plus l'arrêt si la liaison est suspendue ou le fournisseur/circuit coupé.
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
  if c.status = 'suspended' then
    raise exception 'Connection suspended';
  end if;
  -- Fournisseur ou circuit coupé par l'équipe : plus aucun import.
  perform timing_assert_open(c.provider, c.track_id);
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

-- Une liaison suspendue ne peut être ni mise à jour ni signalée en erreur par le pilote.
create or replace function public.report_timing_error(p_connection_id uuid, p_error text)
returns void
language sql security definer set search_path = public as $$
  update timing_connections set status = 'error', last_error = left(p_error, 300)
   where id = p_connection_id and pilot_id = auth.uid() and status in ('active', 'error');
$$;

-- ========== RECORDS : les temps d'une liaison suspendue n'y figurent plus ==========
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
  join public.timing_connections tc on tc.id = t.connection_id and tc.status <> 'suspended'
  where t.review_status = 'approved' and t.duplicate_of_time_attack_id is null
    and not exists (select 1 from public.profiles d where d.id = t.pilot_id and d.is_demo);

revoke all on public.lap_times_private from anon, authenticated;

-- ========== ADMIN ==========
create or replace function public.admin_set_timing_provider(p_provider text, p_enabled boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_app_admin();
  update timing_providers
     set enabled = p_enabled, note = nullif(left(btrim(coalesce(p_note, '')), 200), ''), updated_at = now(), updated_by = auth.uid()
   where provider = p_provider;
  if not found then
    raise exception 'Unknown provider';
  end if;
  insert into admin_actions (action, details)
  values ('timing_provider', jsonb_build_object('provider', p_provider, 'enabled', p_enabled));
end $$;

-- Circuits reliés à un fournisseur, ou trouvés par leur nom pour en relier un.
create or replace function public.admin_timing_tracks(p_query text default null)
returns table (id uuid, name text, city text, timing_provider text, timing_external_id text, timing_sync_enabled boolean,
               connections bigint, sessions bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_app_admin();
  return query
  select t.id, t.name, t.city, t.timing_provider, t.timing_external_id, t.timing_sync_enabled,
         (select count(*) from timing_connections c where c.track_id = t.id and c.status <> 'disconnected'),
         (select count(*) from timing_sessions s where s.track_id = t.id)
  from tracks t
  where t.timing_provider is not null
     or (nullif(btrim(p_query), '') is not null and t.name ilike '%' || btrim(p_query) || '%')
  order by (t.timing_provider is null), t.name
  limit 40;
end $$;

-- Associe (ou dissocie, avec un fournisseur nul) un circuit à son identifiant chez le fournisseur.
create or replace function public.admin_set_track_timing(p_track_id uuid, p_provider text, p_external_id text, p_sync_enabled boolean default true)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_app_admin();
  if p_provider is null then
    if exists (select 1 from timing_connections where track_id = p_track_id and status <> 'disconnected') then
      raise exception 'Track has connections';
    end if;
    update tracks set timing_provider = null, timing_external_id = null where id = p_track_id;
  else
    if not exists (select 1 from timing_providers where provider = p_provider) then
      raise exception 'Unknown provider';
    end if;
    if nullif(btrim(p_external_id), '') is null then
      raise exception 'External id required';
    end if;
    begin
      update tracks set timing_provider = p_provider, timing_external_id = btrim(p_external_id),
                        timing_sync_enabled = coalesce(p_sync_enabled, true)
       where id = p_track_id;
    exception when unique_violation then
      raise exception 'External id already used';
    end;
  end if;
  if not found then
    raise exception 'Unknown track';
  end if;
  insert into admin_actions (action, track_id, details)
  values ('set_track_timing', p_track_id,
          jsonb_strip_nulls(jsonb_build_object('provider', p_provider, 'external_id', nullif(btrim(p_external_id), ''), 'enabled', p_sync_enabled)));
end $$;

-- Comptes reliés : état, dernière erreur technique (jamais de secret : le serveur n'en détient aucun), sessions.
create or replace function public.admin_timing_connections()
returns table (id uuid, pilot_id uuid, username text, track_id uuid, track_name text, provider text,
               external_member_id text, status text, last_synced_at timestamptz, last_error text,
               sessions bigint, pending bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_app_admin();
  return query
  select c.id, c.pilot_id, p.username, c.track_id, t.name, c.provider, c.external_member_id, c.status, c.last_synced_at,
         c.last_error,
         (select count(*) from timing_sessions s where s.connection_id = c.id),
         (select count(*) from timing_sessions s where s.connection_id = c.id and s.review_status = 'pending'),
         c.created_at
  from timing_connections c
  join profiles p on p.id = c.pilot_id
  join tracks t on t.id = c.track_id
  where c.status <> 'disconnected'
  order by (c.status in ('error', 'suspended')) desc, c.created_at desc
  limit 200;
end $$;

create or replace function public.admin_set_timing_connection_suspended(p_id uuid, p_suspend boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  c timing_connections;
begin
  perform public.require_app_admin();
  select * into c from timing_connections where id = p_id for update;
  if c.id is null or c.status = 'disconnected' then
    raise exception 'Unknown connection';
  end if;
  if p_suspend then
    update timing_connections set status = 'suspended' where id = c.id;
  else
    if c.status <> 'suspended' then
      raise exception 'Connection is not suspended';
    end if;
    update timing_connections set status = 'active', last_error = null where id = c.id;
  end if;
  insert into admin_actions (action, profile_id, track_id, details)
  values (case when p_suspend then 'suspend_timing_connection' else 'restore_timing_connection' end, c.pilot_id, c.track_id,
          jsonb_strip_nulls(jsonb_build_object('provider', c.provider, 'note', nullif(btrim(p_note), ''))));
end $$;

-- Transfert légitime : le compte chronométrage passe à un autre compte Kart Rivals, avec ses sessions.
create or replace function public.admin_transfer_timing_connection(p_id uuid, p_to_pilot uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  c timing_connections;
begin
  perform public.require_app_admin();
  select * into c from timing_connections where id = p_id for update;
  if c.id is null or c.status = 'disconnected' then
    raise exception 'Unknown connection';
  end if;
  if p_to_pilot = c.pilot_id or not exists (select 1 from profiles where id = p_to_pilot) then
    raise exception 'Invalid target pilot';
  end if;
  if exists (select 1 from timing_connections
              where pilot_id = p_to_pilot and provider = c.provider and external_center_id = c.external_center_id) then
    raise exception 'Target pilot already linked to this circuit';
  end if;
  update timing_connections set pilot_id = p_to_pilot where id = c.id;
  update timing_sessions set pilot_id = p_to_pilot where connection_id = c.id;
  insert into admin_actions (action, profile_id, track_id, details)
  values ('transfer_timing_connection', p_to_pilot, c.track_id,
          jsonb_strip_nulls(jsonb_build_object('from', c.pilot_id, 'to', p_to_pilot, 'provider', c.provider,
                                               'note', nullif(btrim(p_note), ''))));
end $$;

revoke execute on function public.admin_set_timing_provider(text, boolean, text), public.admin_timing_tracks(text),
  public.admin_set_track_timing(uuid, text, text, boolean), public.admin_timing_connections(),
  public.admin_set_timing_connection_suspended(uuid, boolean, text), public.admin_transfer_timing_connection(uuid, uuid, text)
  from public, anon;
grant execute on function public.admin_set_timing_provider(text, boolean, text), public.admin_timing_tracks(text),
  public.admin_set_track_timing(uuid, text, text, boolean), public.admin_timing_connections(),
  public.admin_set_timing_connection_suspended(uuid, boolean, text), public.admin_transfer_timing_connection(uuid, uuid, text)
  to authenticated;
