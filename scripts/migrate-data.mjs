import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";

const dryRun = process.env.DRY_RUN === "1";
const requiredEnvironment = ["SOURCE_SUPABASE_URL", "SOURCE_SUPABASE_KEY"];
if (!dryRun) {
  requiredEnvironment.push("TARGET_SUPABASE_URL", "TARGET_SUPABASE_KEY", "IMPORT_TOKEN");
}

for (const name of requiredEnvironment) {
  if (!process.env[name]) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
}

const sourceUrl = process.env.SOURCE_SUPABASE_URL.replace(/\/$/, "");
const sourceKey = process.env.SOURCE_SUPABASE_KEY;
const targetUrl = process.env.TARGET_SUPABASE_URL?.replace(/\/$/, "");
const targetKey = process.env.TARGET_SUPABASE_KEY;
const importToken = process.env.IMPORT_TOKEN;
const targetImportFunction = process.env.TARGET_IMPORT_FUNCTION;
const targetAccessToken = process.env.TARGET_ACCESS_TOKEN;
const prepareArchivedSeasons = process.env.PREPARE_ARCHIVED_SEASONS === "1";
const resumeFrom = process.env.RESUME_FROM;

const sourceTables = [
  "seasons",
  "teams",
  "players",
  "player_season_memberships",
  "matches",
  "match_presence",
  "match_lineups",
  "match_set_config",
  "team_graph_visibility",
  "app_settings",
  "error_log",
];

function apiHeaders(key, extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...extra,
  };
}

async function responseError(response, operation) {
  const body = await response.text();
  const detail = body.length > 2_000 ? `${body.slice(0, 2_000)}…` : body;
  throw new Error(`${operation} failed (${response.status}): ${detail}`);
}

async function fetchAll(table) {
  const rows = [];
  const pageSize = 1_000;

  for (let offset = 0; ; offset += pageSize) {
    const response = await fetch(
      `${sourceUrl}/rest/v1/${table}?select=*&order=created_at.asc,id.asc`,
      {
        headers: apiHeaders(sourceKey, {
          Range: `${offset}-${offset + pageSize - 1}`,
          "Range-Unit": "items",
        }),
      },
    );

    if (!response.ok) {
      await responseError(response, `Reading source table ${table}`);
    }

    const page = await response.json();
    rows.push(...page);

    if (page.length < pageSize) {
      return rows;
    }
  }
}

async function targetIds(table, limit = 1_000) {
  const response = await fetch(`${targetUrl}/rest/v1/${table}?select=id&limit=${limit}`, {
    headers: apiHeaders(targetKey),
  });

  if (!response.ok) {
    await responseError(response, `Checking target table ${table}`);
  }

  return (await response.json()).map((row) => row.id);
}

async function assertTargetState(source) {
  const criticalTables = ["seasons", "teams", "players", "matches"];

  if (!resumeFrom) {
    for (const table of criticalTables) {
      const ids = await targetIds(table, 1);
      if (ids.length > 0) {
        throw new Error(
          `Target table ${table} is not empty; import stopped before writing anything.`,
        );
      }
    }
    return;
  }

  if (resumeFrom !== "competitions") {
    throw new Error(`Unsupported RESUME_FROM value: ${resumeFrom}`);
  }

  for (const table of ["seasons", "teams"]) {
    const expectedIds = new Set(source[table].map((row) => row.id));
    const actualIds = await targetIds(table);
    if (
      actualIds.length !== expectedIds.size ||
      actualIds.some((id) => !expectedIds.has(id))
    ) {
      throw new Error(`Target ${table} rows do not match the verified partial import.`);
    }
  }

  for (const table of ["competitions", "players", "matches"]) {
    if ((await targetIds(table, 1)).length > 0) {
      throw new Error(`Cannot resume: target table ${table} already contains rows.`);
    }
  }
}

function chunks(rows, size) {
  const result = [];
  for (let index = 0; index < rows.length; index += size) {
    result.push(rows.slice(index, index + size));
  }
  return result;
}

