drop index public.matches_nevobo_season_unique_idx;

alter table public.matches
  add constraint matches_nevobo_season_unique
  unique (season_id, nevobo_match_id);

create table private.sync_authorization (
  singleton boolean primary key default true check (singleton),
  token_hash text not null,
  updated_at timestamptz not null default now()
);

create or replace function public.is_valid_sync_token(candidate_hash text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select authz.token_hash = candidate_hash
      from private.sync_authorization authz
      where authz.singleton
    ),
    false
  );
$$;

create or replace function public.try_acquire_sync_lock(
  target_lock_key text,
  target_locked_by text,
  ttl_seconds integer default 600
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected integer;
begin
  if nullif(trim(target_lock_key), '') is null or ttl_seconds not between 30 and 3600 then
    raise exception 'INVALID_SYNC_LOCK' using errcode = '22023';
  end if;

  insert into private.sync_locks (lock_key, locked_at, locked_by)
  values (target_lock_key, now(), nullif(target_locked_by, ''))
  on conflict (lock_key) do update
  set locked_at = excluded.locked_at,
      locked_by = excluded.locked_by
  where private.sync_locks.locked_at < now() - make_interval(secs => ttl_seconds);

  get diagnostics affected = row_count;
  return affected = 1;
end;
$$;

create or replace function public.release_sync_lock(
  target_lock_key text,
  target_locked_by text
)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.sync_locks
  where lock_key = target_lock_key
    and (target_locked_by is null or locked_by = target_locked_by);
$$;

revoke all on function public.is_valid_sync_token(text) from public, anon, authenticated;
revoke all on function public.try_acquire_sync_lock(text, text, integer) from public, anon, authenticated;
revoke all on function public.release_sync_lock(text, text) from public, anon, authenticated;

grant execute on function public.is_valid_sync_token(text) to service_role;
grant execute on function public.try_acquire_sync_lock(text, text, integer) to service_role;
grant execute on function public.release_sync_lock(text, text) to service_role;
