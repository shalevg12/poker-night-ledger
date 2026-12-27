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
