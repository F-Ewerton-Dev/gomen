-- Gomen — schema do Supabase (Postgres).
-- Rode este arquivo no SQL Editor do seu projeto Supabase (uma vez).
-- Auth é o Supabase Auth (e-mail/senha). O "e-mail" é sintético:
-- <usuario>@gomen.app — então desative a confirmação de e-mail nas configs de Auth.

-- ───────── Perfis (1:1 com auth.users) ─────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

alter table public.profiles enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (true);

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated using (id = auth.uid());

-- ───────── Amizades (par normalizado a<b) ─────────
create table if not exists public.friendships (
  a uuid not null references public.profiles (id) on delete cascade,
  b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b)
);
alter table public.friendships enable row level security;

drop policy if exists friendships_select on public.friendships;
create policy friendships_select on public.friendships
  for select to authenticated using (auth.uid() = a or auth.uid() = b);

drop policy if exists friendships_insert on public.friendships;
create policy friendships_insert on public.friendships
  for insert to authenticated with check (auth.uid() = a or auth.uid() = b);

drop policy if exists friendships_delete on public.friendships;
create policy friendships_delete on public.friendships
  for delete to authenticated using (auth.uid() = a or auth.uid() = b);

-- ───────── Pedidos de amizade ─────────
create table if not exists public.friend_requests (
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_user, to_user)
);
alter table public.friend_requests enable row level security;

drop policy if exists freq_select on public.friend_requests;
create policy freq_select on public.friend_requests
  for select to authenticated using (auth.uid() = from_user or auth.uid() = to_user);

drop policy if exists freq_insert on public.friend_requests;
create policy freq_insert on public.friend_requests
  for insert to authenticated with check (auth.uid() = from_user);

drop policy if exists freq_delete on public.friend_requests;
create policy freq_delete on public.friend_requests
  for delete to authenticated using (auth.uid() = from_user or auth.uid() = to_user);

-- ───────── Salas ─────────
-- client_state = estado do jogo FILTRADO (sem o baralho) que os clientes leem
-- via Realtime. O estado completo (com baralho) fica em room_secrets.
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null default 'Sala do Gomen',
  status text not null default 'waiting',
  capacity int not null default 2,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  seats jsonb not null default '[]'::jsonb,  -- [{userId, character}]
  client_state jsonb,                         -- ClientGameState | null
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rooms_status_idx on public.rooms (status);

alter table public.rooms enable row level security;

-- Clientes só LEEM salas; escrita é feita pela Edge Function (service role).
drop policy if exists rooms_select on public.rooms;
create policy rooms_select on public.rooms
  for select to authenticated using (true);

-- Estado completo (com baralho): só a service role acessa (sem policies = negado).
create table if not exists public.room_secrets (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  full_state jsonb not null
);
alter table public.room_secrets enable row level security;

-- ───────── Realtime ─────────
-- Publica mudanças de rooms para os clientes inscritos.
alter publication supabase_realtime add table public.rooms;

-- ───────── Permissões (GRANT) ─────────
-- Alguns projetos não concedem isso automaticamente. A segurança real vem da RLS
-- acima; o service_role (usado na Edge Function) ignora a RLS (BYPASSRLS).
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
