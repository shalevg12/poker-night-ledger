-- Run after both migrations: psql -v ON_ERROR_STOP=1 -f supabase/tests/rpc_test.sql
begin;
create temp table ctx as
  select * from create_group('חבורה', array['שלו','דני','אבי','יוסי']);
grant all on ctx to anon;

do $$ declare
  g uuid; tok text; code text; pid uuid[]; nid uuid; t2 text; ok boolean;
begin
  select group_id, host_token, recovery_code into g, tok, code from ctx;
  select array_agg(id) into pid from players where group_id = g;
  nid := create_night(tok, g, 'ערב', 10, 5000, null, pid);

  -- wrong token rejected
  begin perform add_buy_in('bad', nid, pid[1], 5000); raise exception 'should fail';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;

  -- two buy-ins both persist (append-only)
  perform add_buy_in(tok, nid, pid[1], 5000);
  perform add_buy_in(tok, nid, pid[1], 5000);
  assert (select count(*) from buy_ins where night_id = nid) = 2, 'both buy-ins stored';

  -- unbalanced close rejected
  perform set_count(tok, nid, pid[1], 1500);
  begin perform set_night_status(tok, nid, 'closed'); raise exception 'should fail';
  exception when others then if sqlerrm <> 'unbalanced' then raise; end if; end;
  perform set_count(tok, nid, pid[1], 1000);
  perform set_night_status(tok, nid, 'closed');

  -- closed night is read-only
  begin perform add_buy_in(tok, nid, pid[1], 5000); raise exception 'should fail';
  exception when others then if sqlerrm <> 'closed' then raise; end if; end;

  -- recovery code reclaims host; old token dies
  t2 := claim_host(g, code);
  perform add_player(t2, g, 'חדש');
  begin perform add_player(tok, g, 'x'); raise exception 'should fail';
  exception when others then if sqlerrm <> 'forbidden' then raise; end if; end;
  -- bad codes return null (no exception, so the failure counter persists) and lock out after 10
  for i in 1..10 loop assert claim_host(g, '999999x') is null, 'bad code returns null'; end loop;
  assert (select recovery_failures from groups where id = g) = 10, 'failures persisted';
  -- correct code is refused while locked
  assert claim_host(g, (select recovery_code from ctx)) is null, 'locked';
  -- lock expires after 15 minutes
  update groups set recovery_last_failure = now() - interval '16 minutes' where id = g;
  assert claim_host(g, (select recovery_code from ctx)) is not null, 'unlocked after window';
end $$;

-- anon can read but not write, and cannot see token hashes
set local role anon;
select count(*) from nights;
do $$ begin
  begin insert into buy_ins(night_id, player_id, agorot) values (gen_random_uuid(), gen_random_uuid(), 1);
    raise exception 'anon insert allowed';
  exception when insufficient_privilege then null; end;
  begin perform host_token_hash from groups; raise exception 'hash readable';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'ALL PASSED';
