-- Authorization is based on server-controlled app_metadata claims issued after
-- a correct team code or admin PIN. Sessions remain valid for at most 30 days.

create or replace function private.access_not_expired()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    ((select auth.jwt()) -> 'app_metadata' ->> 'access_expires_at')::timestamptz > now(),
    false
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    private.access_not_expired()
    and ((select auth.jwt()) -> 'app_metadata' ->> 'houstand_role') = 'admin';
$$;

create or replace function private.current_team_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif((select auth.jwt()) -> 'app_metadata' ->> 'team_id', '')::uuid;
$$;

create or replace function private.has_team_access(target_team_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    private.is_admin()
    or (
      private.access_not_expired()
      and ((select auth.jwt()) -> 'app_metadata' ->> 'houstand_role') = 'team'
      and private.current_team_id() = target_team_id
    );
$$;

create or replace function private.can_manage_player(target_player_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    private.is_admin()
    or exists (
      select 1
      from public.player_season_memberships membership
      where membership.player_id = target_player_id
        and private.has_team_access(membership.team_id)
    );
$$;

grant usage on schema private to authenticated;
grant execute on function private.access_not_expired() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.current_team_id() to authenticated;
grant execute on function private.has_team_access(uuid) to authenticated;
grant execute on function private.can_manage_player(uuid) to authenticated;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.seasons to anon, authenticated;
grant select on public.competitions to anon, authenticated;
grant select on public.teams to anon, authenticated;
grant select on public.team_season_settings to anon, authenticated;
grant select on public.players to anon, authenticated;
grant select on public.player_roles to anon, authenticated;
grant select on public.player_season_memberships to anon, authenticated;
grant select on public.matches to anon, authenticated;
grant select on public.match_sets to anon, authenticated;
grant select on public.match_teams to anon, authenticated;

grant insert, update, delete on public.seasons to authenticated;
grant insert, update, delete on public.competitions to authenticated;
grant insert, update, delete on public.teams to authenticated;
grant insert, update, delete on public.team_season_settings to authenticated;
grant insert, update, delete on public.players to authenticated;
grant insert, update, delete on public.player_roles to authenticated;
grant insert, update, delete on public.player_season_memberships to authenticated;
grant insert, update, delete on public.matches to authenticated;
grant insert, update, delete on public.match_sets to authenticated;
grant insert, update, delete on public.match_teams to authenticated;

grant select, insert, update, delete on public.match_presence to authenticated;
grant select, insert, update, delete on public.match_lineups to authenticated;
grant select, insert, update, delete on public.match_set_config to authenticated;
grant select, insert, update, delete on public.match_notes to authenticated;
grant select, insert, update, delete on public.team_graph_visibility to authenticated;
grant select, insert, update, delete on public.app_settings to authenticated;
grant select on public.sync_runs to authenticated;
grant select, insert on public.error_log to authenticated;

grant usage, select on all sequences in schema public to authenticated;

alter table public.seasons enable row level security;
alter table public.competitions enable row level security;
alter table public.teams enable row level security;
alter table public.team_season_settings enable row level security;
alter table public.players enable row level security;
alter table public.player_roles enable row level security;
alter table public.player_season_memberships enable row level security;
alter table public.matches enable row level security;
alter table public.match_sets enable row level security;
alter table public.match_teams enable row level security;
alter table public.match_presence enable row level security;
alter table public.match_lineups enable row level security;
alter table public.match_set_config enable row level security;
alter table public.match_notes enable row level security;
alter table public.team_graph_visibility enable row level security;
alter table public.app_settings enable row level security;
alter table public.sync_runs enable row level security;
alter table public.error_log enable row level security;

create policy seasons_public_read
on public.seasons for select
to anon, authenticated
using (true);

create policy seasons_admin_insert
on public.seasons for insert
to authenticated
with check ((select private.is_admin()));

create policy seasons_admin_update
on public.seasons for update
to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy seasons_admin_delete
on public.seasons for delete
to authenticated
using ((select private.is_admin()));

create policy competitions_public_read
on public.competitions for select
to anon, authenticated
using (true);

create policy competitions_admin_insert
on public.competitions for insert
to authenticated
with check ((select private.is_admin()));

create policy competitions_admin_update
on public.competitions for update
to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy competitions_admin_delete
on public.competitions for delete
to authenticated
using ((select private.is_admin()));

create policy teams_public_read
on public.teams for select
to anon, authenticated
using (true);

create policy teams_admin_insert
on public.teams for insert
to authenticated
with check ((select private.is_admin()));

create policy teams_admin_update
on public.teams for update
to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy teams_admin_delete
on public.teams for delete
to authenticated
using ((select private.is_admin()));

create policy team_settings_public_read
on public.team_season_settings for select
to anon, authenticated
using (true);

create policy team_settings_authorized_insert
on public.team_season_settings for insert
to authenticated
with check ((select private.has_team_access(team_id)));

create policy team_settings_authorized_update
on public.team_season_settings for update
to authenticated
using ((select private.has_team_access(team_id)))
with check ((select private.has_team_access(team_id)));

create policy team_settings_authorized_delete
on public.team_season_settings for delete
to authenticated
using ((select private.is_admin()));

create policy players_public_read
on public.players for select
to anon, authenticated
using (true);

create policy players_authorized_insert
on public.players for insert
to authenticated
with check (
  (select private.is_admin())
  or (
    (select private.access_not_expired())
    and ((select auth.jwt()) -> 'app_metadata' ->> 'houstand_role') = 'team'
  )
);

create policy players_authorized_update
on public.players for update
to authenticated
using ((select private.can_manage_player(id)))
with check ((select private.can_manage_player(id)));

create policy players_authorized_delete
on public.players for delete
to authenticated
using ((select private.can_manage_player(id)));

create policy player_roles_public_read
on public.player_roles for select
to anon, authenticated
using (true);

create policy player_roles_authorized_insert
on public.player_roles for insert
to authenticated
with check ((select private.can_manage_player(player_id)));

create policy player_roles_authorized_update
on public.player_roles for update
to authenticated
using ((select private.can_manage_player(player_id)))
with check ((select private.can_manage_player(player_id)));

create policy player_roles_authorized_delete
on public.player_roles for delete
to authenticated
using ((select private.can_manage_player(player_id)));

create policy memberships_public_read
on public.player_season_memberships for select
to anon, authenticated
using (true);

create policy memberships_authorized_insert
on public.player_season_memberships for insert
to authenticated
with check ((select private.has_team_access(team_id)));

create policy memberships_authorized_update
on public.player_season_memberships for update
to authenticated
using ((select private.has_team_access(team_id)))
with check ((select private.has_team_access(team_id)));

create policy memberships_authorized_delete
on public.player_season_memberships for delete
to authenticated
using ((select private.has_team_access(team_id)));

create policy matches_public_read
on public.matches for select
to anon, authenticated
using (true);

create policy matches_admin_insert
on public.matches for insert
to authenticated
with check ((select private.is_admin()));

create policy matches_admin_update
on public.matches for update
to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy matches_admin_delete
on public.matches for delete
to authenticated
using ((select private.is_admin()));

create policy match_sets_public_read
on public.match_sets for select
to anon, authenticated
using (true);

create policy match_sets_admin_insert
on public.match_sets for insert
to authenticated
with check ((select private.is_admin()));

create policy match_sets_admin_update
on public.match_sets for update
to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy match_sets_admin_delete
on public.match_sets for delete
to authenticated
using ((select private.is_admin()));

create policy match_teams_public_read
on public.match_teams for select
to anon, authenticated
using (true);

create policy match_teams_admin_insert
on public.match_teams for insert
to authenticated
with check ((select private.is_admin()));

create policy match_teams_authorized_update
on public.match_teams for update
to authenticated
using ((select private.has_team_access(team_id)))
with check ((select private.has_team_access(team_id)));

create policy match_teams_admin_delete
on public.match_teams for delete
to authenticated
using ((select private.is_admin()));

create policy presence_authorized_read
on public.match_presence for select
to authenticated
using ((select private.has_team_access(team_id)));

create policy presence_authorized_insert
on public.match_presence for insert
to authenticated
with check ((select private.has_team_access(team_id)));

create policy presence_authorized_update
on public.match_presence for update
to authenticated
using ((select private.has_team_access(team_id)))
with check ((select private.has_team_access(team_id)));

create policy presence_authorized_delete
on public.match_presence for delete
to authenticated
using ((select private.has_team_access(team_id)));

create policy lineups_authorized_read
on public.match_lineups for select
to authenticated
using ((select private.has_team_access(team_id)));

create policy lineups_authorized_insert
on public.match_lineups for insert
to authenticated
with check ((select private.has_team_access(team_id)));

create policy lineups_authorized_update
on public.match_lineups for update
to authenticated
using ((select private.has_team_access(team_id)))
with check ((select private.has_team_access(team_id)));

create policy lineups_authorized_delete
on public.match_lineups for delete
to authenticated
using ((select private.has_team_access(team_id)));

create policy set_config_authorized_read
on public.match_set_config for select
to authenticated
using ((select private.has_team_access(team_id)));

create policy set_config_authorized_insert
on public.match_set_config for insert
to authenticated
with check ((select private.has_team_access(team_id)));

create policy set_config_authorized_update
on public.match_set_config for update
to authenticated
using ((select private.has_team_access(team_id)))
with check ((select private.has_team_access(team_id)));

create policy set_config_authorized_delete
on public.match_set_config for delete
to authenticated
using ((select private.has_team_access(team_id)));

create policy notes_authorized_read
on public.match_notes for select
to authenticated
using ((select private.has_team_access(team_id)));

create policy notes_authorized_insert
on public.match_notes for insert
to authenticated
with check ((select private.has_team_access(team_id)));

create policy notes_authorized_update
on public.match_notes for update
to authenticated
using ((select private.has_team_access(team_id)))
with check ((select private.has_team_access(team_id)));

create policy notes_authorized_delete
on public.match_notes for delete
to authenticated
using ((select private.has_team_access(team_id)));

create policy graph_visibility_authorized_read
on public.team_graph_visibility for select
to authenticated
using ((select private.has_team_access(team_id)));

create policy graph_visibility_authorized_insert
on public.team_graph_visibility for insert
to authenticated
with check ((select private.has_team_access(team_id)));

create policy graph_visibility_authorized_update
on public.team_graph_visibility for update
to authenticated
using ((select private.has_team_access(team_id)))
with check ((select private.has_team_access(team_id)));

create policy graph_visibility_authorized_delete
on public.team_graph_visibility for delete
to authenticated
using ((select private.has_team_access(team_id)));

create policy app_settings_admin_read
on public.app_settings for select
to authenticated
using ((select private.is_admin()));

create policy app_settings_admin_insert
on public.app_settings for insert
to authenticated
with check ((select private.is_admin()));

create policy app_settings_admin_update
on public.app_settings for update
to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

create policy app_settings_admin_delete
on public.app_settings for delete
to authenticated
using ((select private.is_admin()));

create policy sync_runs_authorized_read
on public.sync_runs for select
to authenticated
using (
  (select private.is_admin())
  or (team_id is not null and (select private.has_team_access(team_id)))
);

create policy error_log_admin_read
on public.error_log for select
to authenticated
using ((select private.is_admin()));

create policy error_log_authorized_insert
on public.error_log for insert
to authenticated
with check (
  (select private.is_admin())
  or team_id is null
  or (select private.has_team_access(team_id))
);

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;
