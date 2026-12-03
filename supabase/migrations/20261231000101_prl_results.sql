-- Kart Rivals : résultats par manche, écuries et classements calculés de la Pace Racing League.
--   - prl_teams    : écuries propres à la ligue (par saison), avec une couleur.
--   - prl_results  : une ligne par pilote et par manche (position, écurie, meilleur tour, statut).
--   - prl_config.points_scale : barème des points par position (F1 par défaut : 25-18-15-12-10-8-6-4-2-1).
--   - Vues prl_results_scored / prl_driver_standings / prl_team_standings : points, victoires, podiums, meilleurs tours
--     et classements calculés à partir des résultats (les droits de lecture des tables s'appliquent).
--   - prl_replace_results : l'admin remplace d'un coup tous les résultats d'une manche (saisie ou import Excel) ;
--     les écuries inconnues sont créées, et un pilote est relié à sa licence si son nom est un pseudo Kart Rivals.
-- Les anciennes lignes de prl_standings (saisie manuelle) restent lues tant qu'une saison n'a aucun résultat.

alter table public.prl_config
  add column if not exists points_scale int[] not null default '{25,18,15,12,10,8,6,4,2,1}'
    check (cardinality(points_scale) between 1 and 30 and 0 <= all (points_scale));

create table public.prl_teams (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references public.prl_seasons (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 2 and 40),
  color      text not null default '#DEFF00' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now()
);
create unique index prl_teams_season_name on public.prl_teams (season_id, lower(name));

create table public.prl_results (
  id          uuid primary key default gen_random_uuid(),
  round_id    uuid not null references public.prl_rounds (id) on delete cascade,
  driver_name text not null check (char_length(btrim(driver_name)) between 2 and 40),
  profile_id  uuid references public.profiles (id) on delete set null,
  team_id     uuid references public.prl_teams (id) on delete set null,
  position    int not null check (position between 1 and 99),
  status      text not null default 'finished' check (status in ('finished', 'dnf', 'dsq')),
  best_lap_ms int check (best_lap_ms is null or best_lap_ms between 1000 and 1200000),
  unique (round_id, driver_name),
  unique (round_id, position)
);
create index prl_results_driver_idx on public.prl_results (lower(driver_name));
create index prl_results_profile_idx on public.prl_results (profile_id);

alter table public.prl_teams enable row level security;
alter table public.prl_results enable row level security;
revoke all on public.prl_teams, public.prl_results from anon, authenticated;
grant select on public.prl_teams, public.prl_results to authenticated;
grant insert, update, delete on public.prl_teams to authenticated;
create policy "prl teams readable" on public.prl_teams for select to authenticated using (true);
create policy "prl results readable" on public.prl_results for select to authenticated using (true);
create policy "prl teams admin write" on public.prl_teams for all to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
-- Les résultats ne s'écrivent que par prl_replace_results.

-- Résultats avec leurs points : barème par position pour les classés, rien pour abandons et disqualifiés.
create or replace view public.prl_results_scored with (security_invoker = on) as
select r.id, r.round_id, rd.season_id, s.name as season_name, rd.round_no, rd.title as round_title, rd.circuit, rd.starts_at,
       r.driver_name, r.profile_id, r.team_id, t.name as team_name, t.color as team_color,
       r.position, r.status, r.best_lap_ms,
       case when r.status = 'finished' then coalesce(c.points_scale[r.position], 0) else 0 end as points,
       (r.status = 'finished' and r.best_lap_ms is not null
         and r.best_lap_ms = min(r.best_lap_ms) filter (where r.status = 'finished') over (partition by r.round_id)) as fastest_lap
  from public.prl_results r
  join public.prl_rounds rd on rd.id = r.round_id
  join public.prl_seasons s on s.id = rd.season_id
  cross join public.prl_config c
  left join public.prl_teams t on t.id = r.team_id;

create or replace view public.prl_driver_standings with (security_invoker = on) as
select season_id, driver_name,
       (array_agg(profile_id) filter (where profile_id is not null))[1] as profile_id,
       (array_agg(team_name order by starts_at desc) filter (where team_name is not null))[1] as team_name,
       (array_agg(team_color order by starts_at desc) filter (where team_name is not null))[1] as team_color,
       sum(points)::int as points,
       (count(*) filter (where status = 'finished' and position = 1))::int as wins,
       (count(*) filter (where status = 'finished' and position <= 3))::int as podiums,
       (count(*) filter (where fastest_lap))::int as fastest_laps,
       count(*)::int as rounds_played
  from public.prl_results_scored
 group by season_id, driver_name;

create or replace view public.prl_team_standings with (security_invoker = on) as
select season_id, team_id, team_name as name, team_color as color,
       sum(points)::int as points,
       (count(*) filter (where status = 'finished' and position = 1))::int as wins,
       (count(*) filter (where status = 'finished' and position <= 3))::int as podiums,
       count(distinct driver_name)::int as drivers
  from public.prl_results_scored
 where team_id is not null
 group by season_id, team_id, team_name, team_color;

grant select on public.prl_results_scored, public.prl_driver_standings, public.prl_team_standings to authenticated;

-- Remplace les résultats d'une manche. p_rows : tableau JSON dans l'ordre d'arrivée (la position est le rang), chaque
-- ligne { driver_name, team (texte, facultatif), best_lap_ms (facultatif), status ('finished' | 'dnf' | 'dsq') }.
create or replace function public.prl_replace_results(p_round_id uuid, p_rows jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_season uuid;
  v_row jsonb;
  v_pos int := 0;
  v_name text;
  v_team_name text;
  v_team uuid;
  v_status text;
  v_lap int;
  v_colors text[] := array['#DEFF00', '#FF6B1A', '#3D8BFF', '#FF3B5C', '#9B6BFF', '#2EE59D', '#FFC83D', '#FF4FD8', '#22D3EE', '#F5F7FA'];
begin
  if auth.uid() is null or not public.is_app_admin() then
    raise exception 'Admins only';
  end if;
  select season_id into v_season from prl_rounds where id = p_round_id;
  if v_season is null then
    raise exception 'Round not found';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 60 then
    raise exception 'Too many results';
  end if;

  delete from prl_results where round_id = p_round_id;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_pos := v_pos + 1;
    v_name := btrim(coalesce(v_row ->> 'driver_name', ''));
    if char_length(v_name) not between 2 and 40 then
      raise exception 'Invalid driver name';
    end if;
    v_status := coalesce(nullif(v_row ->> 'status', ''), 'finished');
    if v_status not in ('finished', 'dnf', 'dsq') then
      raise exception 'Invalid result status';
    end if;
    v_lap := nullif(v_row ->> 'best_lap_ms', '')::int;

    v_team := null;
    v_team_name := btrim(coalesce(v_row ->> 'team', ''));
    if v_team_name <> '' then
      select id into v_team from prl_teams where season_id = v_season and lower(name) = lower(v_team_name);
      if v_team is null then
        insert into prl_teams (season_id, name, color)
        values (v_season, v_team_name,
                v_colors[1 + (select count(*) from prl_teams where season_id = v_season)::int % array_length(v_colors, 1)])
        returning id into v_team;
      end if;
    end if;

    insert into prl_results (round_id, driver_name, profile_id, team_id, position, status, best_lap_ms)
    values (p_round_id, v_name,
            (select id from profiles where lower(username) = lower(v_name) limit 1),
            v_team, v_pos, v_status, v_lap);
  end loop;
  return v_pos;
end $$;
revoke execute on function public.prl_replace_results(uuid, jsonb) from public, anon;
grant execute on function public.prl_replace_results(uuid, jsonb) to authenticated;
