-- Kart Rivals : synchronisation des chronos du circuit (système modulaire de fournisseurs de chronométrage).
--
-- Le fournisseur (Apex Timing, plus tard SMS-Timing, RaceFacer, ClubSpeed…) n'est qu'une valeur de la colonne
-- `provider` : toutes les sessions sont normalisées dans la même table. Un connecteur ne fait que fournir des
-- sessions au format de `import_timing_sessions`.
--
-- Niveau de confiance (`verification`) :
--   - 'self_reported'     : la session a été lue par l'app sur le téléphone du pilote puis envoyée par lui. Le
--                           serveur ne peut pas la contrôler : elle reste dans son historique personnel, sans badge
--                           « Vérifié » et hors de tout classement ni de l'ELO.
--   - 'provider_verified' : réservé à un futur connecteur côté serveur (API du fournisseur, avec son accord). Aucune
--                           fonction appelable par l'app ne peut écrire cette valeur.
--
-- Aucun mot de passe du fournisseur n'est lu ni stocké : seuls l'identifiant du centre et le numéro de membre
-- (visibles dans l'adresse de la page de profil du pilote) servent à retrouver ses sessions.

-- Chaque circuit peut être associé à son fournisseur de chronométrage et à son identifiant chez lui. Sans cela, le
-- circuit est « incompatible » dans l'app. Réservé à l'équipe : l'app ne peut pas écrire ces colonnes (les droits
-- d'insertion sur `tracks` sont donnés colonne par colonne). Seul Inwall Kart (centre Apex 254) est renseigné : c'est
-- le seul circuit dont l'identifiant a été vérifié.
alter table public.tracks add column if not exists timing_provider text check (timing_provider ~ '^[a-z0-9_]{2,32}$');
alter table public.tracks add column if not exists timing_external_id text check (length(timing_external_id) between 1 and 64);
alter table public.tracks add constraint tracks_timing_both check ((timing_provider is null) = (timing_external_id is null));
create unique index tracks_timing_key on public.tracks (timing_provider, timing_external_id) where timing_provider is not null;
update public.tracks set timing_provider = 'apex', timing_external_id = '254'
 where lower(name) = 'inwall kart' and lower(city) = 'les ponts-de-cé';

create table public.timing_connections (
  id                 uuid primary key default gen_random_uuid(),
  pilot_id           uuid not null references public.profiles (id) on delete cascade,
  provider           text not null check (provider ~ '^[a-z0-9_]{2,32}$'),
  track_id           uuid not null references public.tracks (id),
  external_center_id text not null check (length(external_center_id) between 1 and 64),
  external_member_id text not null check (length(external_member_id) between 1 and 64),
  status             text not null default 'active' check (status in ('active', 'error', 'disconnected')),
  last_synced_at     timestamptz,
  last_error         text check (length(last_error) <= 300),
  created_at         timestamptz not null default now(),
  disconnected_at    timestamptz
);
-- Un pilote relie un centre d'un fournisseur une seule fois ; il peut relier plusieurs circuits.
create unique index timing_connections_pilot_center_key
  on public.timing_connections (pilot_id, provider, external_center_id);
create index timing_connections_track_idx on public.timing_connections (track_id);

create table public.timing_sessions (
  id                   uuid primary key default gen_random_uuid(),
  connection_id        uuid not null references public.timing_connections (id) on delete cascade,
  pilot_id             uuid not null references public.profiles (id) on delete cascade,
  track_id             uuid not null references public.tracks (id),
  provider             text not null,
  -- Clé stable de la session chez le fournisseur (ex. Apex : nom de la session + date), pour ne jamais importer deux fois.
  external_session_key text not null check (length(external_session_key) between 1 and 200),
  session_label        text check (length(session_label) <= 120),
  session_date         date not null,
  kart_category        text check (length(kart_category) <= 60),
  position             int check (position > 0),
  best_lap_ms          int not null check (best_lap_ms between 10000 and 600000),
  lap_count            int check (lap_count between 1 and 500),
  -- Temps de chaque tour, uniquement quand le fournisseur les donne (jamais inventés).
  laps_ms              int[],
  verification         text not null default 'self_reported' check (verification in ('self_reported', 'provider_verified')),
  -- Session déjà enregistrée par ticket (Time Attack) : même circuit, même jour, même meilleur tour.
  duplicate_of_time_attack_id uuid references public.time_attack_sessions (id) on delete set null,
  imported_at          timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (connection_id, external_session_key),
  check (laps_ms is null or (cardinality(laps_ms) between 1 and 500 and cardinality(laps_ms) = coalesce(lap_count, cardinality(laps_ms))))
);
create index timing_sessions_pilot_idx on public.timing_sessions (pilot_id, session_date desc);

-- ========== SÉCURITÉ : le pilote lit ses données ; toute écriture passe par les fonctions ==========
alter table public.timing_connections enable row level security;
alter table public.timing_sessions enable row level security;
revoke all on public.timing_connections, public.timing_sessions from anon, authenticated;
grant select on public.timing_connections, public.timing_sessions to authenticated;

create policy "pilots read their timing connections" on public.timing_connections
  for select to authenticated using (pilot_id = auth.uid());
create policy "pilots read their timing sessions" on public.timing_sessions
  for select to authenticated using (pilot_id = auth.uid());

-- ========== LIAISON ==========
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
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if not exists (select 1 from tracks where id = p_track_id) then
    raise exception 'Unknown track';
  end if;
  insert into timing_connections (pilot_id, provider, track_id, external_center_id, external_member_id)
  values (auth.uid(), p_provider, p_track_id, trim(p_center_id), trim(p_member_id))
  on conflict (pilot_id, provider, external_center_id) do update
    set external_member_id = excluded.external_member_id,
        track_id = excluded.track_id,
        status = 'active',
        last_error = null,
        disconnected_at = null
  returning * into c;
  return c;
end $$;

-- ========== IMPORT (idempotent : relancer ne crée jamais de doublon) ==========
-- p_sessions : tableau JSON de { key, label, date (AAAA-MM-JJ), kart, position, best_lap_ms, lap_count, laps_ms[] }.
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

      insert into timing_sessions (connection_id, pilot_id, track_id, provider, external_session_key, session_label,
                                   session_date, kart_category, position, best_lap_ms, lap_count, laps_ms,
                                   duplicate_of_time_attack_id)
      values (c.id, c.pilot_id, c.track_id, c.provider, s ->> 'key', left(s ->> 'label', 120), v_date,
              left(s ->> 'kart', 60), nullif(s ->> 'position', '')::int, v_best,
              coalesce(nullif(s ->> 'lap_count', '')::int, cardinality(v_laps)), v_laps, v_dup)
      on conflict (connection_id, external_session_key) do update
        set session_label = excluded.session_label, kart_category = excluded.kart_category,
            position = excluded.position, best_lap_ms = excluded.best_lap_ms,
            -- Un import sans le détail des tours (page suivante, session plus ancienne) n'efface jamais ceux déjà gardés.
            lap_count = coalesce(excluded.lap_count, timing_sessions.lap_count),
            laps_ms = coalesce(excluded.laps_ms, timing_sessions.laps_ms),
            duplicate_of_time_attack_id = excluded.duplicate_of_time_attack_id,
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

-- Échec d'une synchronisation (page changée, compte introuvable…) : le pilote voit le statut sur le circuit.
create or replace function public.report_timing_error(p_connection_id uuid, p_error text)
returns void
language sql security definer set search_path = public as $$
  update timing_connections set status = 'error', last_error = left(p_error, 300)
   where id = p_connection_id and pilot_id = auth.uid() and status <> 'disconnected';
$$;

-- ========== DÉCONNEXION (à tout moment) ==========
create or replace function public.disconnect_timing(p_connection_id uuid, p_delete_data boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update timing_connections
     set status = 'disconnected', disconnected_at = now(), last_error = null
   where id = p_connection_id and pilot_id = auth.uid();
  if not found then
    raise exception 'Unknown connection';
  end if;
  if p_delete_data then
    delete from timing_sessions where connection_id = p_connection_id;
  end if;
end $$;

revoke execute on function public.link_timing_provider(text, uuid, text, text),
                           public.import_timing_sessions(uuid, jsonb),
                           public.report_timing_error(uuid, text),
                           public.disconnect_timing(uuid, boolean) from public, anon;
grant execute on function public.link_timing_provider(text, uuid, text, text),
                          public.import_timing_sessions(uuid, jsonb),
                          public.report_timing_error(uuid, text),
                          public.disconnect_timing(uuid, boolean) to authenticated;