async function insertRows(table, rows) {
  if (rows.length === 0) {
    console.log(`Skipped ${table} (0 rows)`);
    return;
  }

  const batches = chunks(rows, 250);
  for (let index = 0; index < batches.length; index += 4) {
    await Promise.all(
      batches.slice(index, index + 4).map(async (batch) => {
        const useImportFunction = Boolean(targetImportFunction);
        const endpoint = useImportFunction
          ? `${targetUrl}/functions/v1/${targetImportFunction}`
          : `${targetUrl}/rest/v1/${table}`;
        const response = await fetch(endpoint, {
          method: "POST",
          headers: apiHeaders(targetKey, {
            "Content-Type": "application/json",
            "x-import-token": importToken,
            ...(useImportFunction && targetAccessToken
              ? { Authorization: `Bearer ${targetAccessToken}` }
              : {}),
            ...(useImportFunction ? {} : { Prefer: "return=minimal" }),
          }),
          body: JSON.stringify(useImportFunction ? { table, rows: batch } : batch),
        });

        if (!response.ok) {
          await responseError(response, `Importing ${table}`);
        }
      }),
    );
  }

  console.log(`Imported ${table}: ${rows.length}`);
}

function normalizeName(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("nl-NL");
}

function datePart(value, fallback) {
  if (!value) return fallback;
  return String(value).slice(0, 10);
}

function validTimestamp(value, fallback) {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? fallback : parsed.toISOString();
}

function hashSecret(secret) {
  const iterations = 210_000;
  const salt = randomBytes(16);
  const digest = pbkdf2Sync(String(secret), salt, iterations, 32, "sha256");
  return `pbkdf2-sha256$${iterations}$${salt.toString("base64")}$${digest.toString("base64")}`;
}

function roleValues(value) {
  return String(value ?? "")
    .toUpperCase()
    .split(/[^SMBDL]+/)
    .filter((role) => ["S", "M", "B", "D", "L"].includes(role));
}

class UnionFind {
  constructor() {
    this.parent = new Map();
  }

  add(value) {
    if (value && !this.parent.has(value)) this.parent.set(value, value);
  }

  find(value) {
    this.add(value);
    const parent = this.parent.get(value);
    if (parent !== value) this.parent.set(value, this.find(parent));
    return this.parent.get(value);
  }

  union(left, right) {
    if (!left || !right) return;
    const leftRoot = this.find(left);
    const rightRoot = this.find(right);
    if (leftRoot !== rightRoot) this.parent.set(rightRoot, leftRoot);
  }
}

function uniqueCompetitionName(baseName, usedNames) {
  const cleanBase = String(baseName || "Competitie").trim();
  let candidate = cleanBase;
  let suffix = 2;
  while (usedNames.has(candidate.toLocaleLowerCase("nl-NL"))) {
    candidate = `${cleanBase} (${suffix})`;
    suffix += 1;
  }
  usedNames.add(candidate.toLocaleLowerCase("nl-NL"));
  return candidate;
}

function sourceCode(url) {
  if (!url) return null;
  try {
    const segments = new URL(url).pathname.split("/").filter(Boolean);
    if (/^(programma|resultaten)\.rss$/i.test(segments.at(-1) ?? "")) segments.pop();
    const pouleIndex = segments.lastIndexOf("poule");
    return pouleIndex >= 0 && segments[pouleIndex + 1]
      ? segments.slice(pouleIndex + 1).join("/").toLocaleLowerCase("nl-NL")
      : null;
  } catch {
    return null;
  }
}

