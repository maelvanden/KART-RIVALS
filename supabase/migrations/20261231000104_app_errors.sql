-- Kart Rivals : suivi des plantages, sans outil tiers (les données restent dans la base).
--   - L'appli envoie ses erreurs JavaScript (écran qui plante, erreur non gérée, plantage fatal relu au lancement
--     suivant) avec la version, la mise à jour OTA, le système, l'écran ouvert et la pile d'appels.
--   - Les erreurs identiques sont regroupées par empreinte (message sans les nombres ni identifiants + type).
--   - Écran « Plantages » du panel (admins appli) : groupes par nombre d'occurrences, pilotes touchés, versions,
--     détail des dernières occurrences ; un groupe se marque corrigé et revient s'il se reproduit ensuite.
--   - Alerte aux admins appli à la première apparition d'un plantage (ou à son retour après correction).
--   - Garde-fous : 20 erreurs par envoi, 60 par heure et par pilote, 600 par heure hors connexion ; textes tronqués ;
--     conservation 90 jours.

create table public.app_errors (
  id              bigint generated always as identity primary key,
  profile_id      uuid references public.profiles (id) on delete set null,
  fingerprint     text not null,
  kind            text not null check (kind in ('fatal', 'render', 'error')),
  message         text not null,
  stack           text,
  component_stack text,
  route           text,
  app_version     text,
  update_id       text,
  platform        text,
  os_version      text,
  device          text,
  occurred_at     timestamptz not null,
  received_at     timestamptz not null default now()
);
create index app_errors_fingerprint_idx on public.app_errors (fingerprint, occurred_at desc);
create index app_errors_received_idx on public.app_errors (received_at);
create index app_errors_profile_idx on public.app_errors (profile_id, received_at) where profile_id is not null;

alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, authenticated;

create table public.app_error_resolutions (
  fingerprint text primary key,
  resolved_at timestamptz not null default now(),
  resolved_by uuid references public.profiles (id) on delete set null
);
alter table public.app_error_resolutions enable row level security;
revoke all on public.app_error_resolutions from anon, authenticated;

