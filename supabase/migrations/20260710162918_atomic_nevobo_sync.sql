-- Remote migration version: 20260710162918.
-- Canonical source identity is the complete path after /poule/, including the
-- region and competition category. A final slug alone is not globally unique.
update public.competitions
set source_code = trim(
  both '/' from regexp_replace(
    substring(source_url from '/poule/(.+)$'),
    '/(programma|resultaten)[.]rss.*$',
    '',
    'i'
  )
)
where source_url is not null
  and source_url like '%/poule/%';

create unique index competitions_season_source_code_unique_idx
  on public.competitions (season_id, source_code)
  where source_code is not null;

create or replace function private.put_vault_secret(
  target_name text,
  target_value text,
  target_description text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_id uuid;
begin
  if target_name = 'houstand_anon_jwt'
    and target_value !~ '^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$'
  then
    raise exception 'LEGACY_ANON_JWT_REQUIRED' using errcode = '22023';
  end if;

  select secret.id
  into existing_id
  from vault.secrets secret
  where secret.name = target_name;

  if existing_id is null then
    perform vault.create_secret(
      new_secret => target_value,
      new_name => target_name,
      new_description => target_description
    );
  else
    perform vault.update_secret(
      secret_id => existing_id,
      new_secret => target_value,
      new_name => target_name,
      new_description => target_description
    );
  end if;
end;
$$;

create or replace function public.apply_nevobo_sync(
  target_season_id uuid,
  target_competition_id uuid,
  match_payload jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  match_item jsonb;
  set_item jsonb;
  link_item jsonb;
  persisted_match_id uuid;
  source_match_id text;
  applied_count integer := 0;
begin
  if not exists (
    select 1
    from public.seasons season
    where season.id = target_season_id
      and season.status = 'active'
  ) then
    raise exception 'ACTIVE_SEASON_REQUIRED' using errcode = '55000';
  end if;

  if not exists (
    select 1
    from public.competitions competition
    where competition.id = target_competition_id
      and competition.season_id = target_season_id
  ) then
    raise exception 'COMPETITION_NOT_IN_SEASON' using errcode = '23503';
  end if;

  if jsonb_typeof(match_payload) <> 'array'
    or jsonb_array_length(match_payload) < 1
    or jsonb_array_length(match_payload) > 1000
  then
    raise exception 'INVALID_MATCH_PAYLOAD' using errcode = '22023';
  end if;

  for match_item in select value from jsonb_array_elements(match_payload)
  loop
    source_match_id := nullif(trim(match_item ->> 'nevobo_match_id'), '');
    if source_match_id is null then
      raise exception 'NEVOBO_MATCH_ID_REQUIRED' using errcode = '22023';
    end if;

    insert into public.matches (
      season_id,
      competition_id,
      nevobo_match_id,
      match_date,
      match_time,
      location,
      home_team,
      away_team,
      home_score,
      away_score
    ) values (
      target_season_id,
      target_competition_id,
      source_match_id,
      (match_item ->> 'match_date')::date,
      nullif(match_item ->> 'match_time', '')::time,
      nullif(trim(match_item ->> 'location'), ''),
      trim(match_item ->> 'home_team'),
      trim(match_item ->> 'away_team'),
      coalesce((match_item ->> 'home_score')::smallint, 0),
      coalesce((match_item ->> 'away_score')::smallint, 0)
    )
    on conflict (season_id, nevobo_match_id) do update
    set competition_id = excluded.competition_id,
        match_date = excluded.match_date,
        match_time = excluded.match_time,
        location = excluded.location,
        home_team = excluded.home_team,
        away_team = excluded.away_team,
        home_score = excluded.home_score,
        away_score = excluded.away_score
    returning id into persisted_match_id;

    delete from public.match_sets
    where match_id = persisted_match_id;

    for set_item in
      select value
      from jsonb_array_elements(coalesce(match_item -> 'sets', '[]'::jsonb))
    loop
      insert into public.match_sets (
        match_id,
        set_number,
        home_points,
        away_points
      ) values (
        persisted_match_id,
        (set_item ->> 'set_number')::smallint,
        (set_item ->> 'home_points')::smallint,
        (set_item ->> 'away_points')::smallint
      );
    end loop;

    for link_item in
      select value
      from jsonb_array_elements(coalesce(match_item -> 'team_links', '[]'::jsonb))
    loop
      if not exists (
        select 1
        from public.team_season_settings setting
        where setting.team_id = (link_item ->> 'team_id')::uuid
          and setting.season_id = target_season_id
          and setting.competition_id = target_competition_id
      ) then
        raise exception 'TEAM_NOT_LINKED_TO_COMPETITION' using errcode = '23503';
      end if;

      insert into public.match_teams (
        match_id,
        team_id,
        side,
        included_in_stats
      ) values (
        persisted_match_id,
        (link_item ->> 'team_id')::uuid,
        link_item ->> 'side',
        true
      )
      on conflict (match_id, team_id) do update
      set side = excluded.side,
          updated_at = now();
      -- included_in_stats deliberately remains unchanged on conflict.
    end loop;

    applied_count := applied_count + 1;
  end loop;

  return applied_count;
end;
$$;

revoke all on function public.apply_nevobo_sync(uuid, uuid, jsonb)
from public, anon, authenticated;
grant execute on function public.apply_nevobo_sync(uuid, uuid, jsonb)
to service_role;
