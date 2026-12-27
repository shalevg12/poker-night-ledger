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
-- Table-first redesign: seats, invite codes, participant tokens, admin corrections.
-- Additive only: every existing RPC keeps its signature and behavior.

alter table night_players
  add column seat_index smallint check (seat_index between 0 and 8),
  add column joined_at timestamptz not null default now(),
  add constraint night_players_seat_key unique (night_id, seat_index);

-- Existing nights: join time = night start; first 9 players get seats, anyone beyond stays unseated (null).
update night_players np
   set joined_at = s.created_at,
       seat_index = case when s.rn < 9 then s.rn end
  from (
    select x.night_id, x.player_id, n.created_at,
           row_number() over (partition by x.night_id order by p.color_index, p.id) - 1 as rn
      from night_players x
      join players p on p.id = x.player_id
      join nights n on n.id = x.night_id
  ) s
 where s.night_id = np.night_id and s.player_id = np.player_id;

create index buy_ins_player_idx on buy_ins(player_id);
create index night_players_player_idx on night_players(player_id);

-- Secrets live in their own tables: no policies and no grants, so only the RPCs can touch them.
create table night_invites (
  night_id uuid primary key references nights(id) on delete cascade,
  code text not null
);
create table participant_tokens (
  night_id uuid not null,
  player_id uuid not null,
  token_hash text not null,
  primary key (night_id, player_id),
  foreign key (night_id, player_id) references night_players(night_id, player_id) on delete cascade
);
alter table night_invites enable row level security;
alter table participant_tokens enable row level security;
revoke all on night_invites, participant_tokens from public, anon, authenticated;

