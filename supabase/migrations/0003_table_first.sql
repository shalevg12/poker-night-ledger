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
