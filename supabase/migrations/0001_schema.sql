-- Poker Night Ledger schema. Money is integer agorot, chips are integers.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  host_token_hash text not null,
  recovery_code_hash text not null,
  recovery_failures int not null default 0,
  recovery_last_failure timestamptz,
  created_at timestamptz not null default now()
);

create table players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  name text not null,
  color_index int not null default 0
);

create table nights (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  name text not null,
  ratio int not null check (ratio in (5, 10, 20, 100)),
  default_buyin_agorot int not null check (default_buyin_agorot > 0),
  ends_at timestamptz,
  status text not null default 'open' check (status in ('open', 'counting', 'closed')),
  created_at timestamptz not null default now()
);

create table night_players (
  night_id uuid not null references nights(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  primary key (night_id, player_id)
);

-- Append-only: concurrent buy-ins are separate rows, never read-modify-write.
create table buy_ins (
  id uuid primary key default gen_random_uuid(),
  night_id uuid not null references nights(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  agorot int not null check (agorot > 0),
  created_at timestamptz not null default now()
);
create index buy_ins_night_idx on buy_ins(night_id);

create table counts (
  night_id uuid not null references nights(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  chips int not null check (chips >= 0),
  primary key (night_id, player_id)
);

-- Read-only for anon: RLS on, select policies only, no write grants.
alter table groups enable row level security;
alter table players enable row level security;
alter table nights enable row level security;
alter table night_players enable row level security;
alter table buy_ins enable row level security;
alter table counts enable row level security;

create policy read_all on groups for select using (true);
create policy read_all on players for select using (true);
create policy read_all on nights for select using (true);
create policy read_all on night_players for select using (true);
create policy read_all on buy_ins for select using (true);
create policy read_all on counts for select using (true);

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon, authenticated;
-- Never expose token hashes: column-level grant on groups.
grant select (id, name, created_at) on groups to anon, authenticated;
grant select on players, nights, night_players, buy_ins, counts to anon, authenticated;

-- Realtime (publication exists on Supabase; guarded for plain Postgres).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table buy_ins, counts, nights;
  end if;
end $$;