-- Skips tables already switched on in the dashboard.
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['night_players', 'players'] loop
      if not exists (
        select 1 from pg_publication_tables
         where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- Internal helpers -----------------------------------------------------------

-- Drops invisible direction marks and collapses whitespace, so look-alike names compare equal.
create function _clean_name(p_name text) returns text
language plpgsql immutable set search_path = public as $$
declare v text := coalesce(p_name, '');
begin
  v := regexp_replace(v, '[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]', '', 'g');
  v := btrim(regexp_replace(v, '[\s\u00A0]+', ' ', 'g'));
  if char_length(v) not between 1 and 40 then raise exception 'bad_name'; end if;
  return v;
end $$;

-- Row-locks the night, so seating, corrections and closing run one at a time.
create function _lock_night(p_night_id uuid) returns nights
language plpgsql security definer set search_path = public as $$
declare n nights%rowtype;
begin
  select * into n from nights where id = p_night_id for update;
  if not found then raise exception 'not_found'; end if;
  if n.status = 'closed' then raise exception 'closed'; end if;
  return n;
end $$;

-- Seats a player and records the default buy-in. The caller must have authorized and locked the night.
-- A name already on the group's roster is the same person, so standings stay in one row.
create function _seat(p_night_id uuid, p_seat_index int, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  n nights%rowtype;
  v_name text := _clean_name(p_name);
  pid uuid;
begin
  select * into n from nights where id = p_night_id;
  -- One roster change at a time per group, so a name can't be taken twice concurrently.
  perform 1 from groups where id = n.group_id for no key update;
  if p_seat_index is null or p_seat_index not between 0 and 8 then raise exception 'bad_seat'; end if;
  if exists (select 1 from night_players where night_id = n.id and seat_index = p_seat_index) then
    raise exception 'seat_taken';
  end if;
  if exists (
    select 1 from night_players np join players p on p.id = np.player_id
     where np.night_id = n.id and btrim(p.name) = v_name
  ) then
    raise exception 'name_taken';
  end if;
  select id into pid from players where group_id = n.group_id and btrim(name) = v_name order by color_index, id limit 1;
  if pid is null then
    insert into players (group_id, name, color_index)
    values (n.group_id, v_name, (select count(*) from players where group_id = n.group_id))
    returning id into pid;
  end if;
  insert into night_players (night_id, player_id, seat_index) values (n.id, pid, p_seat_index);
  insert into buy_ins (night_id, player_id, agorot) values (n.id, pid, n.default_buyin_agorot);
  return pid;
end $$;

-- Admin RPCs -----------------------------------------------------------------

-- Same signature as before; now also seats the first 9 players in the order given.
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
  insert into night_players (night_id, player_id, seat_index)
  select nid, s.id, case when s.rn < 9 then s.rn end
    from (
      select p.id, row_number() over (order by array_position(p_player_ids, p.id)) - 1 as rn
        from players p where p.group_id = p_group_id and p.id = any (p_player_ids)
    ) s;
  return nid;
end $$;

-- Same signatures as before; now they lock the night, so a late buy-in or count can't land
-- after the player was removed or the night was closed.
create or replace function add_buy_in(p_host_token text, p_night_id uuid, p_player_id uuid, p_agorot int) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  perform _assert_member(p_night_id, p_player_id);
  insert into buy_ins (night_id, player_id, agorot) values (p_night_id, p_player_id, p_agorot);
end $$;

create or replace function set_count(p_host_token text, p_night_id uuid, p_player_id uuid, p_chips int) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  perform _assert_member(p_night_id, p_player_id);
  insert into counts (night_id, player_id, chips) values (p_night_id, p_player_id, p_chips)
  on conflict (night_id, player_id) do update set chips = excluded.chips;
end $$;

create function get_invite_code(p_host_token text, p_night_id uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text;
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  insert into night_invites (night_id, code) values (p_night_id, encode(gen_random_bytes(12), 'hex'))
  on conflict (night_id) do nothing;
  select code into v from night_invites where night_id = p_night_id;
  return v;
end $$;

create function seat_player(p_host_token text, p_night_id uuid, p_seat_index int, p_name text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  return _seat(p_night_id, p_seat_index, p_name);
end $$;

create function rename_night(p_host_token text, p_night_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  update nights set name = _clean_name(p_name) where id = p_night_id;
end $$;

-- Replaces all three settings. p_ends_at null = no end time. Recorded buy-ins keep their amounts.
create function update_night_settings(
  p_host_token text, p_night_id uuid, p_ratio int, p_default_buyin_agorot int, p_ends_at timestamptz
) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  if p_ratio is null or p_ratio not in (5, 10, 20, 100) then raise exception 'bad_ratio'; end if;
  if p_default_buyin_agorot is null or p_default_buyin_agorot <= 0 then raise exception 'bad_amount'; end if;
  update nights set ratio = p_ratio, default_buyin_agorot = p_default_buyin_agorot, ends_at = p_ends_at
   where id = p_night_id;
end $$;

-- A correction, not a cash-out: also deletes the player's buy-ins and count for this night.
create function remove_player_from_night(p_host_token text, p_night_id uuid, p_player_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  perform _assert_member(p_night_id, p_player_id);
  delete from buy_ins where night_id = p_night_id and player_id = p_player_id;
  delete from counts where night_id = p_night_id and player_id = p_player_id;
  delete from night_players where night_id = p_night_id and player_id = p_player_id;
end $$;

-- Renames the person everywhere in the group, including past nights. Names stay unique in the group.
create function rename_player(p_host_token text, p_player_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare g uuid; v_name text;
begin
  select group_id into g from players where id = p_player_id;
  if g is null then raise exception 'not_found'; end if;
  perform _assert_host(g, p_host_token);
  perform 1 from groups where id = g for no key update;
  v_name := _clean_name(p_name);
  if exists (select 1 from players where group_id = g and id <> p_player_id and btrim(name) = v_name) then
    raise exception 'name_taken';
  end if;
  update players set name = v_name where id = p_player_id;
end $$;

create function undo_buy_in(p_host_token text, p_buy_in_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare nid uuid;
begin
  select night_id into nid from buy_ins where id = p_buy_in_id;
  if nid is null then raise exception 'not_found'; end if;
  perform _assert_host(_night_group(nid), p_host_token);
  perform _lock_night(nid);
  delete from buy_ins where id = p_buy_in_id;
  if not found then raise exception 'not_found'; end if;
end $$;

-- Participant RPCs -------------------------------------------------------------

create function seat_self(p_invite_code text, p_night_id uuid, p_seat_index int, p_name text)
returns table (player_id uuid, participant_token text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  n nights%rowtype;
  pid uuid;
  tok text := encode(gen_random_bytes(32), 'hex');
begin
  if p_invite_code is null or not exists (
    select 1 from night_invites i where i.night_id = p_night_id and i.code = p_invite_code
  ) then
    raise exception 'forbidden';
  end if;
  n := _lock_night(p_night_id);
  if n.status <> 'open' then raise exception 'not_open'; end if;
  pid := _seat(p_night_id, p_seat_index, p_name);
  insert into participant_tokens (night_id, player_id, token_hash) values (p_night_id, pid, _hash(tok));
  return query select pid, tok;
end $$;

-- The player comes from the token and the amount from the night, so a caller can choose neither.
create function self_buy_in(p_participant_token text, p_night_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare n nights%rowtype; pid uuid;
begin
  n := _lock_night(p_night_id);
  -- Looked up after the lock, so a player removed a moment ago can't buy in.
  select t.player_id into pid from participant_tokens t
   where t.night_id = p_night_id and t.token_hash = _hash(p_participant_token);
  if pid is null then raise exception 'forbidden'; end if;
  if n.status <> 'open' then raise exception 'not_open'; end if;
  insert into buy_ins (night_id, player_id, agorot) values (p_night_id, pid, n.default_buyin_agorot);
end $$;

revoke all on function _clean_name(text), _lock_night(uuid), _seat(uuid, int, text) from public, anon, authenticated;
grant execute on function
  get_invite_code(text, uuid), seat_player(text, uuid, int, text), rename_night(text, uuid, text),
  update_night_settings(text, uuid, int, int, timestamptz), remove_player_from_night(text, uuid, uuid),
  rename_player(text, uuid, text), undo_buy_in(text, uuid),
  seat_self(text, uuid, int, text), self_buy_in(text, uuid)
to anon, authenticated;
-- System admin: one code that manages every group's tables. Additive: no existing RPC changes its signature.
-- The code itself is never in this repository, which is public. After running this, set it in the SQL editor:
--   select set_admin_code('<6 digits>');

create table admin_code (
  id boolean primary key default true check (id), -- at most one row
  code_hash text not null,
  failures int not null default 0,
  last_failure timestamptz
);
create table admin_tokens (
  token_hash text primary key,
  created_at timestamptz not null default now()
);
alter table admin_code enable row level security;
alter table admin_tokens enable row level security;
revoke all on admin_code, admin_tokens from public, anon, authenticated;

-- For the SQL editor only. Changing the code signs every admin out.
create function set_admin_code(p_code text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_code is null or p_code !~ '^[0-9]{6}$' then raise exception 'bad_code'; end if;
  insert into admin_code (code_hash) values (crypt(p_code, gen_salt('bf', 10)))
  on conflict (id) do update set code_hash = excluded.code_hash, failures = 0, last_failure = null;
  delete from admin_tokens where true;
end $$;

create function _is_admin(p_token text) returns boolean
language sql stable security definer set search_path = public, extensions as
$$ select p_token is not null and exists (select 1 from admin_tokens where token_hash = _hash(p_token)) $$;

-- Returns an admin token, or NULL for a wrong code, a temporary lockout or no code set.
-- (NULL instead of raising, so the failure counter is committed.) Same limit as claim_host:
-- 10 wrong codes lock it for 15 minutes. Admins who are already in are not affected.
create function claim_admin(p_code text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  a admin_code%rowtype;
  tok text;
begin
  select * into a from admin_code for update;
  if not found then return null; end if;
  if a.failures >= 10 and a.last_failure > now() - interval '15 minutes' then return null; end if;
  if a.code_hash <> crypt(coalesce(p_code, ''), a.code_hash) then
    update admin_code set failures = case when a.failures >= 10 then 1 else a.failures + 1 end, last_failure = now() where id;
    return null;
  end if;
  update admin_code set failures = 0, last_failure = null where id;
  tok := encode(gen_random_bytes(32), 'hex');
  insert into admin_tokens (token_hash) values (_hash(tok));
  return tok;
end $$;

-- Every host RPC goes through this check, so an admin token works wherever a host token does.
create or replace function _assert_host(p_group_id uuid, p_token text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_token is null or not (
    exists (select 1 from groups where id = p_group_id and host_token_hash = _hash(p_token)) or _is_admin(p_token)
  ) then
    raise exception 'forbidden';
  end if;
end $$;

-- System admin only. Deletes the night in any status, with its seats, buy-ins and counts, so standings change too.
create function delete_night(p_admin_token text, p_night_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _is_admin(p_admin_token) then raise exception 'forbidden'; end if;
  delete from nights where id = p_night_id;
  if not found then raise exception 'not_found'; end if;
end $$;

revoke all on function set_admin_code(text), _is_admin(text) from public, anon, authenticated;
revoke all on function claim_admin(text), delete_night(text, uuid) from public;
grant execute on function claim_admin(text), delete_night(text, uuid) to anon, authenticated;
-- Leaving the table: chips a player leaves with, and what was already paid by Bit.
-- Additive: no existing RPC changes its signature, and the previous client keeps working after this runs.

-- null = playing. Someone who left keeps their row and buy-ins, without a seat.
alter table night_players add column left_at timestamptz;

create table cash_outs (
  id uuid primary key default gen_random_uuid(),
  night_id uuid not null,
  player_id uuid not null,
  chips int not null check (chips >= 0),
  seat_index smallint, -- where they sat, for cancelling
  -- A transfer made outside the app, between this player and another. All three or none.
  pay_from uuid references players(id) on delete cascade,
  pay_to uuid references players(id) on delete cascade,
  pay_agorot int check (pay_agorot > 0),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (night_id, player_id) references night_players(night_id, player_id) on delete cascade,
  check (num_nulls(pay_from, pay_to, pay_agorot) in (0, 3)),
  check (pay_from <> pay_to and player_id in (pay_from, pay_to))
);
create index cash_outs_night_idx on cash_outs(night_id);
alter table cash_outs enable row level security;
create policy read_all on cash_outs for select using (true);
revoke all on cash_outs from public, anon, authenticated;
grant select on cash_outs to anon, authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table cash_outs;
  end if;
end $$;

-- Internal helpers -------------------------------------------------------------

-- Chips bought minus chips that left with players.
create function _chips_on_table(p_night_id uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(agorot) from buy_ins where night_id = n.id), 0) * n.ratio / 100
       - coalesce((select sum(chips) from cash_outs where night_id = n.id), 0)
    from nights n where n.id = p_night_id
$$;

create function _assert_seated(p_night_id uuid, p_player_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _assert_member(p_night_id, p_player_id);
  if exists (select 1 from night_players where night_id = p_night_id and player_id = p_player_id and left_at is not null) then
    raise exception 'not_seated';
  end if;
end $$;

-- A buy-in can't disappear once its chips left with someone.
create function _assert_chips(p_night_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if _chips_on_table(p_night_id) < 0 then raise exception 'chips_left'; end if;
end $$;

-- The caller must have authorized and locked the night.
create function _leave(n nights, p_player_id uuid, p_chips int, p_pay_from uuid, p_pay_to uuid, p_pay_agorot int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
  balance bigint; -- below zero: still owes
  other uuid;
begin
  if n.status <> 'open' then raise exception 'not_open'; end if;
  perform _assert_seated(n.id, p_player_id);
  if p_chips is null or p_chips < 0 or p_chips > _chips_on_table(n.id) then raise exception 'bad_chips'; end if;

  if num_nulls(p_pay_from, p_pay_to, p_pay_agorot) < 3 then
    select (p_chips + coalesce((select sum(chips) from cash_outs where night_id = n.id and player_id = p_player_id), 0)) * 100 / n.ratio
         - coalesce((select sum(agorot) from buy_ins where night_id = n.id and player_id = p_player_id), 0)
         + coalesce((select sum(pay_agorot) from cash_outs where night_id = n.id and pay_from = p_player_id), 0)
         - coalesce((select sum(pay_agorot) from cash_outs where night_id = n.id and pay_to = p_player_id), 0)
      into balance;
    other := case when p_pay_from = p_player_id then p_pay_to when p_pay_to = p_player_id then p_pay_from end;
    if num_nulls(p_pay_from, p_pay_to, p_pay_agorot) > 0 or other is null or other = p_player_id
      or not exists (select 1 from buy_ins where night_id = n.id and player_id = other)
      or p_pay_agorot not between 1 and abs(balance)
      or (balance < 0) <> (p_pay_from = p_player_id)
    then
      raise exception 'bad_payment';
    end if;
  end if;

  insert into cash_outs (night_id, player_id, chips, seat_index, pay_from, pay_to, pay_agorot)
  select n.id, p_player_id, p_chips, np.seat_index, p_pay_from, p_pay_to, p_pay_agorot
    from night_players np where np.night_id = n.id and np.player_id = p_player_id
  returning id into cid;
  update night_players set seat_index = null, left_at = now() where night_id = n.id and player_id = p_player_id;
  -- From an earlier count that was reopened.
  delete from counts where night_id = n.id and player_id = p_player_id;
  return cid;
end $$;

-- As before, and the name of someone who left brings them back with a new buy-in.
create or replace function _seat(p_night_id uuid, p_seat_index int, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  n nights%rowtype;
  v_name text := _clean_name(p_name);
  pid uuid;
begin
  select * into n from nights where id = p_night_id;
  -- One roster change at a time per group, so a name can't be taken twice concurrently.
  perform 1 from groups where id = n.group_id for no key update;
  if p_seat_index is null or p_seat_index not between 0 and 8 then raise exception 'bad_seat'; end if;
  if exists (select 1 from night_players where night_id = n.id and seat_index = p_seat_index) then
    raise exception 'seat_taken';
  end if;
  if exists (
    select 1 from night_players np join players p on p.id = np.player_id
     where np.night_id = n.id and np.left_at is null and btrim(p.name) = v_name
  ) then
    raise exception 'name_taken';
  end if;
  -- Someone who left this night comes before a namesake who wasn't here.
  select p.id into pid from players p
   where p.group_id = n.group_id and btrim(p.name) = v_name
   order by exists (select 1 from night_players np where np.night_id = n.id and np.player_id = p.id) desc, p.color_index, p.id
   limit 1;
  if pid is null then
    insert into players (group_id, name, color_index)
    values (n.group_id, v_name, (select count(*) from players where group_id = n.group_id))
    returning id into pid;
  end if;
  insert into night_players (night_id, player_id, seat_index) values (n.id, pid, p_seat_index)
  on conflict (night_id, player_id) do update set seat_index = excluded.seat_index, left_at = null;
  insert into buy_ins (night_id, player_id, agorot) values (n.id, pid, n.default_buyin_agorot);
  return pid;
end $$;

-- New RPCs -----------------------------------------------------------------------

-- Participant: themselves only, at once.
create function leave_self(
  p_participant_token text, p_night_id uuid, p_chips int,
  p_pay_from uuid default null, p_pay_to uuid default null, p_pay_agorot int default null
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare n nights%rowtype; pid uuid;
begin
  n := _lock_night(p_night_id);
  select t.player_id into pid from participant_tokens t
   where t.night_id = p_night_id and t.token_hash = _hash(p_participant_token);
  if pid is null then raise exception 'forbidden'; end if;
  return _leave(n, pid, p_chips, p_pay_from, p_pay_to, p_pay_agorot);
end $$;

-- Admin: any player.
create function stand_up_player(
  p_host_token text, p_night_id uuid, p_player_id uuid, p_chips int,
  p_pay_from uuid default null, p_pay_to uuid default null, p_pay_agorot int default null
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  return _leave(_lock_night(p_night_id), p_player_id, p_chips, p_pay_from, p_pay_to, p_pay_agorot);
end $$;

-- Admin: undoes a leave with its payment. The player sits again, in the same seat if it is still free,
-- unless they already came back or left once more since.
create function cancel_leave(p_host_token text, p_cash_out_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare c cash_outs%rowtype; v_seat int;
begin
  select * into c from cash_outs where id = p_cash_out_id;
  if not found then raise exception 'not_found'; end if;
  perform _assert_host(_night_group(c.night_id), p_host_token);
  perform _lock_night(c.night_id);
  delete from cash_outs where id = c.id;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from cash_outs where night_id = c.night_id and player_id = c.player_id and created_at > c.created_at)
    or not exists (select 1 from night_players where night_id = c.night_id and player_id = c.player_id and left_at is not null)
  then
    return;
  end if;
  if c.seat_index is not null then
    select s into v_seat from generate_series(0, 8) s
     where not exists (select 1 from night_players where night_id = c.night_id and seat_index = s)
     order by s <> c.seat_index, s limit 1;
    if v_seat is null then raise exception 'table_full'; end if;
  end if;
  update night_players set seat_index = v_seat, left_at = null where night_id = c.night_id and player_id = c.player_id;
end $$;

-- Existing RPCs, same signatures -----------------------------------------------------

create or replace function add_buy_in(p_host_token text, p_night_id uuid, p_player_id uuid, p_agorot int) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  perform _assert_seated(p_night_id, p_player_id);
  insert into buy_ins (night_id, player_id, agorot) values (p_night_id, p_player_id, p_agorot);
end $$;

create or replace function set_count(p_host_token text, p_night_id uuid, p_player_id uuid, p_chips int) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  perform _assert_seated(p_night_id, p_player_id);
  insert into counts (night_id, player_id, chips) values (p_night_id, p_player_id, p_chips)
  on conflict (night_id, player_id) do update set chips = excluded.chips;
end $$;

create or replace function self_buy_in(p_participant_token text, p_night_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare n nights%rowtype; pid uuid;
begin
  n := _lock_night(p_night_id);
  -- Looked up after the lock, so a player removed a moment ago can't buy in.
  select t.player_id into pid from participant_tokens t
   where t.night_id = p_night_id and t.token_hash = _hash(p_participant_token);
  if pid is null then raise exception 'forbidden'; end if;
  if n.status <> 'open' then raise exception 'not_open'; end if;
  perform _assert_seated(p_night_id, pid);
  insert into buy_ins (night_id, player_id, agorot) values (p_night_id, pid, n.default_buyin_agorot);
end $$;

-- Someone who left comes back the same way, and this phone gets their seat.
create or replace function seat_self(p_invite_code text, p_night_id uuid, p_seat_index int, p_name text)
returns table (player_id uuid, participant_token text)
language plpgsql security definer set search_path = public, extensions as $$
declare
  n nights%rowtype;
  pid uuid;
  tok text := encode(gen_random_bytes(32), 'hex');
begin
  if p_invite_code is null or not exists (
    select 1 from night_invites i where i.night_id = p_night_id and i.code = p_invite_code
  ) then
    raise exception 'forbidden';
  end if;
  n := _lock_night(p_night_id);
  if n.status <> 'open' then raise exception 'not_open'; end if;
  pid := _seat(p_night_id, p_seat_index, p_name);
  insert into participant_tokens (night_id, player_id, token_hash) values (p_night_id, pid, _hash(tok))
  on conflict on constraint participant_tokens_pkey do update set token_hash = excluded.token_hash;
  return query select pid, tok;
end $$;

create or replace function undo_buy_in(p_host_token text, p_buy_in_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare b buy_ins%rowtype;
begin
  select * into b from buy_ins where id = p_buy_in_id;
  if not found then raise exception 'not_found'; end if;
  perform _assert_host(_night_group(b.night_id), p_host_token);
  perform _lock_night(b.night_id);
  delete from buy_ins where id = p_buy_in_id;
  if not found then raise exception 'not_found'; end if;
  perform _assert_seated(b.night_id, b.player_id);
  perform _assert_chips(b.night_id);
  -- Whoever is part of a leave or a payment has at least one buy-in, so the settlement knows them.
  if not exists (select 1 from buy_ins where night_id = b.night_id and player_id = b.player_id) and exists (
    select 1 from cash_outs where night_id = b.night_id and b.player_id in (player_id, pay_from, pay_to)
  ) then
    raise exception 'has_history';
  end if;
end $$;

create or replace function remove_player_from_night(p_host_token text, p_night_id uuid, p_player_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  perform _lock_night(p_night_id);
  perform _assert_member(p_night_id, p_player_id);
  if exists (select 1 from cash_outs where night_id = p_night_id and p_player_id in (player_id, pay_from, pay_to)) then
    raise exception 'has_history';
  end if;
  delete from buy_ins where night_id = p_night_id and player_id = p_player_id;
  delete from counts where night_id = p_night_id and player_id = p_player_id;
  delete from night_players where night_id = p_night_id and player_id = p_player_id;
  perform _assert_chips(p_night_id);
end $$;

create or replace function update_night_settings(
  p_host_token text, p_night_id uuid, p_ratio int, p_default_buyin_agorot int, p_ends_at timestamptz
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare n nights%rowtype;
begin
  perform _assert_host(_night_group(p_night_id), p_host_token);
  n := _lock_night(p_night_id);
  if p_ratio is null or p_ratio not in (5, 10, 20, 100) then raise exception 'bad_ratio'; end if;
  if p_default_buyin_agorot is null or p_default_buyin_agorot <= 0 then raise exception 'bad_amount'; end if;
  -- It would change the result of whoever already left.
  if p_ratio <> n.ratio and exists (select 1 from cash_outs where night_id = p_night_id) then
    raise exception 'ratio_locked';
  end if;
  update nights set ratio = p_ratio, default_buyin_agorot = p_default_buyin_agorot, ends_at = p_ends_at
   where id = p_night_id;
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
    select coalesce((select sum(chips) from counts where night_id = p_night_id), 0)
         + coalesce((select sum(chips) from cash_outs where night_id = p_night_id), 0) into v_chips;
    if v_chips * 100 <> v_bought * n.ratio then raise exception 'unbalanced'; end if;
  end if;
  update nights set status = p_status where id = p_night_id;
end $$;

revoke all on function
  _chips_on_table(uuid), _assert_seated(uuid, uuid), _assert_chips(uuid), _leave(nights, uuid, int, uuid, uuid, int)
from public, anon, authenticated;
revoke all on function
  leave_self(text, uuid, int, uuid, uuid, int), stand_up_player(text, uuid, uuid, int, uuid, uuid, int), cancel_leave(text, uuid)
from public;
grant execute on function
  leave_self(text, uuid, int, uuid, uuid, int), stand_up_player(text, uuid, uuid, int, uuid, uuid, int), cancel_leave(text, uuid)
to anon, authenticated;
