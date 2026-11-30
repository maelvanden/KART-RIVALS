-- Remontée des plantages de l'appli : chaque erreur JS inattendue (écran qui plante, exception non rattrapée) est
-- envoyée par report_client_error et regroupée pour les admins appli (Administration > Plantages de l'appli).
-- Pas de service externe : tout reste dans la base. Conservation 30 jours.

create table public.client_errors (
  id          bigint generated always as identity primary key,
  -- Compte connecté au moment du plantage (null avant connexion). Supprimé avec le compte.
  user_id     uuid references auth.users (id) on delete cascade,
  message     text not null check (char_length(message) <= 500),
  stack       text check (char_length(stack) <= 4000),
  -- Où c'est arrivé : écran (« /challenge/[id] ») ou « global ».
  context     text check (char_length(context) <= 200),
  fatal       boolean not null default false,
  platform    text check (char_length(platform) <= 20),
  app_version text check (char_length(app_version) <= 40),
  -- Mise à jour EAS en cours (null pour le code embarqué dans la build).
  update_id   text check (char_length(update_id) <= 64),
  created_at  timestamptz not null default now()
);
create index client_errors_created_idx on public.client_errors (created_at desc);
create index client_errors_user_idx on public.client_errors (user_id, created_at desc);

alter table public.client_errors enable row level security;
-- Aucun accès direct : écriture par report_client_error, lecture par admin_client_error_groups.
revoke all on public.client_errors from anon, authenticated;

create or replace function public.report_client_error(
  p_message text,
  p_stack text default null,
  p_context text default null,
  p_fatal boolean default false,
  p_platform text default null,
  p_app_version text default null,
  p_update_id text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(p_message), '') = '' then
    return;
  end if;
  -- Garde-fous contre une boucle d'erreurs ou un abus : 30 par compte et par heure, 300 par heure hors connexion.
  if auth.uid() is not null then
    if (select count(*) from client_errors
         where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 30 then
      return;
    end if;
  elsif (select count(*) from client_errors
          where user_id is null and created_at > now() - interval '1 hour') >= 300 then
    return;
  end if;

  insert into client_errors (user_id, message, stack, context, fatal, platform, app_version, update_id)
  values (auth.uid(), left(p_message, 500), left(p_stack, 4000), left(p_context, 200), coalesce(p_fatal, false),
          left(p_platform, 20), left(p_app_version, 40), left(p_update_id, 64));
end $$;

revoke execute on function public.report_client_error(text, text, text, boolean, text, text, text) from public;
grant execute on function public.report_client_error(text, text, text, boolean, text, text, text) to anon, authenticated;

-- Plantages regroupés par message et écran, les plus fréquents d'abord, sur les p_days derniers jours.
create or replace function public.admin_client_error_groups(p_days int default 7)
returns table (
  message      text,
  context      text,
  occurrences  int,
  pilots       int,
  fatal        boolean,
  platforms    text[],
  versions     text[],
  first_seen   timestamptz,
  last_seen    timestamptz,
  last_stack   text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then
    raise exception 'Not allowed';
  end if;
  return query
    select e.message,
           e.context,
           count(*)::int,
           count(distinct e.user_id)::int,
           bool_or(e.fatal),
           array_agg(distinct e.platform) filter (where e.platform is not null),
           array_agg(distinct e.app_version) filter (where e.app_version is not null),
           min(e.created_at),
           max(e.created_at),
           (array_agg(e.stack order by e.created_at desc) filter (where e.stack is not null))[1]
      from client_errors e
     where e.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 30)))
     group by e.message, e.context
     order by count(*) desc, max(e.created_at) desc
     limit 100;
end $$;

revoke execute on function public.admin_client_error_groups(int) from public, anon;
grant execute on function public.admin_client_error_groups(int) to authenticated;

select cron.schedule('purge-client-errors', '17 3 * * *',
  $$delete from public.client_errors where created_at < now() - interval '30 days'$$);
