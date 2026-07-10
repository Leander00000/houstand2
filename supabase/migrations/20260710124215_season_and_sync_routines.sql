create or replace function private.assert_season_open(target_season_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  target_status text;
begin
  select season.status
  into target_status
  from public.seasons season
  where season.id = target_season_id;

  if target_status is null then
    raise exception 'SEASON_NOT_FOUND' using errcode = 'P0002';
  end if;

  if target_status = 'archived' then
    raise exception 'SEASON_LOCKED' using errcode = '55000';
  end if;
end;
$$;

create or replace function private.guard_direct_season()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.assert_season_open(old.season_id);
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    perform private.assert_season_open(new.season_id);
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function private.guard_match_season()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  target_season_id uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select match.season_id
    into target_season_id
    from public.matches match
    where match.id = old.match_id;

    if target_season_id is null then
      raise exception 'MATCH_NOT_FOUND' using errcode = 'P0002';
    end if;

    perform private.assert_season_open(target_season_id);
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    select match.season_id
    into target_season_id
    from public.matches match
    where match.id = new.match_id;

    if target_season_id is null then
      raise exception 'MATCH_NOT_FOUND' using errcode = 'P0002';
    end if;

    perform private.assert_season_open(target_season_id);
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function private.guard_archived_season_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'archived' then
    raise exception 'ARCHIVED_SEASON_IS_READ_ONLY' using errcode = '55000';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke execute on function private.assert_season_open(uuid) from public, anon, authenticated;
revoke execute on function private.guard_direct_season() from public, anon, authenticated;
revoke execute on function private.guard_match_season() from public, anon, authenticated;
revoke execute on function private.guard_archived_season_row() from public, anon, authenticated;

-- Authenticated RPCs and server-side sync writes both pass through the same
-- archived-season guards. They need only schema usage plus this narrow helper;
-- private tables remain inaccessible.
grant usage on schema private to service_role;
grant execute on function private.assert_season_open(uuid) to authenticated, service_role;

create trigger seasons_guard_archived
before update or delete on public.seasons
for each row execute function private.guard_archived_season_row();

create trigger competitions_guard_archived
before insert or update or delete on public.competitions
for each row execute function private.guard_direct_season();

create trigger team_settings_guard_archived
before insert or update or delete on public.team_season_settings
for each row execute function private.guard_direct_season();

create trigger memberships_guard_archived
before insert or update or delete on public.player_season_memberships
for each row execute function private.guard_direct_season();

create trigger matches_guard_archived
before insert or update or delete on public.matches
for each row execute function private.guard_direct_season();

create trigger match_sets_guard_archived
before insert or update or delete on public.match_sets
for each row execute function private.guard_match_season();

create trigger match_teams_guard_archived
before insert or update or delete on public.match_teams
for each row execute function private.guard_match_season();

create trigger match_presence_guard_archived
before insert or update or delete on public.match_presence
for each row execute function private.guard_match_season();

create trigger match_lineups_guard_archived
before insert or update or delete on public.match_lineups
for each row execute function private.guard_match_season();

create trigger match_set_config_guard_archived
before insert or update or delete on public.match_set_config
for each row execute function private.guard_match_season();

create trigger match_notes_guard_archived
before insert or update or delete on public.match_notes
for each row execute function private.guard_match_season();

create or replace function public.finalize_season(
  new_season_name text,
  new_start_date date default null,
  new_end_date date default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  previous_season_id uuid;
  created_season_id uuid;
begin
  if not private.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  if nullif(trim(new_season_name), '') is null then
    raise exception 'SEASON_NAME_REQUIRED' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('houstand:finalize-season'));

  select season.id
  into previous_season_id
  from public.seasons season
  where season.status = 'active'
  for update;

  if previous_season_id is null then
    raise exception 'ACTIVE_SEASON_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.seasons
  set status = 'archived', archived_at = now()
  where id = previous_season_id;

  insert into public.seasons (name, status, start_date, end_date)
  values (trim(new_season_name), 'active', new_start_date, new_end_date)
  returning id into created_season_id;

  insert into public.team_season_settings (
    team_id,
    season_id,
    competition_id,
    nevobo_team_name,
    set_count,
    min_female,
    playing_system,
    has_libero,
    sync_enabled
  )
  select
    setting.team_id,
    created_season_id,
    null,
    setting.nevobo_team_name,
    setting.set_count,
    setting.min_female,
    setting.playing_system,
    setting.has_libero,
    false
  from public.team_season_settings setting
  where setting.season_id = previous_season_id;

  insert into public.player_season_memberships (
    player_id,
    team_id,
    season_id,
    shirt_number,
    status,
    joined_on
  )
  select
    membership.player_id,
    membership.team_id,
    created_season_id,
    membership.shirt_number,
    'active',
    coalesce(new_start_date, current_date)
  from public.player_season_memberships membership
  where membership.season_id = previous_season_id
    and membership.status = 'active';

  return created_season_id;
end;
$$;

revoke all on function public.finalize_season(text, date, date) from public, anon;
grant execute on function public.finalize_season(text, date, date) to authenticated;

create or replace function public.save_match_lineup(
  target_match_id uuid,
  target_team_id uuid,
  target_set_number smallint,
  lineup jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  lineup_item jsonb;
begin
  if not private.has_team_access(target_team_id) then
    raise exception 'TEAM_ACCESS_REQUIRED' using errcode = '42501';
  end if;

  if target_set_number not between 1 and 5 then
    raise exception 'INVALID_SET_NUMBER' using errcode = '22023';
  end if;

  perform private.assert_season_open(
    (select match.season_id from public.matches match where match.id = target_match_id)
  );

  delete from public.match_lineups
  where match_id = target_match_id
    and team_id = target_team_id
    and set_number = target_set_number;

  for lineup_item in select value from jsonb_array_elements(lineup)
  loop
    insert into public.match_lineups (
      match_id,
      team_id,
      set_number,
      position_index,
      player_id,
      role
    ) values (
      target_match_id,
      target_team_id,
      target_set_number,
      (lineup_item ->> 'position_index')::smallint,
      (lineup_item ->> 'player_id')::uuid,
      lineup_item ->> 'role'
    );
  end loop;
end;
$$;

revoke all on function public.save_match_lineup(uuid, uuid, smallint, jsonb) from public, anon;
grant execute on function public.save_match_lineup(uuid, uuid, smallint, jsonb) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'match_presence'
  ) then
    alter publication supabase_realtime add table public.match_presence;
  end if;
end;
$$;
