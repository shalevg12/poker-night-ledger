-- Run after all migrations: psql -v ON_ERROR_STOP=1 -f supabase/tests/table_first_test.sql
begin;

-- Runs p_sql and asserts it fails with exactly p_error.
create function pg_temp.fails(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_error then return; end if;
    raise exception 'expected %, got % for: %', p_error, sqlerrm, p_sql;
  end;
  raise exception 'expected %, but succeeded: %', p_error, p_sql;
end $$;

create temp table ctx as
  select g.*, null::uuid as night_id, null::text as invite, null::uuid as self_id, null::text as self_token
  from create_group('חבורה', '{}') g;
update ctx set night_id = create_night(host_token, group_id, 'ערב', 10, 5000, null, '{}');
grant all on ctx to anon;

-- Everything below runs as anon, exactly like the app.
set local role anon;

do $$ declare
  c ctx%rowtype; dani uuid; avi uuid; me uuid; tok text; other text; b uuid;
begin
  select * into c from ctx;

  -- invite code: admin only, stable
  perform pg_temp.fails(format('select get_invite_code(%L, %L)', 'bad', c.night_id), 'forbidden');
  c.invite := get_invite_code(c.host_token, c.night_id);
  assert length(c.invite) >= 16, 'invite code is not guessable';
  assert c.invite = get_invite_code(c.host_token, c.night_id), 'invite code is stable';
  assert position(c.host_token in c.invite) = 0, 'invite never contains the host token';

  -- admin seats a player: seat, trimmed name and default buy-in in one call
  dani := seat_player(c.host_token, c.night_id, 0, '  דני ');
  assert (select name from players where id = dani) = 'דני', 'name trimmed';
  assert (select seat_index from night_players where night_id = c.night_id and player_id = dani) = 0, 'seated';
  assert (select joined_at from night_players where night_id = c.night_id and player_id = dani) is not null, 'join time';
  assert (select sum(agorot) from buy_ins where player_id = dani) = 5000, 'default buy-in recorded';

  -- seat rules
  perform pg_temp.fails(format('select seat_player(%L, %L, 1, %L)', 'bad', c.night_id, 'x'), 'forbidden');
  perform pg_temp.fails(format('select seat_player(%L, %L, 0, %L)', c.host_token, c.night_id, 'אבי'), 'seat_taken');
  perform pg_temp.fails(format('select seat_player(%L, %L, 9, %L)', c.host_token, c.night_id, 'אבי'), 'bad_seat');
  perform pg_temp.fails(format('select seat_player(%L, %L, -1, %L)', c.host_token, c.night_id, 'אבי'), 'bad_seat');
  perform pg_temp.fails(format('select seat_player(%L, %L, null, %L)', c.host_token, c.night_id, 'אבי'), 'bad_seat');
  perform pg_temp.fails(format('select seat_player(%L, %L, 1, %L)', c.host_token, c.night_id, '   '), 'bad_name');
  perform pg_temp.fails(format('select seat_player(%L, %L, 1, %L)', c.host_token, c.night_id, repeat('א', 41)), 'bad_name');
  perform pg_temp.fails(format('select seat_player(%L, %L, 1, %L)', c.host_token, c.night_id, 'דני'), 'name_taken');
  -- invisible marks and odd spaces don't make a different name
  perform pg_temp.fails(format('select seat_player(%L, %L, 1, %L)', c.host_token, c.night_id, U&'דני\200F'), 'name_taken');
  perform pg_temp.fails(format('select seat_player(%L, %L, 1, %L)', c.host_token, c.night_id, U&'\00A0דני'), 'name_taken');
  perform pg_temp.fails(format('select seat_player(%L, %L, 1, %L)', c.host_token, c.night_id, U&'\200F\000A'), 'bad_name');
  avi := seat_player(c.host_token, c.night_id, 8, 'אבי');

  -- participant seats themselves with the invite code
  perform pg_temp.fails(format('select * from seat_self(%L, %L, 1, %L)', 'bad', c.night_id, 'יוסי'), 'forbidden');
  perform pg_temp.fails(format('select * from seat_self(null, %L, 1, %L)', c.night_id, 'יוסי'), 'forbidden');
  select player_id, participant_token into me, tok from seat_self(c.invite, c.night_id, 1, 'יוסי');
  assert (select sum(agorot) from buy_ins where player_id = me) = 5000, 'self seat records default buy-in';
  perform pg_temp.fails(format('select * from seat_self(%L, %L, 1, %L)', c.invite, c.night_id, 'רון'), 'seat_taken');
  select participant_token into other from seat_self(c.invite, c.night_id, 2, 'רון');
  assert other <> tok, 'each participant has their own token';

  -- self re-buy: own seat, default amount only; no other token works
  perform self_buy_in(tok, c.night_id);
  assert (select array_agg(agorot) from buy_ins where player_id = me) = array[5000, 5000], 'self re-buy';
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', 'bad', c.night_id), 'forbidden');
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', c.invite, c.night_id), 'forbidden');
  perform pg_temp.fails(format('select self_buy_in(null, %L)', c.night_id), 'forbidden');

  -- participant and invite tokens carry no admin rights
  perform pg_temp.fails(format('select add_buy_in(%L, %L, %L, 5000)', tok, c.night_id, me), 'forbidden');
  perform pg_temp.fails(format('select rename_night(%L, %L, %L)', tok, c.night_id, 'x'), 'forbidden');
  perform pg_temp.fails(format('select rename_night(%L, %L, %L)', c.invite, c.night_id, 'x'), 'forbidden');
  perform pg_temp.fails(format('select update_night_settings(%L, %L, 10, 5000, null)', tok, c.night_id), 'forbidden');
  perform pg_temp.fails(format('select rename_player(%L, %L, %L)', tok, me, 'x'), 'forbidden');
  perform pg_temp.fails(format('select remove_player_from_night(%L, %L, %L)', tok, c.night_id, me), 'forbidden');
  select id into b from buy_ins where player_id = me limit 1;
  perform pg_temp.fails(format('select undo_buy_in(%L, %L)', tok, b), 'forbidden');

  -- rename night and settings
  perform rename_night(c.host_token, c.night_id, ' ליל האסים ');
  assert (select name from nights where id = c.night_id) = 'ליל האסים', 'night renamed';
  perform pg_temp.fails(format('select rename_night(%L, %L, %L)', c.host_token, c.night_id, ''), 'bad_name');
  perform update_night_settings(c.host_token, c.night_id, 20, 10000, '2030-01-01T00:00:00Z');
  assert (select (ratio, default_buyin_agorot, ends_at) = (20, 10000, '2030-01-01T00:00:00Z'::timestamptz)
          from nights where id = c.night_id), 'settings updated';
  perform self_buy_in(tok, c.night_id);
  assert exists (select 1 from buy_ins where player_id = me and agorot = 10000), 're-buy follows the new default';
  perform pg_temp.fails(format('select update_night_settings(%L, %L, 7, 5000, null)', c.host_token, c.night_id), 'bad_ratio');
  perform pg_temp.fails(format('select update_night_settings(%L, %L, 10, 0, null)', c.host_token, c.night_id), 'bad_amount');
  perform update_night_settings(c.host_token, c.night_id, 10, 5000, null);

  -- undo exactly one buy-in
  select id into b from buy_ins where player_id = me and agorot = 10000;
  perform undo_buy_in(c.host_token, b);
  assert (select sum(agorot) from buy_ins where player_id = me) = 10000, 'one buy-in undone';
  perform pg_temp.fails(format('select undo_buy_in(%L, %L)', c.host_token, b), 'not_found');

  -- rename player
  perform rename_player(c.host_token, avi, 'אבי כהן');
  assert (select name from players where id = avi) = 'אבי כהן', 'player renamed';
  perform pg_temp.fails(format('select rename_player(%L, %L, %L)', c.host_token, avi, 'דני'), 'name_taken');
  perform rename_player(c.host_token, avi, 'אבי כהן'); -- own name is not a conflict

  -- remove: frees the seat, clears this night's money, kills the token
  perform set_count(c.host_token, c.night_id, me, 10);
  perform remove_player_from_night(c.host_token, c.night_id, me);
  assert not exists (select 1 from night_players where player_id = me), 'seat freed';
  assert not exists (select 1 from buy_ins where player_id = me), 'buy-ins removed';
  assert not exists (select 1 from counts where player_id = me), 'count removed';
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', tok, c.night_id), 'forbidden');
  perform pg_temp.fails(format('select remove_player_from_night(%L, %L, %L)', c.host_token, c.night_id, me), 'not_in_night');

  perform pg_temp.fails(format('select add_buy_in(%L, %L, %L, 5000)', c.host_token, c.night_id, me), 'not_in_night');
  perform pg_temp.fails(format('select set_count(%L, %L, %L, 5)', c.host_token, c.night_id, me), 'not_in_night');
  -- a name on the group's roster can't be duplicated, even when that person isn't seated
  perform pg_temp.fails(format('select rename_player(%L, %L, %L)', c.host_token, avi, 'יוסי'), 'name_taken');

  -- the same name comes back as the same person, so standings stay in one row
  select player_id, participant_token into c.self_id, c.self_token from seat_self(c.invite, c.night_id, 1, 'יוסי');
  assert c.self_id = me, 'roster player reused';
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', tok, c.night_id), 'forbidden');

  update ctx set invite = c.invite, self_id = c.self_id, self_token = c.self_token;
end $$;

-- a token from one night is useless in another, and so is an invite
do $$ declare c ctx%rowtype; n2 uuid;
begin
  select * into c from ctx;
  n2 := create_night(c.host_token, c.group_id, 'ערב 2', 10, 5000, null, array[c.self_id]);
  assert (select seat_index from night_players where night_id = n2 and player_id = c.self_id) = 0, 'create_night assigns seats';
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', c.self_token, n2), 'forbidden');
  perform get_invite_code(c.host_token, n2);
  perform pg_temp.fails(format('select * from seat_self(%L, %L, 3, %L)', c.invite, n2, 'זר'), 'forbidden');
end $$;

-- counting: participants are frozen, the admin can still correct. closed: read-only.
do $$ declare c ctx%rowtype; b uuid; p uuid; total int;
begin
  select * into c from ctx;
  perform set_night_status(c.host_token, c.night_id, 'counting');
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', c.self_token, c.night_id), 'not_open');
  perform pg_temp.fails(format('select * from seat_self(%L, %L, 5, %L)', c.invite, c.night_id, 'חדש'), 'not_open');
  p := seat_player(c.host_token, c.night_id, 5, 'מאחר');
  select id into b from buy_ins where player_id = p;
  perform undo_buy_in(c.host_token, b);

  select sum(agorot) / 10 into total from buy_ins where night_id = c.night_id;
  perform set_count(c.host_token, c.night_id, c.self_id, total);
  perform set_night_status(c.host_token, c.night_id, 'closed');
  select id into b from buy_ins where night_id = c.night_id limit 1;
  perform pg_temp.fails(format('select seat_player(%L, %L, 6, %L)', c.host_token, c.night_id, 'x'), 'closed');
  perform pg_temp.fails(format('select seat_self(%L, %L, 6, %L)', c.invite, c.night_id, 'x'), 'closed');
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', c.self_token, c.night_id), 'closed');
  perform pg_temp.fails(format('select undo_buy_in(%L, %L)', c.host_token, b), 'closed');
  perform pg_temp.fails(format('select remove_player_from_night(%L, %L, %L)', c.host_token, c.night_id, p), 'closed');
  perform pg_temp.fails(format('select rename_night(%L, %L, %L)', c.host_token, c.night_id, 'x'), 'closed');
  perform pg_temp.fails(format('select update_night_settings(%L, %L, 10, 5000, null)', c.host_token, c.night_id), 'closed');
end $$;

-- secrets are unreadable and helpers are not callable by anon
do $$ declare q text;
begin
  foreach q in array array[
    'select * from participant_tokens', 'select * from night_invites',
    'insert into night_invites values (gen_random_uuid(), ''x'')',
    'delete from buy_ins', 'update night_players set seat_index = 3',
    'select _lock_night(gen_random_uuid())', 'select _seat(gen_random_uuid(), 0, ''x'')',
    'select _clean_name(''x'')'
  ] loop
    begin
      execute q;
    exception when insufficient_privilege then continue;
    end;
    raise exception 'anon was allowed: %', q;
  end loop;
end $$;
rollback;
select 'ALL PASSED';
