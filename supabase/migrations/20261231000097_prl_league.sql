-- Kart Rivals : espace Pace Racing League (PRL), ligue de sim racing animée sur Discord.
--   - prl_config   : fiche unique de la ligue (présentation, règlement, lien d'invitation Discord).
--   - prl_seasons  : saisons (une seule active à la fois), avec le jeu / simulateur utilisé.
--   - prl_rounds   : manches du calendrier ; chaque pilote peut s'y inscrire (prl_registrations).
--   - prl_standings: classement pilotes d'une saison. Les pilotes de la ligue ne sont pas tous sur l'appli, donc le
--                    nom est libre ; profile_id relie la ligne à une licence Kart Rivals quand elle existe.
--   - prl_news     : annonces et actus de la ligue (épinglables).
-- Lecture ouverte à tous les pilotes connectés ; écriture réservée aux admins appli, inscriptions : chacun les siennes.

create table public.prl_config (
  id                  boolean primary key default true check (id),
  tagline             text check (char_length(tagline) <= 140),
  description         text check (char_length(description) <= 1500),
  rules               text check (char_length(rules) <= 6000),
  discord_invite_url  text check (discord_invite_url is null or discord_invite_url ~ '^https://'),
  updated_at          timestamptz not null default now()
);
insert into public.prl_config (id, tagline, description)
values (true, 'La ligue sim racing qui vit sur Discord',
        'Pace Racing League : championnats sim racing, courses en ligne et communauté sur Discord.');

create table public.prl_seasons (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 2 and 60),
  game       text check (char_length(game) <= 60),
  is_active  boolean not null default false,
  created_at timestamptz not null default now()
);
-- Une seule saison active.
create unique index prl_seasons_one_active on public.prl_seasons (is_active) where is_active;

create table public.prl_rounds (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references public.prl_seasons (id) on delete cascade,
  round_no   int not null check (round_no between 1 and 99),
  title      text not null check (char_length(btrim(title)) between 2 and 80),
  circuit    text check (char_length(circuit) <= 80),
  car_class  text check (char_length(car_class) <= 60),
  format     text check (char_length(format) <= 200),
  starts_at  timestamptz not null,
  created_at timestamptz not null default now(),
  unique (season_id, round_no)
);
create index prl_rounds_start_idx on public.prl_rounds (season_id, starts_at);

create table public.prl_registrations (
  round_id   uuid not null references public.prl_rounds (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (round_id, profile_id)
);
create index prl_registrations_profile_idx on public.prl_registrations (profile_id);

create table public.prl_standings (
  id            uuid primary key default gen_random_uuid(),
  season_id     uuid not null references public.prl_seasons (id) on delete cascade,
  driver_name   text not null check (char_length(btrim(driver_name)) between 2 and 40),
  profile_id    uuid references public.profiles (id) on delete set null,
  points        int not null default 0 check (points >= 0),
  wins          int not null default 0 check (wins >= 0),
  podiums       int not null default 0 check (podiums >= 0),
  rounds_played int not null default 0 check (rounds_played >= 0),
  unique (season_id, driver_name)
);
create index prl_standings_rank_idx on public.prl_standings (season_id, points desc, wins desc);

create table public.prl_news (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(btrim(title)) between 3 and 100),
  body       text not null check (char_length(btrim(body)) between 3 and 1500),
  link_url   text check (link_url is null or link_url ~ '^https://'),
  pinned     boolean not null default false,
  author_id  uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index prl_news_recent_idx on public.prl_news (pinned desc, created_at desc);

alter table public.prl_config enable row level security;
alter table public.prl_seasons enable row level security;
alter table public.prl_rounds enable row level security;
alter table public.prl_registrations enable row level security;
alter table public.prl_standings enable row level security;
alter table public.prl_news enable row level security;
revoke all on public.prl_config, public.prl_seasons, public.prl_rounds, public.prl_registrations,
  public.prl_standings, public.prl_news from anon, authenticated;
grant select on public.prl_config, public.prl_seasons, public.prl_rounds, public.prl_registrations,
  public.prl_standings, public.prl_news to authenticated;
grant insert, update, delete on public.prl_config, public.prl_seasons, public.prl_rounds, public.prl_standings,
  public.prl_news to authenticated;
grant insert, delete on public.prl_registrations to authenticated;

create policy "prl config readable" on public.prl_config for select to authenticated using (true);
create policy "prl seasons readable" on public.prl_seasons for select to authenticated using (true);
create policy "prl rounds readable" on public.prl_rounds for select to authenticated using (true);
create policy "prl registrations readable" on public.prl_registrations for select to authenticated using (true);
create policy "prl standings readable" on public.prl_standings for select to authenticated using (true);
create policy "prl news readable" on public.prl_news for select to authenticated using (true);

create policy "prl config admin write" on public.prl_config for all to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
create policy "prl seasons admin write" on public.prl_seasons for all to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
create policy "prl rounds admin write" on public.prl_rounds for all to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
create policy "prl standings admin write" on public.prl_standings for all to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
create policy "prl news admin write" on public.prl_news for all to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());

-- Inscription : seulement soi-même, seulement à une manche à venir.
create policy "prl register self" on public.prl_registrations for insert to authenticated
  with check (
    profile_id = auth.uid()
    and exists (select 1 from public.prl_rounds r where r.id = round_id and r.starts_at > now())
  );
create policy "prl unregister self" on public.prl_registrations for delete to authenticated
  using (profile_id = auth.uid());
