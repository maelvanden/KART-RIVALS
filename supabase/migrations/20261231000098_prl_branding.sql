-- Kart Rivals : logo et bannière de la Pace Racing League.
--   - prl_config reçoit les liens vers les deux images.
--   - Bucket public prl-assets (3 Mo, JPEG/PNG/WebP) : lecture pour tous, écriture réservée aux admins appli.
--     Fichiers : prl-assets/logo.png et prl-assets/banner.jpg (écrasés à chaque envoi).

alter table public.prl_config
  add column if not exists logo_url   text check (logo_url is null or logo_url ~ '^https://'),
  add column if not exists banner_url text check (banner_url is null or banner_url ~ '^https://');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prl-assets', 'prl-assets', true, 3 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "prl assets are public" on storage.objects;
create policy "prl assets are public" on storage.objects for select using (bucket_id = 'prl-assets');

drop policy if exists "app admins upload prl assets" on storage.objects;
create policy "app admins upload prl assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'prl-assets' and public.is_app_admin());

drop policy if exists "app admins update prl assets" on storage.objects;
create policy "app admins update prl assets" on storage.objects for update to authenticated
  using (bucket_id = 'prl-assets' and public.is_app_admin());

drop policy if exists "app admins delete prl assets" on storage.objects;
create policy "app admins delete prl assets" on storage.objects for delete to authenticated
  using (bucket_id = 'prl-assets' and public.is_app_admin());
