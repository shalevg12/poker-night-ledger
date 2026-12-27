-- Run after all migrations: psql -v ON_ERROR_STOP=1 -f supabase/tests/system_admin_test.sql
begin;

create function pg_temp.fails(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm like p_error then return; end if;
    raise exception 'expected %, got % for: %', p_error, sqlerrm, p_sql;
  end;
  raise exception 'expected %, but succeeded: %', p_error, p_sql;
end $$;

delete from admin_code where true;
create temp table ctx as select g.*, null::uuid as night_id from create_group('חבורה', '{}') g;
update ctx set night_id = create_night(host_token, group_id, 'ערב', 10, 5000, null, '{}');
grant all on ctx to anon;

set local role anon;
do $$ begin
  assert claim_admin('123456') is null, 'no code set, no way in';
  perform pg_temp.fails($q$select set_admin_code('111111')$q$, 'permission denied%');
  perform pg_temp.fails($q$select _is_admin('x')$q$, 'permission denied%');
  perform pg_temp.fails('select * from admin_code', 'permission denied%');
  perform pg_temp.fails('select * from admin_tokens', 'permission denied%');
end $$;
reset role;

select pg_temp.fails($q$select set_admin_code('12')$q$, 'bad_code');
select set_admin_code('123456');
do $$ begin assert (select code_hash not like '%123456%' from admin_code), 'code is hashed'; end $$;

set local role anon;
do $$ declare c ctx%rowtype; adm text; pid uuid; n2 uuid; begin
  select * into c from ctx;
  assert claim_admin('000000') is null, 'wrong code';
  assert claim_admin(null) is null, 'null code';
  adm := claim_admin('123456');
  assert length(adm) = 64, 'token';

  -- works on a group it doesn't host, and the host keeps working
  perform rename_night(adm, c.night_id, 'שם חדש');
  assert (select name from nights where id = c.night_id) = 'שם חדש', 'admin edits';
  pid := seat_player(adm, c.night_id, 0, 'דני');
  perform rename_night(c.host_token, c.night_id, 'ערב');
  perform pg_temp.fails(format('select rename_night(%L, %L, %L)', 'bad', c.night_id, 'x'), 'forbidden');
  perform pg_temp.fails(format('select rename_night(null, %L, %L)', c.night_id, 'x'), 'forbidden');

  -- closing: an empty night directly
  n2 := create_night(adm, c.group_id, 'ריק', 10, 5000, null, '{}');
  perform set_night_status(adm, n2, 'closed');

  -- deleting: admin only, any status, with everything in it
  perform pg_temp.fails(format('select delete_night(%L, %L)', c.host_token, c.night_id), 'forbidden');
  perform pg_temp.fails(format('select delete_night(null, %L)', c.night_id), 'forbidden');
  perform delete_night(adm, c.night_id);
  assert not exists (select 1 from nights where id = c.night_id), 'deleted';
  assert not exists (select 1 from buy_ins where night_id = c.night_id), 'buy-ins deleted';
  assert exists (select 1 from players where id = pid), 'the player stays on the roster';
  perform delete_night(adm, n2);
  perform pg_temp.fails(format('select delete_night(%L, %L)', adm, n2), 'not_found');

  -- lockout: 10 wrong codes block even the right one; whoever is in stays in
  for i in 1..10 loop assert claim_admin('999999') is null, 'wrong'; end loop;
  assert claim_admin('123456') is null, 'locked out';
  perform create_night(adm, c.group_id, 'עוד', 10, 5000, null, '{}');
end $$;
reset role;

update admin_code set last_failure = now() - interval '16 minutes' where true;
do $$ declare c ctx%rowtype; adm text; begin
  select * into c from ctx;
  adm := claim_admin('123456');
  assert adm is not null, 'lock expires';
  perform set_admin_code('654321');
  perform pg_temp.fails(format('select create_night(%L, %L, %L, 10, 5000, null, %L)', adm, c.group_id, 'x', '{}'), 'forbidden');
  assert claim_admin('123456') is null and claim_admin('654321') is not null, 'new code';
end $$;

select 'ALL PASSED' as result;
rollback;