function buildMigration(source) {
  const now = new Date().toISOString();
  const seasons = source.seasons.map((season) => ({
    id: season.id,
    name: season.name,
    status: prepareArchivedSeasons && season.status === "archived" ? "planning" : season.status,
    start_date: season.start_date,
    end_date: season.end_date,
    archived_at: season.archived_at,
    created_at: season.created_at,
    updated_at: season.updated_at,
  }));
  const seasonIds = new Set(seasons.map((season) => season.id));
  const activeSeason = seasons.find((season) => season.status === "active") ?? seasons.at(-1);
  if (!activeSeason) throw new Error("Source database has no seasons.");

  const teams = source.teams.map((team) => ({
    id: team.id,
    name: team.name,
    created_at: team.created_at,
  }));
  const teamIds = new Set(teams.map((team) => team.id));
  const sourceTeamById = new Map(source.teams.map((team) => [team.id, team]));
  const aliasToTeams = new Map();

  for (const team of source.teams) {
    for (const alias of [team.nevobo_team_name, team.name]) {
      const normalized = normalizeName(alias);
      if (!normalized) continue;
      const aliases = aliasToTeams.get(normalized) ?? [];
      if (!aliases.some((candidate) => candidate.id === team.id)) aliases.push(team);
      aliasToTeams.set(normalized, aliases);
    }
  }

  const matchesBySeason = new Map(seasons.map((season) => [season.id, []]));
  for (const match of source.matches) {
    const seasonId = seasonIds.has(match.season_id) ? match.season_id : activeSeason.id;
    const seasonMatches = matchesBySeason.get(seasonId) ?? [];
    seasonMatches.push(match);
    matchesBySeason.set(seasonId, seasonMatches);
  }

  const competitions = [];
  const competitionBySeasonAndTeam = new Map();
  const competitionBySeasonAndMatch = new Map();

  for (const season of seasons) {
    const seasonMatches = matchesBySeason.get(season.id) ?? [];
    const unionFind = new UnionFind();
    for (const match of seasonMatches) {
      unionFind.union(normalizeName(match.home_team), normalizeName(match.away_team));
    }

    const componentMatches = new Map();
    for (const match of seasonMatches) {
      const root = unionFind.find(normalizeName(match.home_team));
      const values = componentMatches.get(root) ?? [];
      values.push(match);
      componentMatches.set(root, values);
    }

    const componentTeams = new Map();
    for (const team of source.teams) {
      const aliases = [team.nevobo_team_name, team.name].map(normalizeName).filter(Boolean);
      const root = aliases.map((alias) => unionFind.parent.has(alias) && unionFind.find(alias)).find(Boolean);
      if (!root) continue;
      const values = componentTeams.get(root) ?? [];
      values.push(team);
      componentTeams.set(root, values);
    }

    const usedNames = new Set();
    const usedUrls = new Map();
    const roots = [...componentMatches.keys()].sort((left, right) => left.localeCompare(right, "nl"));

    for (let componentIndex = 0; componentIndex < roots.length; componentIndex += 1) {
      const root = roots[componentIndex];
      const component = componentMatches.get(root) ?? [];
      const trackedTeams = (componentTeams.get(root) ?? []).sort((left, right) =>
        left.name.localeCompare(right.name, "nl"),
      );
      const configuredTeam = trackedTeams[0];
      const desiredUrl = season.status === "active" ? configuredTeam?.poule_url || null : null;

      if (desiredUrl && usedUrls.has(desiredUrl)) {
        const existingCompetitionId = usedUrls.get(desiredUrl);
        for (const match of component) {
          competitionBySeasonAndMatch.set(`${season.id}:${match.id}`, existingCompetitionId);
        }
        for (const team of trackedTeams) {
          competitionBySeasonAndTeam.set(`${season.id}:${team.id}`, existingCompetitionId);
        }
        continue;
      }

      const inferredSetCount = component.some((match) => match.set5_home != null || match.set5_away != null)
        ? 5
        : 4;
      const competition = {
        id: randomUUID(),
        season_id: season.id,
        name: uniqueCompetitionName(
          configuredTeam?.poule_name || configuredTeam?.name || `Competitie ${componentIndex + 1}`,
          usedNames,
        ),
        source_url: desiredUrl,
        source_code: sourceCode(desiredUrl),
        set_count: Number(configuredTeam?.set_count ?? inferredSetCount),
      };
      competitions.push(competition);
      if (desiredUrl) usedUrls.set(desiredUrl, competition.id);

      for (const match of component) {
        competitionBySeasonAndMatch.set(`${season.id}:${match.id}`, competition.id);
      }
      for (const team of trackedTeams) {
        competitionBySeasonAndTeam.set(`${season.id}:${team.id}`, competition.id);
      }
    }

    for (const team of source.teams) {
      const key = `${season.id}:${team.id}`;
      if (competitionBySeasonAndTeam.has(key)) continue;

      const desiredUrl = season.status === "active" ? team.poule_url || null : null;
      const sharedCompetitionId = desiredUrl ? usedUrls.get(desiredUrl) : null;
      if (sharedCompetitionId) {
        competitionBySeasonAndTeam.set(key, sharedCompetitionId);
        continue;
      }

      const competition = {
        id: randomUUID(),
        season_id: season.id,
        name: uniqueCompetitionName(team.poule_name || team.name, usedNames),
        source_url: desiredUrl,
        source_code: sourceCode(desiredUrl),
        set_count: Number(team.set_count ?? 4),
      };
      competitions.push(competition);
      competitionBySeasonAndTeam.set(key, competition.id);
      if (desiredUrl) usedUrls.set(desiredUrl, competition.id);
    }
  }

  const teamSeasonSettings = [];
  for (const season of seasons) {
    for (const team of source.teams) {
      teamSeasonSettings.push({
        id: randomUUID(),
        team_id: team.id,
        season_id: season.id,
        competition_id: competitionBySeasonAndTeam.get(`${season.id}:${team.id}`) ?? null,
        nevobo_team_name: team.nevobo_team_name || team.name,
        set_count: Number(team.set_count ?? 4),
        min_female: Number(team.min_female ?? 3),
        playing_system: team.playing_system === "SD" ? "SD" : "2S",
        has_libero: Boolean(team.has_libero),
        sync_enabled: season.status === "active" && Boolean(team.poule_url),
        created_at: team.created_at,
      });
    }
  }

  const players = source.players.map((player) => ({
    id: player.id,
    first_name: String(player.name || "").trim(),
    last_name: player.last_name?.trim() || null,
    gender: ["M", "V", "X"].includes(player.gender) ? player.gender : "X",
    created_at: player.created_at,
  }));
  const playerById = new Map(source.players.map((player) => [player.id, player]));

  const playerRoles = [];
  for (const player of source.players) {
    const priorityByRole = new Map();
    for (const role of roleValues(player.primary_role)) priorityByRole.set(role, 1);
    for (const role of roleValues(player.backup_role_1)) {
      if (!priorityByRole.has(role)) priorityByRole.set(role, 2);
    }
    for (const role of roleValues(player.backup_role_2)) {
      if (!priorityByRole.has(role)) priorityByRole.set(role, 3);
    }
    if (priorityByRole.size === 0) priorityByRole.set("B", 1);
    for (const [role, priority] of priorityByRole) {
      playerRoles.push({ player_id: player.id, role, priority, created_at: player.created_at });
    }
  }

  const memberships = [];
  const membershipKeys = new Set();
  for (const membership of source.player_season_memberships) {
    const player = playerById.get(membership.player_id);
    const teamId = teamIds.has(membership.team_id) ? membership.team_id : player?.team_id;
    const seasonId = seasonIds.has(membership.season_id) ? membership.season_id : activeSeason.id;
    if (!player || !teamIds.has(teamId)) continue;
    const key = `${membership.player_id}:${teamId}:${seasonId}`;
    if (membershipKeys.has(key)) continue;
    membershipKeys.add(key);
    memberships.push({
      id: membership.id,
      player_id: membership.player_id,
      team_id: teamId,
      season_id: seasonId,
      shirt_number: Number(player.number),
      status: membership.status === "inactive" ? "inactive" : "active",
      joined_on: datePart(membership.joined_at, datePart(membership.created_at, seasonId === activeSeason.id ? activeSeason.start_date : seasons.find((item) => item.id === seasonId)?.start_date)),
      left_on: membership.left_at ? datePart(membership.left_at) : null,
      created_at: membership.created_at,
      updated_at: membership.updated_at,
    });
  }

  for (const player of source.players) {
    if (!teamIds.has(player.team_id)) continue;
    const hasAnyMembership = memberships.some((membership) => membership.player_id === player.id);
    if (hasAnyMembership) continue;
    memberships.push({
      id: randomUUID(),
      player_id: player.id,
      team_id: player.team_id,
      season_id: activeSeason.id,
      shirt_number: Number(player.number),
      status: "active",
      joined_on: activeSeason.start_date || datePart(player.created_at, datePart(now)),
      left_on: null,
      created_at: player.created_at,
    });
  }

  const matches = [];
  const matchIdMap = new Map();
  const matchById = new Map();
  for (const match of source.matches) {
    const seasonId = seasonIds.has(match.season_id) ? match.season_id : activeSeason.id;
    matchIdMap.set(match.id, match.id);
    matchById.set(match.id, match);
    matches.push({
      id: match.id,
      season_id: seasonId,
      competition_id: competitionBySeasonAndMatch.get(`${seasonId}:${match.id}`) ??
        (teamIds.has(match.team_id)
          ? competitionBySeasonAndTeam.get(`${seasonId}:${match.team_id}`) ?? null
          : null),
      nevobo_match_id: match.nevobo_match_id,
      match_date: match.date,
      match_time: match.time,
      location: match.location,
      home_team: match.home_team,
      away_team: match.away_team,
      home_score: Number(match.home_score ?? 0),
      away_score: Number(match.away_score ?? 0),
      created_at: match.created_at,
    });
  }

  const matchSets = [];
  for (const match of source.matches) {
    for (let setNumber = 1; setNumber <= 5; setNumber += 1) {
      const home = match[`set${setNumber}_home`];
      const away = match[`set${setNumber}_away`];
      if (home == null || away == null) continue;
      matchSets.push({
        match_id: matchIdMap.get(match.id),
        set_number: setNumber,
        home_points: Number(home),
        away_points: Number(away),
        created_at: match.created_at,
      });
    }
  }

  const matchTeamsByKey = new Map();
  const noteByKey = new Map();
  for (const match of source.matches) {
    const home = normalizeName(match.home_team);
    const away = normalizeName(match.away_team);
    const candidateTeams = new Map();
    for (const team of [...(aliasToTeams.get(home) ?? []), ...(aliasToTeams.get(away) ?? [])]) {
      candidateTeams.set(team.id, team);
    }
    if (teamIds.has(match.team_id)) candidateTeams.set(match.team_id, sourceTeamById.get(match.team_id));

    for (const team of candidateTeams.values()) {
      const aliases = [team.nevobo_team_name, team.name].map(normalizeName);
      let side = aliases.includes(home) ? "home" : aliases.includes(away) ? "away" : null;
      if (!side && match.team_id === team.id) {
        side = aliases.some((alias) => alias && home.includes(alias))
          ? "home"
          : aliases.some((alias) => alias && away.includes(alias))
            ? "away"
            : null;
      }
      if (!side) continue;
      const key = `${match.id}:${team.id}`;
      matchTeamsByKey.set(key, {
        match_id: match.id,
        team_id: team.id,
        side,
        included_in_stats: match.included_in_stats !== false,
        created_at: match.created_at,
      });
    }

    if (match.notes?.trim()) {
      const noteTeamId = teamIds.has(match.team_id)
        ? match.team_id
        : [...candidateTeams.keys()].find((teamId) => matchTeamsByKey.has(`${match.id}:${teamId}`));
      if (noteTeamId) {
        noteByKey.set(`${match.id}:${noteTeamId}`, {
          id: randomUUID(),
          match_id: match.id,
          team_id: noteTeamId,
          notes: match.notes,
          created_at: match.created_at,
        });
      }
    }
  }

  const presence = [];
  for (const item of source.match_presence) {
    const player = playerById.get(item.player_id);
    const match = matchById.get(item.match_id);
    const teamId = teamIds.has(player?.team_id) ? player.team_id : match?.team_id;
    if (!teamIds.has(teamId) || !matchIdMap.has(item.match_id)) continue;
    presence.push({
      id: item.id,
      match_id: matchIdMap.get(item.match_id),
      team_id: teamId,
      player_id: item.player_id,
      status: ["present", "uncertain", "absent", "unknown"].includes(item.status)
        ? item.status
        : "unknown",
      created_at: item.created_at,
    });
  }

  const lineups = [];
  for (const item of source.match_lineups) {
    const player = playerById.get(item.player_id);
    const match = matchById.get(item.match_id);
    const teamId = teamIds.has(player?.team_id) ? player.team_id : match?.team_id;
    const role = roleValues(item.role)[0];
    if (!teamIds.has(teamId) || !matchIdMap.has(item.match_id) || !role) continue;
    lineups.push({
      id: item.id,
      match_id: matchIdMap.get(item.match_id),
      team_id: teamId,
      set_number: Number(item.set_number),
      position_index: Number(item.position_index),
      player_id: item.player_id,
      role,
      created_at: item.created_at,
    });
  }

  const setConfigs = [];
  for (const item of source.match_set_config) {
    const match = matchById.get(item.match_id);
    let teamId = teamIds.has(match?.team_id) ? match.team_id : null;
    if (!teamId && match) {
      const homeTeams = aliasToTeams.get(normalizeName(match.home_team)) ?? [];
      const awayTeams = aliasToTeams.get(normalizeName(match.away_team)) ?? [];
      teamId = [...homeTeams, ...awayTeams][0]?.id ?? null;
    }
    if (!teamIds.has(teamId) || !matchIdMap.has(item.match_id)) continue;
    setConfigs.push({
      id: item.id,
      match_id: matchIdMap.get(item.match_id),
      team_id: teamId,
      set_number: Number(item.set_number),
      playing_system: item.playing_system === "SD" ? "SD" : "2S",
      has_libero: Boolean(item.has_libero),
      created_at: item.created_at,
    });
  }

  const graphVisibility = source.team_graph_visibility
    .filter((item) => teamIds.has(item.team_id))
    .map((item) => ({
      id: item.id,
      team_id: item.team_id,
      graph_key: item.graph_key,
      graph_label: item.graph_label,
      placement: ["statistics", "lab", "hidden"].includes(item.placement)
        ? item.placement
        : "statistics",
      sort_order: Number(item.sort_order ?? 0),
      created_at: item.created_at,
      updated_at: item.updated_at,
    }));

  const syncRuns = [];
  for (const setting of source.app_settings) {
    const match = /^last_sync_([0-9a-f-]{36})$/i.exec(setting.key);
    if (!match || !teamIds.has(match[1])) continue;
    const timestamp = validTimestamp(setting.value, setting.updated_at || setting.created_at || now);
    syncRuns.push({
      id: randomUUID(),
      season_id: activeSeason.id,
      team_id: match[1],
      competition_id: competitionBySeasonAndTeam.get(`${activeSeason.id}:${match[1]}`) ?? null,
      status: "success",
      mode: "scheduled",
      match_count: 0,
      message: "Overgenomen uit Hou Stand 1",
      details: { imported: true },
      started_at: timestamp,
      finished_at: timestamp,
    });
  }

  const errorLog = source.error_log
    .filter((item) => !item.team_id || teamIds.has(item.team_id))
    .map((item) => ({
      id: item.id,
      created_at: item.created_at,
      team_id: item.team_id,
      route: item.route,
      source: item.source || "client",
      level: ["info", "warn", "error"].includes(item.level) ? item.level : "error",
      message: item.message,
      stack: item.stack,
      context: item.context,
      user_agent: item.user_agent,
    }));

  const importSecretStage = [];
  for (const team of source.teams) {
    if (!team.access_code) continue;
    importSecretStage.push({
      kind: "team",
      team_id: team.id,
      secret_hash: hashSecret(team.access_code),
    });
  }
  // The old RLS rules may hide the admin row from the public migration key. The
  // caller can supply the already-approved current PIN without storing it here.
  const adminPin =
    source.app_settings.find((setting) => setting.key === "admin_pincode")?.value ??
    process.env.ADMIN_PIN_FALLBACK;
  if (adminPin) {
    importSecretStage.push({ kind: "admin", team_id: null, secret_hash: hashSecret(adminPin) });
  } else {
    console.warn("No admin PIN was available; the admin secret will not be imported.");
  }

  return {
    seasons,
    teams,
    competitions,
    team_season_settings: teamSeasonSettings,
    players,
    player_roles: playerRoles,
    player_season_memberships: memberships,
    matches,
    match_sets: matchSets,
    match_teams: [...matchTeamsByKey.values()],
    match_presence: presence,
    match_lineups: lineups,
    match_set_config: setConfigs,
    match_notes: [...noteByKey.values()],
    team_graph_visibility: graphVisibility,
    sync_runs: syncRuns,
    error_log: errorLog,
    import_secret_stage: importSecretStage,
  };
}

