-- Remote migration version: 20260710162948.
-- Keep competition references inside their owning season. The imported data is
-- expected to be clean; fail with an explicit diagnostic before changing FKs
-- if a future environment contains a cross-season reference.
do $$
begin
  if exists (
    select 1
    from public.team_season_settings setting
    join public.competitions competition
      on competition.id = setting.competition_id
    where competition.season_id <> setting.season_id
  ) then
    raise exception 'TEAM_SETTINGS_COMPETITION_SEASON_MISMATCH'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.matches match_row
    join public.competitions competition
      on competition.id = match_row.competition_id
    where competition.season_id <> match_row.season_id
  ) then
    raise exception 'MATCH_COMPETITION_SEASON_MISMATCH'
      using errcode = '23514';
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'competitions_id_season_key'
      and conrelid = 'public.competitions'::regclass
  ) then
    alter table public.competitions
      add constraint competitions_id_season_key unique (id, season_id);
  end if;
end;
$$;

alter table public.team_season_settings
  drop constraint if exists team_season_settings_competition_id_fkey;

alter table public.matches
  drop constraint if exists matches_competition_id_fkey;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'team_settings_competition_season_fkey'
      and conrelid = 'public.team_season_settings'::regclass
  ) then
    alter table public.team_season_settings
      add constraint team_settings_competition_season_fkey
      foreign key (competition_id, season_id)
      references public.competitions (id, season_id)
      on delete set null (competition_id);
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'matches_competition_season_fkey'
      and conrelid = 'public.matches'::regclass
  ) then
    alter table public.matches
      add constraint matches_competition_season_fkey
      foreign key (competition_id, season_id)
      references public.competitions (id, season_id)
      on delete set null (competition_id);
  end if;
end;
$$;

