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
