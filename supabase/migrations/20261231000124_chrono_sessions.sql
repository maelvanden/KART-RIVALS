-- Kart Rivals : carnet de chronos importés depuis le mail de résultats d'un circuit (capture d'écran ou texte collé).
--
-- C'est un carnet PERSONNEL pour l'analyse par secteur : les valeurs viennent du téléphone du pilote et sont
-- modifiables avant enregistrement. Elles n'entrent dans aucun classement, record ou ELO. Des autres pilotes, seuls les
-- meilleurs secteurs de la séance sont gardés, sans nom. La capture n'est jamais stockée.

create table public.chrono_sessions (
  id              uuid primary key default gen_random_uuid(),
  pilot_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  track_id        uuid not null references public.tracks (id),
  session_date    date not null,
  session_label   text not null default '' check (char_length(session_label) <= 60),
  position        int check (position between 1 and 999),
  -- [{ "n": 6, "s": [23890, 25973, 20262], "ms": 70125 }] (millisecondes, null si la valeur manque)
  laps            jsonb not null check (
                    case when jsonb_typeof(laps) = 'array'
                         then jsonb_array_length(laps) between 1 and 200 and pg_column_size(laps) <= 20000
                         else false end),
  best_lap_ms     int not null check (best_lap_ms between 10000 and 600000),
  -- Meilleurs secteurs et meilleur tour du classement de la séance : { "s": [..], "ms": .. }.
  reference       jsonb check (reference is null or (jsonb_typeof(reference) = 'object' and pg_column_size(reference) <= 500)),
  created_at      timestamptz not null default now()
);
-- La même séance ne s'enregistre pas deux fois.
create unique index chrono_sessions_once on public.chrono_sessions (pilot_id, track_id, session_date, session_label, best_lap_ms);
create index chrono_sessions_pilot_idx on public.chrono_sessions (pilot_id, session_date desc);

alter table public.chrono_sessions enable row level security;
revoke all on public.chrono_sessions from anon, authenticated;
grant select, delete on public.chrono_sessions to authenticated;
grant insert (track_id, session_date, session_label, position, laps, best_lap_ms, reference) on public.chrono_sessions to authenticated;

create policy "pilots read their chrono sessions" on public.chrono_sessions
  for select to authenticated using (pilot_id = auth.uid());
create policy "pilots add their chrono sessions" on public.chrono_sessions
  for insert to authenticated with check (pilot_id = auth.uid());
create policy "pilots delete their chrono sessions" on public.chrono_sessions
  for delete to authenticated using (pilot_id = auth.uid());

-- ========== QUOTA DE LECTURE (l'OCR gratuit est partagé entre tous les pilotes) ==========
create table public.chrono_scans (
  pilot_id uuid not null references public.profiles (id) on delete cascade,
  day      date not null,
  scans    int not null default 0,
  primary key (pilot_id, day)
);
alter table public.chrono_scans enable row level security;
revoke all on public.chrono_scans from anon, authenticated;

-- Compte une lecture et renvoie le total du jour. Réservée à l'Edge Function timing-email-ocr.
create or replace function public.register_chrono_scan(p_pilot_id uuid)
returns int
language sql security definer set search_path = public as $$
  insert into chrono_scans (pilot_id, day, scans) values (p_pilot_id, current_date, 1)
  on conflict (pilot_id, day) do update set scans = chrono_scans.scans + 1
  returning scans;
$$;
revoke execute on function public.register_chrono_scan(uuid) from public, anon, authenticated;
grant execute on function public.register_chrono_scan(uuid) to service_role;