-- « Cannot read property 'elo' of undefined (id 3f2…, 42 ms) » et la même erreur avec d'autres nombres → même groupe.
create or replace function public.app_error_fingerprint(p_kind text, p_message text)
returns text language sql immutable as $$
  select md5(p_kind || ':' || regexp_replace(
    regexp_replace(lower(left(p_message, 300)), '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '<id>', 'g'),
    '[0-9]+', '#', 'g'));
$$;

-- ========== ENVOI (appli, connecté ou non) ==========
-- p_errors : tableau de { kind, message, stack, component_stack, route, app_version, update_id, platform, os_version,
-- device, occurred_at }. Renvoie le nombre d'erreurs gardées.
create or replace function public.report_app_errors(p_errors jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare
  e jsonb;
  v_kept int := 0;
  v_recent int;
  v_kind text;
  v_message text;
  v_fp text;
  v_at timestamptz;
  v_new boolean;
  v_key text;
begin
  if jsonb_typeof(p_errors) <> 'array' then
    raise exception 'Invalid error report';
  end if;
  -- Garde-fou contre une boucle d'erreurs (ou un envoi malveillant).
  select count(*) into v_recent from app_errors
   where received_at > now() - interval '1 hour'
     and (case when auth.uid() is null then profile_id is null else profile_id = auth.uid() end);
  for e in select value from jsonb_array_elements(p_errors) limit 20 loop
    exit when v_recent + v_kept >= case when auth.uid() is null then 600 else 60 end;
    v_kind := coalesce(nullif(e->>'kind', ''), 'error');
    v_message := left(btrim(coalesce(e->>'message', '')), 500);
    continue when v_kind not in ('fatal', 'render', 'error') or v_message = '';
    v_fp := public.app_error_fingerprint(v_kind, v_message);
    -- Heure de l'appareil bornée : un plantage relu au lancement suivant date au plus d'une semaine.
    v_at := least(greatest(coalesce((e->>'occurred_at')::timestamptz, now()), now() - interval '7 days'), now());
    v_new := not exists (select 1 from app_errors where fingerprint = v_fp
                          and occurred_at > coalesce((select resolved_at from app_error_resolutions r where r.fingerprint = v_fp),
                                                     '-infinity'));
    insert into app_errors (profile_id, fingerprint, kind, message, stack, component_stack, route, app_version, update_id,
                            platform, os_version, device, occurred_at)
    values (auth.uid(), v_fp, v_kind, v_message, left(e->>'stack', 8000), left(e->>'component_stack', 4000),
            left(e->>'route', 200), left(e->>'app_version', 40), left(e->>'update_id', 80), left(e->>'platform', 20),
            left(e->>'os_version', 40), left(e->>'device', 80), v_at);
    v_kept := v_kept + 1;

    -- Nouveau plantage (ou retour après correction) : une alerte aux admins appli, une seule fois.
    if v_new then
      v_key := 'crash:' || v_fp || ':' || coalesce(extract(epoch from (select resolved_at from app_error_resolutions r
                                                                       where r.fingerprint = v_fp))::bigint::text, '0');
      insert into team_alert_log (key) values (v_key) on conflict do nothing;
      if found then
        perform send_push(array(select public.team_alert_targets('admin')),
                          case when exists (select 1 from app_error_resolutions r where r.fingerprint = v_fp)
                               then '🛠️ Plantage revenu' else '🛠️ Nouveau plantage' end,
                          left(v_message, 120), '/admin/errors');
      end if;
    end if;
  end loop;
  return v_kept;
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
  raise exception 'Invalid error report';
end $$;
revoke execute on function public.report_app_errors(jsonb) from public;
grant execute on function public.report_app_errors(jsonb) to anon, authenticated;

-- ========== PANEL (admins appli) ==========
-- Groupes d'erreurs des p_days derniers jours, les plus fréquents d'abord ; corrigés exclus sauf s'ils sont revenus.
create or replace function public.admin_app_errors(p_days int default 7, p_include_resolved boolean default false)
returns table (fingerprint text, kind text, message text, occurrences int, pilots int, first_seen timestamptz,
               last_seen timestamptz, last_route text, versions text[], platforms text[], resolved_at timestamptz,
               regressed boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_app_admin();
  return query
    select e.fingerprint, (array_agg(e.kind order by e.occurred_at desc))[1],
           (array_agg(e.message order by e.occurred_at desc))[1],
           count(*)::int, count(distinct e.profile_id)::int, min(e.occurred_at), max(e.occurred_at),
           (array_agg(e.route order by e.occurred_at desc) filter (where e.route is not null))[1],
           array_agg(distinct e.app_version) filter (where e.app_version is not null),
           array_agg(distinct e.platform) filter (where e.platform is not null),
           r.resolved_at,
           coalesce(max(e.occurred_at) > r.resolved_at, false)
      from app_errors e
      left join app_error_resolutions r on r.fingerprint = e.fingerprint
     where e.occurred_at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90))
     group by e.fingerprint, r.resolved_at
    having p_include_resolved or r.resolved_at is null or max(e.occurred_at) > r.resolved_at
     order by count(*) desc, max(e.occurred_at) desc
     limit 200;
end $$;

-- Dernières occurrences d'un groupe, avec la pile d'appels.
create or replace function public.admin_app_error_samples(p_fingerprint text)
returns table (id bigint, username text, kind text, message text, stack text, component_stack text, route text,
               app_version text, update_id text, platform text, os_version text, device text, occurred_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_app_admin();
  return query
    select e.id, p.username, e.kind, e.message, e.stack, e.component_stack, e.route, e.app_version, e.update_id,
           e.platform, e.os_version, e.device, e.occurred_at
      from app_errors e
      left join profiles p on p.id = e.profile_id
     where e.fingerprint = p_fingerprint
     order by e.occurred_at desc
     limit 20;
end $$;

-- Corrigé (p_resolved = true) ou rouvert. Tracé au journal admin.
create or replace function public.admin_resolve_app_error(p_fingerprint text, p_resolved boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_app_admin();
  if p_resolved then
    insert into app_error_resolutions (fingerprint, resolved_by) values (p_fingerprint, auth.uid())
    on conflict (fingerprint) do update set resolved_at = now(), resolved_by = auth.uid();
  else
    delete from app_error_resolutions where fingerprint = p_fingerprint;
  end if;
  insert into admin_actions (action, details)
  values ('app_error', jsonb_build_object('fingerprint', p_fingerprint, 'resolved', p_resolved,
                                          'message', (select message from app_errors where fingerprint = p_fingerprint
                                                       order by occurred_at desc limit 1)));
end $$;

revoke execute on function public.admin_app_errors(int, boolean), public.admin_app_error_samples(text),
  public.admin_resolve_app_error(text, boolean) from public, anon;
grant execute on function public.admin_app_errors(int, boolean), public.admin_app_error_samples(text),
  public.admin_resolve_app_error(text, boolean) to authenticated;

-- ========== CONSERVATION ==========
create or replace function public.purge_app_errors()
returns void language sql security definer set search_path = public as $$
  delete from app_errors where received_at < now() - interval '90 days';
  delete from app_error_resolutions r
   where not exists (select 1 from app_errors e where e.fingerprint = r.fingerprint);
$$;
revoke execute on function public.purge_app_errors() from public, anon, authenticated;
select cron.schedule('purge-app-errors', '17 3 * * *', 'select public.purge_app_errors()');
