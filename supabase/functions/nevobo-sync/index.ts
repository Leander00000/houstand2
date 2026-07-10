import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import type { SupabaseClient, User } from "npm:@supabase/supabase-js@2.110.2";
import { handlePreflight, jsonResponse } from "../_shared/http.ts";
import {
  fetchNevoboCompetition,
  normalizeTeamName,
  parseNevoboSource,
  type NevoboSource,
} from "../_shared/nevobo.ts";
import {
  createServiceClient,
  hasLiveAccess,
  requireServerContext,
} from "../_shared/server.ts";

interface SyncBody {
  action?: "discover" | "sync" | "sync-all";
  mode?: "discover" | "team" | "all";
  discoverTeams?: boolean;
  syncAll?: boolean;
  teamId?: string;
  seasonId?: string;
  sourceUrl?: string;
  pouleUrl?: string;
  nevoboTeamName?: string;
  setCount?: number;
}

interface CompetitionRow {
  id: string;
  season_id: string;
  name: string;
  source_url: string | null;
  source_code: string | null;
  set_count: number;
}

interface TaggedTeam {
  team_id: string;
  nevobo_team_name: string | null;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function scheduledRequestIsAuthorized(request: Request, database: SupabaseClient) {
  const token = request.headers.get("x-sync-token") ?? "";
  if (!token) return false;
  const { data, error } = await database.rpc("is_valid_sync_token", {
    candidate_hash: await sha256(token),
  });
  if (error) throw error;
  return data === true;
}

function requireTeamOrAdmin(user: User, teamId: string) {
  if (hasLiveAccess(user, "admin") || hasLiveAccess(user, "team", teamId)) return;
  throw new Error("TEAM_ACCESS_REQUIRED");
}

async function ensureCompetition(
  database: SupabaseClient,
  seasonId: string,
  source: NevoboSource,
  pouleName: string | null,
  setCount: number,
) {
  const canonicalUrl = source.pageUrl ?? source.feedBaseUrl;
  const { data: existing, error: existingError } = await database
    .from("competitions")
    .select("id,season_id,name,source_url,source_code,set_count")
    .eq("season_id", seasonId)
    .eq("source_code", source.code)
    .maybeSingle();
  if (existingError) throw existingError;

  if (existing) {
    const { data, error } = await database
      .from("competitions")
      .update({ source_url: canonicalUrl, set_count: setCount })
      .eq("id", existing.id)
      .select("id,season_id,name,source_url,source_code,set_count")
      .single();
    if (error) throw error;
    return data as CompetitionRow;
  }

  let name = pouleName?.trim() || source.code;
  const { data: sameName, error: nameError } = await database
    .from("competitions")
    .select("id")
    .eq("season_id", seasonId)
    .eq("name", name)
    .maybeSingle();
  if (nameError) throw nameError;
  if (sameName) name = `${name} (${source.code})`;

  const { data, error } = await database
    .from("competitions")
    .insert({
      season_id: seasonId,
      name,
      source_url: canonicalUrl,
      source_code: source.code,
      set_count: setCount,
    })
    .select("id,season_id,name,source_url,source_code,set_count")
    .single();
  if (error) throw error;
  return data as CompetitionRow;
}

async function taggedTeamsForCompetition(database: SupabaseClient, competitionId: string) {
  const { data, error } = await database
    .from("team_season_settings")
    .select("team_id,nevobo_team_name")
    .eq("competition_id", competitionId)
    .eq("sync_enabled", true);
  if (error) throw error;
  return (data ?? []) as TaggedTeam[];
}

async function syncCompetition(
  database: SupabaseClient,
  competition: CompetitionRow,
  taggedTeams: TaggedTeam[],
  mode: "scheduled" | "all" | "team",
  preparedFeed?: Awaited<ReturnType<typeof fetchNevoboCompetition>>,
) {
  const lockKey = `competition:${competition.season_id}:${competition.id}`;
  const lockedBy = crypto.randomUUID();
  const { data: acquired, error: lockError } = await database.rpc("try_acquire_sync_lock", {
    target_lock_key: lockKey,
    target_locked_by: lockedBy,
    ttl_seconds: 600,
  });
  if (lockError) throw lockError;
  if (!acquired) return { status: "skipped" as const, reason: "locked", matchCount: 0 };

  let syncRunId: string | null = null;
  try {
    const minuteAgo = new Date(Date.now() - 60_000).toISOString();
    const { data: recent, error: recentError } = await database
      .from("sync_runs")
      .select("id")
      .eq("competition_id", competition.id)
      .eq("status", "success")
      .gte("finished_at", minuteAgo)
      .limit(1);
    if (recentError) throw recentError;
    if ((recent ?? []).length > 0) {
      return { status: "skipped" as const, reason: "throttled", matchCount: 0 };
    }

    const { data: run, error: runError } = await database
      .from("sync_runs")
      .insert({
        season_id: competition.season_id,
        team_id: mode === "team" && taggedTeams.length === 1 ? taggedTeams[0].team_id : null,
        competition_id: competition.id,
        status: "running",
        mode,
      })
      .select("id")
      .single();
    if (runError) throw runError;
    syncRunId = run.id;

    const source = parseNevoboSource(competition.source_url ?? competition.source_code ?? "");
    const feed = preparedFeed ?? await fetchNevoboCompetition(source);
    const payload = feed.matches.map((match) => {
      const home = normalizeTeamName(match.homeTeam);
      const away = normalizeTeamName(match.awayTeam);
      const teamLinks = taggedTeams.flatMap((team) => {
        const alias = normalizeTeamName(team.nevobo_team_name ?? "");
        const side = alias === home ? "home" : alias === away ? "away" : null;
        return side ? [{ team_id: team.team_id, side }] : [];
      });
      return {
        nevobo_match_id: match.nevoboMatchId,
        match_date: match.date,
        match_time: match.time,
        location: match.location,
        home_team: match.homeTeam,
        away_team: match.awayTeam,
        home_score: match.homeScore,
        away_score: match.awayScore,
        sets: match.sets.map((set) => ({
          set_number: set.setNumber,
          home_points: set.homePoints,
          away_points: set.awayPoints,
        })),
        team_links: teamLinks,
      };
    });
    const { data: appliedCount, error: applyError } = await database.rpc("apply_nevobo_sync", {
      target_season_id: competition.season_id,
      target_competition_id: competition.id,
      match_payload: payload,
    });
    if (applyError) throw applyError;

    const finishedAt = new Date().toISOString();
    const { error: finishError } = await database
      .from("sync_runs")
      .update({
        status: "success",
        match_count: Number(appliedCount),
        message: `${Number(appliedCount)} wedstrijden bijgewerkt`,
        details: { teamCount: taggedTeams.length },
        finished_at: finishedAt,
      })
      .eq("id", syncRunId);
    if (finishError) throw finishError;

    return { status: "success" as const, matchCount: Number(appliedCount) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Onbekende synchronisatiefout";
    if (syncRunId) {
      await database
        .from("sync_runs")
        .update({ status: "failed", message, finished_at: new Date().toISOString() })
        .eq("id", syncRunId);
    }
    await database.from("error_log").insert({
      source: "nevobo-sync",
      level: "error",
      message,
      context: { competitionId: competition.id, seasonId: competition.season_id },
    });
    throw error;
  } finally {
    await database.rpc("release_sync_lock", {
      target_lock_key: lockKey,
      target_locked_by: lockedBy,
    });
  }
}

async function syncAll(database: SupabaseClient, mode: "scheduled" | "all") {
  const { data: season, error: seasonError } = await database
    .from("seasons")
    .select("id")
    .eq("status", "active")
    .single();
  if (seasonError) throw seasonError;

  const { data: settings, error: settingsError } = await database
    .from("team_season_settings")
    .select("team_id,competition_id,nevobo_team_name")
    .eq("season_id", season.id)
    .eq("sync_enabled", true)
    .not("competition_id", "is", null);
  if (settingsError) throw settingsError;

  const competitionIds = [...new Set((settings ?? []).map((setting) => setting.competition_id).filter(Boolean))];
  if (competitionIds.length === 0) return { competitions: 0, matches: 0, results: [] };
  const { data: competitions, error: competitionError } = await database
    .from("competitions")
    .select("id,season_id,name,source_url,source_code,set_count")
    .in("id", competitionIds);
  if (competitionError) throw competitionError;

  const results: Array<Record<string, unknown>> = [];
  let matchCount = 0;
  const pending = ((competitions ?? []) as CompetitionRow[]).filter(
    (competition) => competition.source_url || competition.source_code,
  );
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < pending.length) {
      const competition = pending[nextIndex];
      nextIndex += 1;
      const tagged = (settings ?? [])
        .filter((setting) => setting.competition_id === competition.id)
        .map((setting) => ({
          team_id: setting.team_id,
          nevobo_team_name: setting.nevobo_team_name,
        }));
      try {
        const result = await syncCompetition(database, competition, tagged, mode);
        matchCount += result.matchCount;
        results.push({ competitionId: competition.id, name: competition.name, ...result });
      } catch (error) {
        results.push({
          competitionId: competition.id,
          name: competition.name,
          status: "failed",
          error: error instanceof Error ? error.message : "Onbekende fout",
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, pending.length) }, () => worker()));
  return { competitions: competitions?.length ?? 0, matches: matchCount, results };
}

Deno.serve(async (request: Request) => {
  const preflight = handlePreflight(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ error: "Methode niet toegestaan." }, 405);

  const database = createServiceClient();
  try {
    const body = (await request.json().catch(() => ({}))) as SyncBody;
    const action = body.discoverTeams || body.mode === "discover"
      ? "discover"
      : body.syncAll || body.mode === "all" || body.action === "sync-all"
        ? "sync-all"
        : body.action ?? "sync";

    if (action === "sync-all") {
      const scheduled = await scheduledRequestIsAuthorized(request, database);
      if (!scheduled) {
        const { user } = await requireServerContext(request);
        if (!hasLiveAccess(user, "admin")) throw new Error("ADMIN_REQUIRED");
      }
      return jsonResponse(await syncAll(database, scheduled ? "scheduled" : "all"));
    }

    const teamId = body.teamId ?? "";
    if (!uuidPattern.test(teamId)) return jsonResponse({ error: "Ongeldig team." }, 400);
    const { user } = await requireServerContext(request);
    requireTeamOrAdmin(user, teamId);

    const sourceText = body.sourceUrl ?? body.pouleUrl ?? "";
    const source = parseNevoboSource(sourceText);
    if (action === "discover") {
      const { data: discoverAllowed, error: discoverLockError } = await database.rpc(
        "try_acquire_sync_lock",
        {
          target_lock_key: `discover:${teamId}`,
          target_locked_by: user.id,
          ttl_seconds: 60,
        },
      );
      if (discoverLockError) throw discoverLockError;
      if (!discoverAllowed) {
        return jsonResponse({ error: "Wacht een minuut voordat je opnieuw teams ophaalt." }, 429);
      }
      const feed = await fetchNevoboCompetition(source);
      return jsonResponse({
        teams: feed.teams,
        pouleName: feed.pouleName,
        sourceCode: source.code,
        sourceUrl: source.pageUrl ?? source.feedBaseUrl,
      });
    }

    const seasonId = body.seasonId ?? "";
    if (!uuidPattern.test(seasonId)) return jsonResponse({ error: "Ongeldig seizoen." }, 400);
    const { data: season, error: seasonError } = await database
      .from("seasons")
      .select("status")
      .eq("id", seasonId)
      .single();
    if (seasonError) throw seasonError;
    if (season.status !== "active") return jsonResponse({ error: "Alleen het actieve seizoen kan synchroniseren." }, 409);

    const { data: currentSetting, error: currentSettingError } = await database
      .from("team_season_settings")
      .select("id,set_count")
      .eq("team_id", teamId)
      .eq("season_id", seasonId)
      .single();
    if (currentSettingError) throw currentSettingError;

    const setCount = Number.isInteger(body.setCount) && Number(body.setCount) >= 1 && Number(body.setCount) <= 5
      ? Number(body.setCount)
      : currentSetting.set_count;
    const sourceLockKey = `source:${seasonId}:${source.code}`;
    const sourceLockedBy = user.id;
    const { data: sourceLock, error: sourceLockError } = await database.rpc("try_acquire_sync_lock", {
      target_lock_key: sourceLockKey,
      target_locked_by: sourceLockedBy,
      ttl_seconds: 600,
    });
    if (sourceLockError) throw sourceLockError;
    if (!sourceLock) return jsonResponse({ error: "Deze poule wordt al gesynchroniseerd." }, 409);

    try {
      const feed = await fetchNevoboCompetition(source);
      const selectedTeamName = body.nevoboTeamName?.trim() ?? "";
      if (!selectedTeamName || !feed.teams.some((team) => normalizeTeamName(team) === normalizeTeamName(selectedTeamName))) {
        return jsonResponse({ error: "Kies een teamnaam die in deze poule voorkomt." }, 400);
      }
      const competition = await ensureCompetition(database, seasonId, source, feed.pouleName, setCount);

      const { error: settingsError } = await database
        .from("team_season_settings")
        .update({
          competition_id: competition.id,
          nevobo_team_name: selectedTeamName,
          set_count: setCount,
          sync_enabled: true,
        })
        .eq("id", currentSetting.id)
        .select("id")
        .single();
      if (settingsError) throw settingsError;

      const tagged = await taggedTeamsForCompetition(database, competition.id);
      const result = await syncCompetition(database, competition, tagged, "team", feed);
      return jsonResponse({
        ...result,
        competitionId: competition.id,
        pouleName: competition.name,
        sourceCode: source.code,
      });
    } finally {
      await database.rpc("release_sync_lock", {
        target_lock_key: sourceLockKey,
        target_locked_by: sourceLockedBy,
      });
    }
  } catch (error) {
    console.error("nevobo-sync failed", error);
    const code = error instanceof Error ? error.message : "UNKNOWN";
    const status = code === "AUTH_REQUIRED" || code === "TEAM_ACCESS_REQUIRED" || code === "ADMIN_REQUIRED"
      ? 403
      : 500;
    const message = status === 403
      ? "Geen toestemming voor deze synchronisatie."
      : error instanceof Error
        ? error.message
        : "De Nevobo-synchronisatie is mislukt.";
    return jsonResponse({ error: message }, status);
  }
});
