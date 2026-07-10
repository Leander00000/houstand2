-- Hou Stand 2: clean baseline schema.
-- Existing UUIDs can be retained during import, while new rows receive UUIDs.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function private.set_updated_at() from public, anon, authenticated;

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  status text not null default 'planning'
    check (status in ('planning', 'active', 'archived')),
  start_date date,
  end_date date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date),
  check (
    (status = 'archived' and archived_at is not null)
    or status <> 'archived'
  )
);

create unique index seasons_one_active_idx
  on public.seasons (status)
  where status = 'active';

create trigger seasons_set_updated_at
before update on public.seasons
for each row execute function private.set_updated_at();

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete restrict,
  name text not null,
  source_url text,
  source_code text,
  set_count smallint not null default 4 check (set_count between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (season_id, name),
  unique (season_id, source_url)
);

create index competitions_season_id_idx on public.competitions (season_id);

create trigger competitions_set_updated_at
before update on public.competitions
for each row execute function private.set_updated_at();

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger teams_set_updated_at
before update on public.teams
for each row execute function private.set_updated_at();

create table public.team_season_settings (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete restrict,
  competition_id uuid references public.competitions(id) on delete set null,
  nevobo_team_name text,
  set_count smallint not null default 4 check (set_count between 1 and 5),
  min_female smallint not null default 3 check (min_female between 0 and 6),
  playing_system text not null default '2S' check (playing_system in ('2S', 'SD')),
  has_libero boolean not null default false,
  sync_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, season_id)
);

create index team_season_settings_season_id_idx
  on public.team_season_settings (season_id);
create index team_season_settings_competition_id_idx
  on public.team_season_settings (competition_id);

create trigger team_season_settings_set_updated_at
before update on public.team_season_settings
for each row execute function private.set_updated_at();

create table public.players (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text,
  gender text not null default 'M' check (gender in ('M', 'V', 'X')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index players_name_idx
  on public.players (lower(last_name), lower(first_name));

create trigger players_set_updated_at
before update on public.players
for each row execute function private.set_updated_at();

create table public.player_roles (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players(id) on delete cascade,
  role text not null check (role in ('S', 'M', 'B', 'D', 'L')),
  priority smallint not null default 1 check (priority between 1 and 3),
  created_at timestamptz not null default now(),
  unique (player_id, role)
);

create index player_roles_player_id_idx on public.player_roles (player_id);

create table public.player_season_memberships (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete restrict,
  shirt_number integer not null,
  status text not null default 'active' check (status in ('active', 'inactive')),
  joined_on date not null default current_date,
  left_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (player_id, team_id, season_id),
  check (left_on is null or left_on >= joined_on)
);

create index player_memberships_team_season_idx
  on public.player_season_memberships (team_id, season_id, status);
create index player_memberships_player_id_idx
  on public.player_season_memberships (player_id);
create index player_memberships_season_id_idx
  on public.player_season_memberships (season_id);

create trigger player_memberships_set_updated_at
before update on public.player_season_memberships
for each row execute function private.set_updated_at();

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete restrict,
  competition_id uuid references public.competitions(id) on delete set null,
  nevobo_match_id text,
  match_date date not null,
  match_time time,
  location text,
  home_team text not null,
  away_team text not null,
  home_score smallint not null default 0 check (home_score between 0 and 5),
  away_score smallint not null default 0 check (away_score between 0 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (home_team <> away_team)
);

create unique index matches_nevobo_season_unique_idx
  on public.matches (season_id, nevobo_match_id)
  where nevobo_match_id is not null;
create index matches_season_date_idx
  on public.matches (season_id, match_date, match_time);
create index matches_competition_date_idx
  on public.matches (competition_id, match_date)
  where competition_id is not null;
create index matches_home_team_idx on public.matches (home_team);
create index matches_away_team_idx on public.matches (away_team);

create trigger matches_set_updated_at
before update on public.matches
for each row execute function private.set_updated_at();

create table public.match_sets (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  set_number smallint not null check (set_number between 1 and 5),
  home_points smallint not null check (home_points between 0 and 99),
  away_points smallint not null check (away_points between 0 and 99),
  created_at timestamptz not null default now(),
  unique (match_id, set_number)
);

create index match_sets_match_id_idx on public.match_sets (match_id);

create table public.match_teams (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  side text not null check (side in ('home', 'away')),
  included_in_stats boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, team_id)
);

create index match_teams_team_match_idx on public.match_teams (team_id, match_id);

create trigger match_teams_set_updated_at
before update on public.match_teams
for each row execute function private.set_updated_at();

create table public.match_presence (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  status text not null default 'unknown'
    check (status in ('present', 'uncertain', 'absent', 'unknown')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, team_id, player_id)
);

create index match_presence_team_match_idx on public.match_presence (team_id, match_id);
create index match_presence_player_id_idx on public.match_presence (player_id);

create trigger match_presence_set_updated_at
before update on public.match_presence
for each row execute function private.set_updated_at();

create table public.match_lineups (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  set_number smallint not null check (set_number between 1 and 5),
  position_index smallint not null check (position_index between 0 and 6),
  player_id uuid not null references public.players(id) on delete restrict,
  role text not null check (role in ('S', 'M', 'B', 'D', 'L')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, team_id, set_number, position_index)
);

create index match_lineups_team_match_idx on public.match_lineups (team_id, match_id);
create index match_lineups_player_id_idx on public.match_lineups (player_id);

create trigger match_lineups_set_updated_at
before update on public.match_lineups
for each row execute function private.set_updated_at();

create table public.match_set_config (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  set_number smallint not null check (set_number between 1 and 5),
  playing_system text not null default '2S' check (playing_system in ('2S', 'SD')),
  has_libero boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, team_id, set_number)
);

