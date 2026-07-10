-- Remote migration version: 20260710164115.
-- Follow up the post-deployment Supabase advisor review.

-- Postgres does not create indexes for foreign-key columns automatically.
-- These cover the same-season competition references used by joins and
-- cascading integrity checks.
create index if not exists matches_competition_season_idx
on public.matches (competition_id, season_id);

create index if not exists team_season_settings_competition_season_idx
on public.team_season_settings (competition_id, season_id);

-- The browser uses only the eight-argument wrapper that also stores the
-- historical join date. Its definer context can still call this guarded core
-- routine as the function owner, so authenticated clients do not need direct
-- access to the legacy overload.
revoke execute on function public.create_team_player(
  uuid,
  uuid,
  text,
  text,
  text,
  integer,
  jsonb
)
from authenticated;
