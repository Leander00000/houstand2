alter table public.match_presence
  add constraint match_presence_match_team_fkey
  foreign key (match_id, team_id)
  references public.match_teams(match_id, team_id)
  on delete cascade;

alter table public.match_lineups
  add constraint match_lineups_match_team_fkey
  foreign key (match_id, team_id)
  references public.match_teams(match_id, team_id)
  on delete cascade;

alter table public.match_set_config
  add constraint match_set_config_match_team_fkey
  foreign key (match_id, team_id)
  references public.match_teams(match_id, team_id)
  on delete cascade;

alter table public.match_notes
  add constraint match_notes_match_team_fkey
  foreign key (match_id, team_id)
  references public.match_teams(match_id, team_id)
  on delete cascade;

alter table public.match_lineups
  add constraint match_lineups_unique_player_per_set
  unique (match_id, team_id, set_number, player_id);

create or replace function private.guard_player_membership()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  target_season_id uuid;
begin
  select match.season_id
  into target_season_id
  from public.matches match
  where match.id = new.match_id;

  if target_season_id is null then
    raise exception 'MATCH_NOT_FOUND' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.player_season_memberships membership
    where membership.player_id = new.player_id
      and membership.team_id = new.team_id
      and membership.season_id = target_season_id
  ) then
    raise exception 'PLAYER_NOT_IN_TEAM_SEASON' using errcode = '23503';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_player_membership() from public, anon, authenticated;

create trigger match_presence_guard_membership
before insert or update of match_id, team_id, player_id
on public.match_presence
for each row execute function private.guard_player_membership();

create trigger match_lineups_guard_membership
before insert or update of match_id, team_id, player_id
on public.match_lineups
for each row execute function private.guard_player_membership();

create or replace function private.can_manage_player(target_player_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    private.is_admin()
    or (
      private.current_team_id() is not null
      and private.has_team_access(private.current_team_id())
      and exists (
        select 1
        from public.player_season_memberships membership
        where membership.player_id = target_player_id
          and membership.team_id = private.current_team_id()
      )
      and not exists (
        select 1
        from public.player_season_memberships membership
        where membership.player_id = target_player_id
          and membership.team_id <> private.current_team_id()
      )
    );
$$;

drop policy if exists players_authorized_insert on public.players;
create policy players_admin_insert
on public.players for insert
to authenticated
with check ((select private.is_admin()));

drop policy if exists players_authorized_delete on public.players;
create policy players_admin_delete
on public.players for delete
to authenticated
using ((select private.is_admin()));

create or replace function public.create_team_player(
  target_team_id uuid,
  target_season_id uuid,
  target_first_name text,
  target_last_name text,
  target_gender text,
  target_shirt_number integer,
  target_roles jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_player_id uuid;
begin
  if not private.has_team_access(target_team_id) then
    raise exception 'TEAM_ACCESS_REQUIRED' using errcode = '42501';
  end if;

  perform private.assert_season_open(target_season_id);

  if not exists (
    select 1
    from public.team_season_settings setting
    where setting.team_id = target_team_id
      and setting.season_id = target_season_id
  ) then
    raise exception 'TEAM_NOT_CONFIGURED_FOR_SEASON' using errcode = '23503';
  end if;

  if nullif(trim(target_first_name), '') is null then
    raise exception 'FIRST_NAME_REQUIRED' using errcode = '22023';
  end if;

  if target_gender not in ('M', 'V', 'X') then
    raise exception 'INVALID_GENDER' using errcode = '22023';
  end if;

  if jsonb_typeof(target_roles) <> 'array' or jsonb_array_length(target_roles) = 0 then
    raise exception 'AT_LEAST_ONE_ROLE_REQUIRED' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(target_roles) as role_row(role text, priority smallint)
    where role_row.role not in ('S', 'M', 'B', 'D', 'L')
      or role_row.priority not between 1 and 3
  ) then
    raise exception 'INVALID_PLAYER_ROLE' using errcode = '22023';
  end if;

  if (
    select count(*)
    from jsonb_to_recordset(target_roles) as role_row(role text, priority smallint)
  ) <> (
    select count(distinct role_row.role)
    from jsonb_to_recordset(target_roles) as role_row(role text, priority smallint)
  ) then
    raise exception 'DUPLICATE_PLAYER_ROLE' using errcode = '22023';
  end if;

  insert into public.players (first_name, last_name, gender)
  values (trim(target_first_name), nullif(trim(target_last_name), ''), target_gender)
  returning id into created_player_id;

  insert into public.player_season_memberships (
    player_id,
    team_id,
    season_id,
    shirt_number,
    status,
    joined_on
  ) values (
    created_player_id,
    target_team_id,
    target_season_id,
    target_shirt_number,
    'active',
    current_date
  );

  insert into public.player_roles (player_id, role, priority)
  select created_player_id, role_row.role, role_row.priority
  from jsonb_to_recordset(target_roles) as role_row(role text, priority smallint);

  return created_player_id;
end;
$$;

revoke all on function public.create_team_player(uuid, uuid, text, text, text, integer, jsonb)
from public, anon;
grant execute on function public.create_team_player(uuid, uuid, text, text, text, integer, jsonb)
to authenticated;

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

  if jsonb_typeof(lineup) <> 'array' or jsonb_array_length(lineup) > 7 then
    raise exception 'INVALID_LINEUP' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.match_teams match_team
    where match_team.match_id = target_match_id
      and match_team.team_id = target_team_id
  ) then
    raise exception 'TEAM_NOT_IN_MATCH' using errcode = '23503';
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
