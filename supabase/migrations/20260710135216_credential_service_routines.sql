create or replace function public.get_team_secret_state(target_team_id uuid)
returns table (secret_hash text, failed_attempts integer, locked_until timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select secret.access_code_hash, secret.failed_attempts, secret.locked_until
  from private.team_secrets secret
  where secret.team_id = target_team_id;
$$;

create or replace function public.record_team_secret_attempt(
  target_team_id uuid,
  succeeded boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempts integer;
  current_lock timestamptz;
  next_attempts integer;
begin
  select secret.failed_attempts, secret.locked_until
  into current_attempts, current_lock
  from private.team_secrets secret
  where secret.team_id = target_team_id
  for update;

  if not found then
    raise exception 'TEAM_SECRET_NOT_FOUND' using errcode = 'P0002';
  end if;

  if succeeded then
    update private.team_secrets
    set failed_attempts = 0, locked_until = null, updated_at = now()
    where team_id = target_team_id;
    return;
  end if;

  next_attempts := case
    when current_lock is not null and current_lock <= now() then 1
    else current_attempts + 1
  end;

  update private.team_secrets
  set failed_attempts = case when next_attempts >= 5 then 0 else next_attempts end,
      locked_until = case when next_attempts >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
  where team_id = target_team_id;
end;
$$;

create or replace function public.set_team_secret_hash(
  target_team_id uuid,
  new_secret_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new_secret_hash !~ '^pbkdf2-sha256\$[0-9]+\$[^$]+\$[^$]+$' then
    raise exception 'INVALID_SECRET_HASH' using errcode = '22023';
  end if;

  insert into private.team_secrets (
    team_id,
    access_code_hash,
    failed_attempts,
    locked_until,
    updated_at
  ) values (target_team_id, new_secret_hash, 0, null, now())
  on conflict (team_id) do update
  set access_code_hash = excluded.access_code_hash,
      failed_attempts = 0,
      locked_until = null,
      updated_at = now();
end;
$$;

create or replace function public.get_admin_secret_state()
returns table (secret_hash text, failed_attempts integer, locked_until timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select secret.pin_hash, secret.failed_attempts, secret.locked_until
  from private.admin_secret secret
  where secret.singleton;
$$;

create or replace function public.record_admin_secret_attempt(succeeded boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempts integer;
  current_lock timestamptz;
  next_attempts integer;
begin
  select secret.failed_attempts, secret.locked_until
  into current_attempts, current_lock
  from private.admin_secret secret
  where secret.singleton
  for update;

  if not found then
    raise exception 'ADMIN_SECRET_NOT_FOUND' using errcode = 'P0002';
  end if;

  if succeeded then
    update private.admin_secret
    set failed_attempts = 0, locked_until = null, updated_at = now()
    where singleton;
    return;
  end if;

  next_attempts := case
    when current_lock is not null and current_lock <= now() then 1
    else current_attempts + 1
  end;

  update private.admin_secret
  set failed_attempts = case when next_attempts >= 5 then 0 else next_attempts end,
      locked_until = case when next_attempts >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
  where singleton;
end;
$$;

create or replace function public.set_admin_secret_hash(new_secret_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new_secret_hash !~ '^pbkdf2-sha256\$[0-9]+\$[^$]+\$[^$]+$' then
    raise exception 'INVALID_SECRET_HASH' using errcode = '22023';
  end if;

  insert into private.admin_secret (
    singleton,
    pin_hash,
    failed_attempts,
    locked_until,
    updated_at
  ) values (true, new_secret_hash, 0, null, now())
  on conflict (singleton) do update
  set pin_hash = excluded.pin_hash,
      failed_attempts = 0,
      locked_until = null,
      updated_at = now();
end;
$$;

revoke all on function public.get_team_secret_state(uuid) from public, anon, authenticated;
revoke all on function public.record_team_secret_attempt(uuid, boolean) from public, anon, authenticated;
revoke all on function public.set_team_secret_hash(uuid, text) from public, anon, authenticated;
revoke all on function public.get_admin_secret_state() from public, anon, authenticated;
revoke all on function public.record_admin_secret_attempt(boolean) from public, anon, authenticated;
revoke all on function public.set_admin_secret_hash(text) from public, anon, authenticated;

grant execute on function public.get_team_secret_state(uuid) to service_role;
grant execute on function public.record_team_secret_attempt(uuid, boolean) to service_role;
grant execute on function public.set_team_secret_hash(uuid, text) to service_role;
grant execute on function public.get_admin_secret_state() to service_role;
grant execute on function public.record_admin_secret_attempt(boolean) to service_role;
grant execute on function public.set_admin_secret_hash(text) to service_role;