function validateMigration(source, migration) {
  const preservedTables = [
    "seasons",
    "teams",
    "players",
    "player_season_memberships",
    "matches",
    "match_presence",
    "match_lineups",
    "match_set_config",
    "team_graph_visibility",
    "error_log",
  ];

  for (const table of preservedTables) {
    if (migration[table].length !== source[table].length) {
      throw new Error(
        `Validation failed for ${table}: source=${source[table].length}, prepared=${migration[table].length}`,
      );
    }
  }

  const unassignedMatches = migration.matches.filter((match) => !match.competition_id);
  if (unassignedMatches.length > 0) {
    throw new Error(`${unassignedMatches.length} matches could not be assigned to a competition.`);
  }

  const unassignedSettings = migration.team_season_settings.filter((setting) => !setting.competition_id);
  if (unassignedSettings.length > 0) {
    throw new Error(`${unassignedSettings.length} team/season settings lack a competition.`);
  }

  const linkedMatchTeams = new Set(
    migration.match_teams.map((item) => `${item.match_id}:${item.team_id}`),
  );
  const sourceTeamIds = new Set(source.teams.map((team) => team.id));
  const missingExplicitLinks = source.matches.filter(
    (match) => sourceTeamIds.has(match.team_id) && !linkedMatchTeams.has(`${match.id}:${match.team_id}`),
  );
  if (missingExplicitLinks.length > 0) {
    throw new Error(`${missingExplicitLinks.length} explicitly linked team matches lost their team link.`);
  }

  const codedTeams = source.teams.filter((team) => team.access_code).length;
  const stagedTeamSecrets = migration.import_secret_stage.filter((item) => item.kind === "team").length;
  if (codedTeams !== stagedTeamSecrets) {
    throw new Error(`Team code validation failed: source=${codedTeams}, prepared=${stagedTeamSecrets}`);
  }

  const stagedAdminSecrets = migration.import_secret_stage.filter(
    (item) => item.kind === "admin",
  ).length;
  if (!dryRun && stagedAdminSecrets !== 1) {
    throw new Error("Exactly one admin PIN must be prepared for a real import.");
  }
}

const source = {};
for (const table of sourceTables) {
  source[table] = await fetchAll(table);
  console.log(`Read ${table}: ${source[table].length}`);
}

if (!dryRun) await assertTargetState(source);

const migration = buildMigration(source);
validateMigration(source, migration);
const importOrder = [
  "seasons",
  "teams",
  "competitions",
  "team_season_settings",
  "players",
  "player_roles",
  "player_season_memberships",
  "matches",
  "match_sets",
  "match_teams",
  "match_presence",
  "match_lineups",
  "match_set_config",
  "match_notes",
  "team_graph_visibility",
  "sync_runs",
  "error_log",
  "import_secret_stage",
];

if (dryRun) {
  for (const table of importOrder) {
    console.log(`Prepared ${table}: ${migration[table].length}`);
  }
  console.log("Dry run completed successfully; no target data was written.");
} else {
  const startIndex = resumeFrom ? importOrder.indexOf(resumeFrom) : 0;
  if (startIndex < 0) throw new Error(`Unknown resume table: ${resumeFrom}`);
  for (const table of importOrder.slice(startIndex)) {
    await insertRows(table, migration[table]);
  }
  console.log("Data migration completed successfully.");
}
