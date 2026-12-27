-- Run after all migrations: psql -v ON_ERROR_STOP=1 -f supabase/tests/leave_table_test.sql
begin;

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

create temp table ctx as select * from create_group('חבורה', '{}');
grant all on ctx to anon;
set local role anon;

do $$ declare
  h text; g uuid; n uuid; inv text; a uuid; b uuid; c uuid; tok text; tok2 text; co uuid; co2 uuid; x uuid;
begin
  select host_token, group_id into h, g from ctx;
  n := create_night(h, g, 'ערב', 10, 5000, null, '{}');
  inv := get_invite_code(h, n);
  select player_id, participant_token into a, tok from seat_self(inv, n, 3, 'רון');
  b := seat_player(h, n, 0, 'שלו');
  c := seat_player(h, n, 1, 'אבי');
  perform self_buy_in(tok, n); -- רון 100, שלו 50, אבי 50 = 2,000 chips

  -- who may, and with what
  perform pg_temp.fails(format('select leave_self(%L, %L, 300)', 'bad', n), 'forbidden');
  perform pg_temp.fails(format('select leave_self(null, %L, 300)', n), 'forbidden');
  perform pg_temp.fails(format('select stand_up_player(%L, %L, %L, 300)', tok, n, b), 'forbidden');
  perform pg_temp.fails(format('select leave_self(%L, %L, 2001)', tok, n), 'bad_chips');
  perform pg_temp.fails(format('select leave_self(%L, %L, -1)', tok, n), 'bad_chips');
  perform pg_temp.fails(format('select leave_self(%L, %L, null)', tok, n), 'bad_chips');
  -- lost 70: may only have paid, up to 70, to another player here
  perform pg_temp.fails(format('select leave_self(%L, %L, 300, %L, %L, 7001)', tok, n, a, b), 'bad_payment');
  perform pg_temp.fails(format('select leave_self(%L, %L, 300, %L, %L, 0)', tok, n, a, b), 'bad_payment');
  perform pg_temp.fails(format('select leave_self(%L, %L, 300, %L, %L, 4000)', tok, n, b, a), 'bad_payment');
  perform pg_temp.fails(format('select leave_self(%L, %L, 300, %L, %L, 4000)', tok, n, a, a), 'bad_payment');
  perform pg_temp.fails(format('select leave_self(%L, %L, 300, %L, %L, 4000)', tok, n, b, c), 'bad_payment');
  perform pg_temp.fails(format('select leave_self(%L, %L, 300, %L, %L, 4000)', tok, n, a, gen_random_uuid()), 'bad_payment');
  perform pg_temp.fails(format('select leave_self(%L, %L, 300, %L, null, 4000)', tok, n, a), 'bad_payment');
  perform pg_temp.fails(format('select leave_self(%L, %L, 1000, %L, %L, 1)', tok, n, a, b), 'bad_payment'); -- even
  perform pg_temp.fails(format('select leave_self(%L, %L, 1500, %L, %L, 4000)', tok, n, a, b), 'bad_payment'); -- won

  -- takes effect at once: seat free, buy-ins kept
  co := leave_self(tok, n, 300, a, b, 4000);
  assert (select seat_index is null and left_at is not null from night_players where night_id = n and player_id = a), 'left';
  assert (select sum(agorot) from buy_ins where night_id = n and player_id = a) = 10000, 'buy-ins kept';
  perform pg_temp.fails(format('select leave_self(%L, %L, 0)', tok, n), 'not_seated');
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', tok, n), 'not_seated');
  perform pg_temp.fails(format('select add_buy_in(%L, %L, %L, 5000)', h, n, a), 'not_seated');
  perform pg_temp.fails(format('select set_count(%L, %L, %L, 5)', h, n, a), 'not_seated');
  select id into x from buy_ins where night_id = n and player_id = a limit 1;
  perform pg_temp.fails(format('select undo_buy_in(%L, %L)', h, x), 'not_seated');
  -- both sides of the payment are kept
  perform pg_temp.fails(format('select remove_player_from_night(%L, %L, %L)', h, n, a), 'has_history');
  perform pg_temp.fails(format('select remove_player_from_night(%L, %L, %L)', h, n, b), 'has_history');
  select id into x from buy_ins where night_id = n and player_id = b;
  perform pg_temp.fails(format('select undo_buy_in(%L, %L)', h, x), 'has_history');
  -- settings: everything but the ratio
  perform pg_temp.fails(format('select update_night_settings(%L, %L, 20, 5000, null)', h, n), 'ratio_locked');
  perform update_night_settings(h, n, 10, 5000, null);

  -- cancelling: admin only; the same seat, or another when it was taken
  perform pg_temp.fails(format('select cancel_leave(%L, %L)', tok, co), 'forbidden');
  perform cancel_leave(h, co);
  assert (select seat_index = 3 and left_at is null from night_players where night_id = n and player_id = a), 'same seat';
  assert not exists (select 1 from cash_outs where night_id = n), 'leave and payment gone';
  perform pg_temp.fails(format('select cancel_leave(%L, %L)', h, co), 'not_found');
  co := stand_up_player(h, n, a, 300);
  x := seat_player(h, n, 3, 'דני');
  perform cancel_leave(h, co);
  assert (select seat_index = 2 from night_players where night_id = n and player_id = a), 'first free seat';
  perform remove_player_from_night(h, n, x);

  -- chips that left with someone keep the buy-ins they came from
  co := stand_up_player(h, n, a, 1800);
  perform pg_temp.fails(format('select remove_player_from_night(%L, %L, %L)', h, n, c), 'chips_left');
  select id into x from buy_ins where night_id = n and player_id = c;
  perform pg_temp.fails(format('select undo_buy_in(%L, %L)', h, x), 'chips_left');
  perform cancel_leave(h, co);

  -- comes back on the same name: new buy-in, earlier leave kept, and only the new token works
  co := leave_self(tok, n, 300, a, b, 7000);
  select player_id, participant_token into x, tok2 from seat_self(inv, n, 5, 'רון');
  assert x = a, 'same person';
  assert (select sum(agorot) from buy_ins where night_id = n and player_id = a) = 15000, 'new buy-in';
  assert (select chips from cash_outs where id = co) = 300, 'earlier leave kept';
  perform pg_temp.fails(format('select self_buy_in(%L, %L)', tok, n), 'forbidden');
  perform pg_temp.fails(format('select * from seat_self(%L, %L, 6, %L)', inv, n, 'רון'), 'name_taken');
  -- second leave: 300 + 900 chips - 150 + 70 already paid = 40 to receive
  perform pg_temp.fails(format('select leave_self(%L, %L, 900, %L, %L, 4001)', tok2, n, b, a), 'bad_payment');
  co2 := leave_self(tok2, n, 900, b, a, 1000);
  -- cancelling the earlier one doesn't seat them
  perform cancel_leave(h, co);
  assert (select left_at is not null from night_players where night_id = n and player_id = a), 'still away';
  perform cancel_leave(h, co2);
  assert (select seat_index = 5 from night_players where night_id = n and player_id = a), 'back';

  -- a full table has no room to cancel into
  co := stand_up_player(h, n, a, 0);
  for i in 2..8 loop perform seat_player(h, n, i, 'אורח ' || i); end loop;
  perform pg_temp.fails(format('select cancel_leave(%L, %L)', h, co), 'table_full');

  -- count: only those at the table, plus what left (12 buy-ins of 500 = 6,000 chips)
  perform set_night_status(h, n, 'counting');
  perform pg_temp.fails(format('select stand_up_player(%L, %L, %L, 0)', h, n, b), 'not_open');
  perform set_count(h, n, b, 5999);
  perform pg_temp.fails(format('select set_night_status(%L, %L, %L)', h, n, 'closed'), 'unbalanced');
  -- reopened: leaving drops the count of whoever leaves
  perform set_night_status(h, n, 'open');
  perform stand_up_player(h, n, b, 6000);
  assert not exists (select 1 from counts where night_id = n), 'count dropped';
  perform set_night_status(h, n, 'closed');
  perform pg_temp.fails(format('select cancel_leave(%L, %L)', h, co), 'closed');
  perform pg_temp.fails(format('select stand_up_player(%L, %L, %L, 0)', h, n, c), 'closed');
end $$;

do $$ declare q text;
begin
  foreach q in array array[
    'delete from cash_outs', 'update cash_outs set chips = 0', 'select _chips_on_table(gen_random_uuid())',
    'select _assert_seated(gen_random_uuid(), gen_random_uuid())', 'select _assert_chips(gen_random_uuid())',
    'select _leave(null::nights, null, 0, null, null, null)'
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
