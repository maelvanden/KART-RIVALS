-- Kart Rivals : discussion de la Pace Racing League.
--   - Un salon unique, lisible et ouvert à tous les pilotes connectés (écran /prl/chat).
--   - Écriture : seulement en son nom, 1 à 500 caractères, 10 messages par minute au plus, jamais depuis un compte
--     suspendu ou banni.
--   - Suppression : par son auteur, ou par l'équipe Kart Rivals (admins appli et modérateurs). Une suppression par
--     l'équipe est tracée au journal admin, avec un extrait du message.
--   - Un pilote bloqué (dans un sens ou dans l'autre) n'apparaît pas dans le salon.
--   - Temps réel : la table est publiée pour que les nouveaux messages arrivent sans recharger.

create table public.prl_chat_messages (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  body       text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index prl_chat_messages_recent_idx on public.prl_chat_messages (created_at desc);

alter table public.prl_chat_messages enable row level security;
revoke all on public.prl_chat_messages from anon, authenticated;
grant select, insert, delete on public.prl_chat_messages to authenticated;

create policy "prl chat readable" on public.prl_chat_messages for select to authenticated
  using (not public.is_blocked_between(author_id, auth.uid()));
create policy "prl chat write as self" on public.prl_chat_messages for insert to authenticated
  with check (author_id = auth.uid());
create policy "prl chat delete own or staff" on public.prl_chat_messages for delete to authenticated
  using (author_id = auth.uid() or public.is_app_staff());

-- Compte suspendu ou banni : aucun message.
create trigger prl_chat_reject_restricted before insert on public.prl_chat_messages
  for each row execute function public.reject_restricted();

-- 10 messages par minute au plus.
create or replace function public.prl_chat_rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from prl_chat_messages where author_id = new.author_id and created_at > now() - interval '1 minute') >= 10 then
    raise exception 'Too many chat messages';
  end if;
  return new;
end $$;
revoke execute on function public.prl_chat_rate_limit() from public, anon, authenticated;
create trigger prl_chat_rate_limit before insert on public.prl_chat_messages
  for each row execute function public.prl_chat_rate_limit();

-- Suppression par l'équipe (pas par l'auteur) : tracée au journal admin.
create or replace function public.prl_chat_log_staff_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Pas de trace quand la suppression vient de celle du compte de l'auteur (cascade) : son profil n'existe plus.
  if auth.uid() is not null and old.author_id <> auth.uid() and exists (select 1 from profiles where id = old.author_id) then
    insert into admin_actions (action, profile_id, details)
    values ('delete_prl_message', old.author_id, jsonb_build_object('excerpt', left(old.body, 80)));
  end if;
  return old;
end $$;
revoke execute on function public.prl_chat_log_staff_delete() from public, anon, authenticated;
create trigger prl_chat_log_staff_delete after delete on public.prl_chat_messages
  for each row execute function public.prl_chat_log_staff_delete();

alter publication supabase_realtime add table public.prl_chat_messages;