create index match_set_config_team_match_idx
  on public.match_set_config (team_id, match_id);

create trigger match_set_config_set_updated_at
before update on public.match_set_config
for each row execute function private.set_updated_at();

create table public.match_notes (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, team_id)
);

create index match_notes_team_id_idx on public.match_notes (team_id);

create trigger match_notes_set_updated_at
before update on public.match_notes
for each row execute function private.set_updated_at();

create table public.team_graph_visibility (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  graph_key text not null,
  graph_label text not null,
  placement text not null default 'statistics'
    check (placement in ('statistics', 'lab', 'hidden')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (team_id, graph_key)
);

create index team_graph_visibility_team_id_idx
  on public.team_graph_visibility (team_id, sort_order);

create trigger team_graph_visibility_set_updated_at
before update on public.team_graph_visibility
for each row execute function private.set_updated_at();

create table public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger app_settings_set_updated_at
before update on public.app_settings
for each row execute function private.set_updated_at();

create table public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references public.seasons(id) on delete set null,
  team_id uuid references public.teams(id) on delete set null,
  competition_id uuid references public.competitions(id) on delete set null,
  status text not null check (status in ('running', 'success', 'partial', 'failed', 'skipped')),
  mode text not null check (mode in ('scheduled', 'all', 'team', 'discover')),
  match_count integer not null default 0 check (match_count >= 0),
  message text,
  details jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index sync_runs_started_at_idx on public.sync_runs (started_at desc);
create index sync_runs_season_id_idx
  on public.sync_runs (season_id)
  where season_id is not null;
create index sync_runs_competition_id_idx
  on public.sync_runs (competition_id)
  where competition_id is not null;
create index sync_runs_team_started_idx
  on public.sync_runs (team_id, started_at desc)
  where team_id is not null;

create table public.error_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  team_id uuid references public.teams(id) on delete set null,
  route text,
  source text not null default 'client',
  level text not null default 'error' check (level in ('info', 'warn', 'error')),
  message text not null,
  stack text,
  context jsonb,
  user_agent text
);

create index error_log_created_at_idx on public.error_log (created_at desc);
create index error_log_team_created_idx
  on public.error_log (team_id, created_at desc)
  where team_id is not null;

create table private.team_secrets (
  team_id uuid primary key references public.teams(id) on delete cascade,
  access_code_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table private.admin_secret (
  singleton boolean primary key default true check (singleton),
  pin_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table private.sync_locks (
  lock_key text primary key,
  locked_at timestamptz not null default now(),
  locked_by text
);

comment on table private.team_secrets is 'Hashed team access codes; never exposed through the Data API.';
comment on table private.admin_secret is 'Hashed global admin PIN; never exposed through the Data API.';
