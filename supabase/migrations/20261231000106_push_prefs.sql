-- Kart Rivals : réglages de notifications. Un pilote peut couper, par catégorie :
--   reminders : rappels de défi (« ça roule bientôt », résultat à confirmer, défi sans réponse)
--   duels     : défis reçus / acceptés / refusés, résultats et courses
--   messages  : messages Radio et réactions du fil
--   seasons   : fin de saison
-- Tout est actif par défaut (pas de ligne = tout actif). Les promos gardent profiles.promo_push (accord explicite).
-- Jamais coupables : support, modération, sanctions, équipes, tournois, boutique, annonces importantes.
-- À appliquer APRÈS 103 (rappels) et 105 (saisons), qui envoient avec une catégorie.

create table if not exists public.push_prefs (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  reminders  boolean not null default true,
  duels      boolean not null default true,
  messages   boolean not null default true,
  seasons    boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.push_prefs enable row level security;
revoke all on public.push_prefs from anon, authenticated;

create or replace function public.my_push_prefs()
returns table (reminders boolean, duels boolean, messages boolean, seasons boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(p.reminders, true), coalesce(p.duels, true), coalesce(p.messages, true), coalesce(p.seasons, true)
    from (select 1) one left join push_prefs p on p.profile_id = auth.uid()
   where auth.uid() is not null;
$$;
revoke execute on function public.my_push_prefs() from public, anon;
grant execute on function public.my_push_prefs() to authenticated;

create or replace function public.set_push_pref(p_category text, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if p_category not in ('reminders', 'duels', 'messages', 'seasons') or p_enabled is null then
    raise exception 'Unknown notification category';
  end if;
  insert into push_prefs (profile_id) values (auth.uid()) on conflict do nothing;
  execute format('update push_prefs set %I = $1, updated_at = now() where profile_id = $2', p_category)
    using p_enabled, auth.uid();
end $$;
revoke execute on function public.set_push_pref(text, boolean) from public, anon;
grant execute on function public.set_push_pref(text, boolean) to authenticated;

-- Catégorie d'une notification quand l'appelant ne la donne pas : déduite de l'écran qu'elle ouvre.
create or replace function public.push_category(p_url text)
returns text language sql immutable as $$
  select case
    when p_url like '/challenge/%' or p_url like '/race/%' then 'duels'
    when p_url like '/radio/%' or p_url like '/feed/%' then 'messages'
    else null
  end;
$$;

-- send_push avec catégorie : les pilotes qui l'ont coupée ne reçoivent rien. L'ancienne signature disparaît pour
-- ne pas laisser deux versions concurrentes (les appels à 4 arguments utilisent la valeur par défaut).
drop function if exists public.send_push(uuid[], text, text, text);
create function public.send_push(p_profiles uuid[], p_title text, p_body text, p_url text, p_category text default null)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_batch jsonb;
  v_category text := coalesce(p_category, public.push_category(p_url));
begin
  for v_batch in
    select jsonb_agg(msg)
      from (
        select jsonb_build_object(
                 'to', t.token,
                 'title', left(p_title, 80),
                 'body', left(coalesce(p_body, ''), 180),
                 'sound', 'default',
                 'data', jsonb_build_object('url', p_url)) as msg,
               (row_number() over () - 1) / 100 as grp
          from push_tokens t
         where t.profile_id = any (p_profiles)
           and t.profile_id is distinct from auth.uid()
           and not exists (select 1 from blocks b where b.blocker_id = t.profile_id and b.blocked_id = auth.uid())
           and (v_category is null or not exists (
                 select 1 from push_prefs pp
                  where pp.profile_id = t.profile_id
                    and not case v_category
                              when 'reminders' then pp.reminders
                              when 'duels' then pp.duels
                              when 'messages' then pp.messages
                              when 'seasons' then pp.seasons
                              else true end))
      ) m
     group by grp
  loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_batch,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'));
  end loop;
exception when others then
  raise warning 'send_push: %', sqlerrm;
end $$;
revoke execute on function public.send_push(uuid[], text, text, text, text) from public, anon, authenticated;
