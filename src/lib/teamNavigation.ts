const RETURN_ORIGIN = "https://houstand.local";
const TEAM_PAGES = new Set([
  "dashboard",
  "stand",
  "spelers",
  "aanwezigheid",
  "tegenstanders",
  "statistieken",
  "experiment",
  "beheer",
  "voorspeller",
]);

interface TeamLoginState {
  from?: unknown;
}

export function getTeamLoginDestination(teamId: string, state: unknown): string {
  const fallback = `/team/${encodeURIComponent(teamId)}/dashboard`;
  if (!teamId || !state || typeof state !== "object") return fallback;

  const from = (state as TeamLoginState).from;
  if (typeof from !== "string" || !from.startsWith("/") || from.startsWith("//")) return fallback;

  try {
    const destination = new URL(from, RETURN_ORIGIN);
    if (destination.origin !== RETURN_ORIGIN) return fallback;

    const teamBase = `/team/${encodeURIComponent(teamId)}/`;
    if (!destination.pathname.startsWith(teamBase)) return fallback;

    const segments = destination.pathname.slice(teamBase.length).split("/").filter(Boolean);
    const isMatchPage = segments[0] === "wedstrijden" && (segments.length === 1 || segments.length === 2);
    const isKnownTeamPage = segments.length === 1 && TEAM_PAGES.has(segments[0]);
    if (!isMatchPage && !isKnownTeamPage) return fallback;

    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return fallback;
  }
}
