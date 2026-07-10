-- Trigger functions run as the calling role. Permit the trusted server role to
-- enter the private schema and permit the narrow season assertion used by both
-- authenticated RPCs and service-role synchronization. No private table access
-- is granted.
grant usage on schema private to service_role;
grant execute on function private.assert_season_open(uuid) to authenticated, service_role;
