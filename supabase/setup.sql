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
-- All writes go through these functions. Each checks the host token.
create or replace function _hash(p text) returns text
language sql immutable set search_path = public, extensions as
$$ select encode(digest(p, 'sha256'), 'hex') $$;

create or replace function _assert_host(p_group_id uuid, p_token text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_token is null or not exists (
    select 1 from groups where id = p_group_id and host_token_hash = _hash(p_token)
  ) then
    raise exception 'forbidden';
  end if;
end $$;

create or replace function _night_group(p_night_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select group_id into g from nights where id = p_night_id;
  if g is null then raise exception 'not_found'; end if;
  return g;
end $$;

create or replace function create_group(p_name text, p_players text[])
returns table (group_id uuid, host_token text, recovery_code text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  gid uuid := gen_random_uuid();
  tok text := encode(gen_random_bytes(32), 'hex');
  code text := lpad((floor(random() * 1000000))::int::text, 6, '0');
  nm text;
  i int := 0;
begin
  insert into groups (id, name, host_token_hash, recovery_code_hash)
  values (gid, p_name, _hash(tok), _hash(gid::text || ':' || code));
  foreach nm in array coalesce(p_players, '{}') loop
    insert into players (group_id, name, color_index) values (gid, nm, i);
    i := i + 1;
  end loop;
  return query select gid, tok, code;
end $$;

-- Returns a new host token, or NULL for a wrong code / temporary lockout.
-- (Failures return instead of raising so the failure counter is committed, not rolled back.)
-- 10 wrong codes lock recovery for 15 minutes, so a link-holder can't brute-force the 6 digits
-- and can't lock the host out permanently.
create or replace function claim_host(p_group_id uuid, p_recovery_code text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  g groups%rowtype;
  tok text;
begin
  select * into g from groups where id = p_group_id for update;
  if not found then return null; end if;
  if g.recovery_failures >= 10 and g.recovery_last_failure > now() - interval '15 minutes' then
    return null;
  end if;
  if g.recovery_code_hash <> _hash(p_group_id::text || ':' || coalesce(p_recovery_code, '')) then
    update groups
       set recovery_failures = case when g.recovery_failures >= 10 then 1 else g.recovery_failures + 1 end,
           recovery_last_failure = now()
     where id = p_group_id;
    return null;
  end if;
  tok := encode(gen_random_bytes(32), 'hex');
  update groups set host_token_hash = _hash(tok), recovery_failures = 0, recovery_last_failure = null where id = p_group_id;
  return tok;
end $$;

create or replace function add_player(p_host_token text, p_group_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare pid uuid;
begin
  perform _assert_host(p_group_id, p_host_token);
  insert into players (group_id, name, color_index)
  values (p_group_id, p_name, (select count(*) from players where group_id = p_group_id))
  returning id into pid;
  return pid;
end $$;

create or replace function create_night(
  p_host_token text, p_group_id uuid, p_name text, p_ratio int,
  p_default_buyin_agorot int, p_ends_at timestamptz, p_player_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare nid uuid;
begin
  perform _assert_host(p_group_id, p_host_token);
  insert into nights (group_id, name, ratio, default_buyin_agorot, ends_at)
  values (p_group_id, p_name, p_ratio, p_default_buyin_agorot, p_ends_at)
  returning id into nid;
  insert into night_players (night_id, player_id)
  select nid, p.id from players p where p.group_id = p_group_id and p.id = any (p_player_ids);
  return nid;
end $$;

create or replace function _assert_member(p_night_id uuid, p_player_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from night_players where night_id = p_night_id and player_id = p_player_id) then
    raise exception 'not_in_night';
  end if;
end $$;

create or replace function add_buy_in(p_host_token text, p_night_id uuid, p_player_id uuid, p_agorot int) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare st text;
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  select status into st from nights where id = p_night_id;
  if st = 'closed' then raise exception 'closed'; end if;
  perform _assert_member(p_night_id, p_player_id);
  insert into buy_ins (night_id, player_id, agorot) values (p_night_id, p_player_id, p_agorot);
end $$;

create or replace function set_count(p_host_token text, p_night_id uuid, p_player_id uuid, p_chips int) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare st text;
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  select status into st from nights where id = p_night_id;
  if st = 'closed' then raise exception 'closed'; end if;
  perform _assert_member(p_night_id, p_player_id);
  insert into counts (night_id, player_id, chips) values (p_night_id, p_player_id, p_chips)
  on conflict (night_id, player_id) do update set chips = excluded.chips;
end $$;

create or replace function set_night_status(p_host_token text, p_night_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare n nights%rowtype; v_bought bigint; v_chips bigint;
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  select * into n from nights where id = p_night_id for update;
  if n.status = 'closed' then raise exception 'closed'; end if;
  if p_status not in ('open', 'counting', 'closed') then raise exception 'bad_status'; end if;
  if p_status = 'closed' then
    select coalesce(sum(agorot), 0) into v_bought from buy_ins where night_id = p_night_id;
    select coalesce(sum(chips), 0) into v_chips from counts where night_id = p_night_id;
    if v_chips * 100 <> v_bought * n.ratio then raise exception 'unbalanced'; end if;
  end if;
  update nights set status = p_status where id = p_night_id;
end $$;

-- Lock down: only the public RPCs are callable by anon; helpers are internal.
revoke all on function _hash(text), _assert_host(uuid, text), _night_group(uuid), _assert_member(uuid, uuid) from public, anon, authenticated;
grant execute on function
  create_group(text, text[]), claim_host(uuid, text), add_player(text, uuid, text),
  create_night(text, uuid, text, int, int, timestamptz, uuid[]),
  add_buy_in(text, uuid, uuid, int), set_count(text, uuid, uuid, int), set_night_status(text, uuid, text)
to anon, authenticated;