-- Finalize a locally verified team code against the exact hash that was read.
-- The row lock makes the fifth failure, a concurrent success, and lock expiry
-- linearizable. A code rotation invalidates any in-flight verification.
create or replace function public.finalize_team_secret_attempt(
  target_team_id uuid,
  expected_secret_hash text,
  succeeded boolean
)
returns table (
  accepted boolean,
  failed_attempts integer,
  locked_until timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_hash text;
  current_attempts integer;
  current_lock timestamptz;
  attempt_time timestamptz;
  next_attempts integer;
begin
  select
    secret.access_code_hash,
    secret.failed_attempts,
    secret.locked_until
  into current_hash, current_attempts, current_lock
  from private.team_secrets secret
  where secret.team_id = target_team_id
  for update;

  if not found then
    raise exception 'TEAM_SECRET_NOT_FOUND' using errcode = 'P0002';
  end if;

  attempt_time := clock_timestamp();

  if current_hash is distinct from expected_secret_hash then
    raise exception 'TEAM_SECRET_STATE_CHANGED' using errcode = '55000';
  end if;

  if current_lock is not null and current_lock > attempt_time then
    accepted := false;
    failed_attempts := current_attempts;
    locked_until := current_lock;
    return next;
    return;
  end if;

  if succeeded then
    update private.team_secrets
    set failed_attempts = 0,
        locked_until = null,
        updated_at = attempt_time
    where team_id = target_team_id;

    accepted := true;
    failed_attempts := 0;
    locked_until := null;
    return next;
    return;
  end if;

  next_attempts := case
    when current_lock is not null then 1
    else current_attempts + 1
  end;

  if next_attempts >= 5 then
    update private.team_secrets
    set failed_attempts = 0,
        locked_until = attempt_time + interval '15 minutes',
        updated_at = attempt_time
    where team_id = target_team_id;

    accepted := false;
    failed_attempts := 0;
    locked_until := attempt_time + interval '15 minutes';
  else
    update private.team_secrets
    set failed_attempts = next_attempts,
        locked_until = null,
        updated_at = attempt_time
    where team_id = target_team_id;

    accepted := false;
    failed_attempts := next_attempts;
    locked_until := null;
  end if;

  return next;
end;
$$;

-- Admin PIN equivalent of finalize_team_secret_attempt.
create or replace function public.finalize_admin_secret_attempt(
  expected_secret_hash text,
  succeeded boolean
)
returns table (
  accepted boolean,
  failed_attempts integer,
  locked_until timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_hash text;
  current_attempts integer;
  current_lock timestamptz;
  attempt_time timestamptz;
  next_attempts integer;
begin
  select
    secret.pin_hash,
    secret.failed_attempts,
    secret.locked_until
  into current_hash, current_attempts, current_lock
  from private.admin_secret secret
  where secret.singleton
  for update;

  if not found then
    raise exception 'ADMIN_SECRET_NOT_FOUND' using errcode = 'P0002';
  end if;

  attempt_time := clock_timestamp();

  if current_hash is distinct from expected_secret_hash then
    raise exception 'ADMIN_SECRET_STATE_CHANGED' using errcode = '55000';
  end if;

  if current_lock is not null and current_lock > attempt_time then
    accepted := false;
    failed_attempts := current_attempts;
    locked_until := current_lock;
    return next;
    return;
  end if;

  if succeeded then
    update private.admin_secret
    set failed_attempts = 0,
        locked_until = null,
        updated_at = attempt_time
    where singleton;

    accepted := true;
    failed_attempts := 0;
    locked_until := null;
    return next;
    return;
  end if;

  next_attempts := case
    when current_lock is not null then 1
    else current_attempts + 1
  end;

  if next_attempts >= 5 then
    update private.admin_secret
    set failed_attempts = 0,
        locked_until = attempt_time + interval '15 minutes',
        updated_at = attempt_time
    where singleton;

    accepted := false;
    failed_attempts := 0;
    locked_until := attempt_time + interval '15 minutes';
  else
    update private.admin_secret
    set failed_attempts = next_attempts,
        locked_until = null,
        updated_at = attempt_time
    where singleton;

    accepted := false;
    failed_attempts := next_attempts;
    locked_until := null;
  end if;

  return next;
end;
$$;

-- Preserve compatibility for a rolling Edge Function deployment. These
-- wrappers now fail closed when a concurrent request has already locked the
-- credential. The updated Edge Functions use the finalize_* routines directly
-- so finalization is also bound to the hash they actually verified.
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
  current_hash text;
  attempt_accepted boolean;
begin
  select secret.access_code_hash
  into current_hash
  from private.team_secrets secret
  where secret.team_id = target_team_id;

  if not found then
    raise exception 'TEAM_SECRET_NOT_FOUND' using errcode = 'P0002';
  end if;

  select result.accepted
  into attempt_accepted
  from public.finalize_team_secret_attempt(
    target_team_id,
    current_hash,
    succeeded
  ) result;

  if succeeded and not attempt_accepted then
    raise exception 'TEAM_SECRET_LOCKED' using errcode = '55000';
  end if;
end;
$$;

create or replace function public.record_admin_secret_attempt(succeeded boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_hash text;
  attempt_accepted boolean;
begin
  select secret.pin_hash
  into current_hash
  from private.admin_secret secret
  where secret.singleton;

  if not found then
    raise exception 'ADMIN_SECRET_NOT_FOUND' using errcode = 'P0002';
  end if;

  select result.accepted
  into attempt_accepted
  from public.finalize_admin_secret_attempt(current_hash, succeeded) result;

  if succeeded and not attempt_accepted then
    raise exception 'ADMIN_SECRET_LOCKED' using errcode = '55000';
  end if;
end;
$$;

revoke all on function public.finalize_team_secret_attempt(uuid, text, boolean)
from public, anon, authenticated, service_role;
revoke all on function public.finalize_admin_secret_attempt(text, boolean)
from public, anon, authenticated, service_role;
revoke all on function public.record_team_secret_attempt(uuid, boolean)
from public, anon, authenticated, service_role;
revoke all on function public.record_admin_secret_attempt(boolean)
from public, anon, authenticated, service_role;

grant execute on function public.finalize_team_secret_attempt(uuid, text, boolean)
to service_role;
grant execute on function public.finalize_admin_secret_attempt(text, boolean)
to service_role;
grant execute on function public.record_team_secret_attempt(uuid, boolean)
to service_role;
grant execute on function public.record_admin_secret_attempt(boolean)
to service_role;

-- Keep player creation atomic when a historical join date is supplied. The
-- seven-argument routine performs the authorization and validation; this
-- overload adjusts the newly created membership in the same transaction.
create or replace function public.create_team_player(
  target_team_id uuid,
  target_season_id uuid,
  target_first_name text,
  target_last_name text,
  target_gender text,
  target_shirt_number integer,
  target_roles jsonb,
  target_joined_on date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_player_id uuid;
begin
  created_player_id := public.create_team_player(
    target_team_id,
    target_season_id,
    target_first_name,
    target_last_name,
    target_gender,
    target_shirt_number,
    target_roles
  );

  update public.player_season_memberships
  set joined_on = coalesce(target_joined_on, current_date)
  where player_id = created_player_id
    and team_id = target_team_id
    and season_id = target_season_id;

  if not found then
    raise exception 'CREATED_MEMBERSHIP_NOT_FOUND' using errcode = 'P0002';
  end if;

  return created_player_id;
end;
$$;

revoke all on function public.create_team_player(uuid, uuid, text, text, text, integer, jsonb, date)
from public, anon;
grant execute on function public.create_team_player(uuid, uuid, text, text, text, integer, jsonb, date)
to authenticated;

-- Anonymous Auth users assume the authenticated Postgres role. Requiring a
-- valid admin claim or a matching non-null team prevents unauthenticated app
-- sessions from spamming the monitoring log.
drop policy if exists error_log_authorized_insert on public.error_log;

create policy error_log_authorized_insert
on public.error_log for insert
to authenticated
with check (
  (select private.is_admin())
  or (
    team_id is not null
    and (select private.has_team_access(team_id))
  )
);

revoke insert on public.error_log from anon;
grant select, insert on public.error_log to service_role;
