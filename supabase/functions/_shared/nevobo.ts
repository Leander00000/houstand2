const allowedPageHosts = new Set(["volleybal.nl", "www.volleybal.nl"]);
const allowedApiHost = "api.nevobo.nl";
const sourceCodePattern = /^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*){1,5}$/i;

export interface NevoboSource {
  code: string;
  pageUrl: string | null;
  feedBaseUrl: string;
}

export interface NevoboMatch {
  nevoboMatchId: string;
  date: string;
  time: string | null;
  location: string | null;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  sets: Array<{ setNumber: number; homePoints: number; awayPoints: number }>;
}

interface FeedItem {
  guid: string;
  title: string;
  pubDate: string;
  description: string;
}

function decodeText(value: string) {
  return value
    .replace(/<!\[CDATA\[/g, "")
    .replace(/\]\]>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

export function normalizeTeamName(value: string) {
  return cleanTeamName(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("nl-NL");
}

function cleanTeamName(value: string) {
  return decodeText(value)
    .replace(/^\s*Goedemiddag!\s*-\s*/i, "")
    .replace(/\s*-\s*Goedemiddag!\s*$/i, "")
    .replace(/^\s*(?:ma|di|wo|do|vr|za|zo)\s+/i, "")
    .replace(/^\s*\d{1,2}\s+[a-zà-ÿ]{3,12}\s+\d{1,2}:\d{2}\s*:\s*/i, "")
    .replace(/^\s*\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?\s+\d{1,2}:\d{2}\s*:\s*/i, "")
    .replace(/^\s*\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}\s*:\s*/i, "")
    .replace(/^\s*\d{1,2}:\d{2}\s*:\s*/i, "")
    .replace(/^\s*:\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sourceCodeFromPath(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  if (/^(programma|resultaten)\.rss$/i.test(segments.at(-1) ?? "")) segments.pop();
  const pouleIndex = segments.lastIndexOf("poule");
  if (pouleIndex < 0 || !segments[pouleIndex + 1]) return null;
  return segments.slice(pouleIndex + 1).join("/");
}

export function parseNevoboSource(input: string): NevoboSource {
  const trimmed = input.trim();
  let code: string | null;
  let pageUrl: string | null = null;

  if (sourceCodePattern.test(trimmed)) {
    code = trimmed;
  } else {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error("Gebruik de volledige Volleybal.nl-poulelink; de regiocode ontbreekt.");
    }

    if (parsed.protocol !== "https:") throw new Error("Gebruik een beveiligde Nevobo-link.");
    if (!allowedPageHosts.has(parsed.hostname) && parsed.hostname !== allowedApiHost) {
      throw new Error("Alleen volleybal.nl- en api.nevobo.nl-links zijn toegestaan.");
    }

    code = sourceCodeFromPath(parsed.pathname);
    if (allowedPageHosts.has(parsed.hostname)) {
      parsed.hash = "";
      parsed.search = "";
      pageUrl = parsed.toString().replace(/\/$/, "");
    }
  }

  if (!code || !sourceCodePattern.test(code)) {
    throw new Error("Gebruik de volledige Volleybal.nl-poulelink; de regiocode ontbreekt.");
  }
  const normalizedCode = code.toLocaleLowerCase("nl-NL");
  const encodedPath = normalizedCode.split("/").map(encodeURIComponent).join("/");
  return {
    code: normalizedCode,
    pageUrl,
    feedBaseUrl: `https://${allowedApiHost}/export/poule/${encodedPath}/`,
  };
}

async function fetchText(url: string, label: string) {
  let currentUrl = new URL(url);
  let response: Response | null = null;
  for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
    if (
      currentUrl.protocol !== "https:" ||
      (!allowedPageHosts.has(currentUrl.hostname) && currentUrl.hostname !== allowedApiHost)
    ) {
      throw new Error(`${label} verwees naar een niet-toegestane host.`);
    }
    response = await fetch(currentUrl, {
      headers: { "User-Agent": "HouStand2/1.0" },
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status < 300 || response.status >= 400) break;
    const location = response.headers.get("location");
    if (!location || redirectCount === 3) throw new Error(`${label} bevat te veel omleidingen.`);
    currentUrl = new URL(location, currentUrl);
  }
  if (!response) throw new Error(`${label} kon niet worden opgehaald.`);
  if (!response.ok) throw new Error(`${label} kon niet worden opgehaald (${response.status}).`);
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > 5_000_000) throw new Error(`${label} is onverwacht groot.`);
  const text = await response.text();
  if (text.length > 5_000_000) throw new Error(`${label} is onverwacht groot.`);
  return text;
}

function parseFeed(xml: string) {
  const items: FeedItem[] = [];
  const itemPattern = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let itemMatch: RegExpExecArray | null;
  while ((itemMatch = itemPattern.exec(xml)) !== null) {
    const content = itemMatch[1];
    const value = (tag: string) => {
      const match = content.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return match ? decodeText(match[1]) : "";
    };
    items.push({
      guid: value("guid"),
      title: value("title"),
      pubDate: value("pubDate"),
      description: value("description"),
    });
  }
  return items;
}

function parseTeams(title: string): [string, string] {
  let normalized = cleanTeamName(title);
  const comma = normalized.indexOf(",");
  if (comma >= 0) normalized = normalized.slice(0, comma).trim();
  const separator = normalized.lastIndexOf(" - ");
  if (separator <= 0) return [normalized, ""];
  return [
    cleanTeamName(normalized.slice(0, separator)),
    cleanTeamName(normalized.slice(separator + 3)),
  ];
}

function amsterdamDate(date: Date) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function amsterdamTime(date: Date) {
  return new Intl.DateTimeFormat("nl-NL", {
    timeZone: "Europe/Amsterdam",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function feedMatchId(guid: string) {
  return guid.match(/(\d+)\/?$/)?.[1] ?? guid.trim();
}

function buildMatches(programme: FeedItem[], results: FeedItem[]) {
  const matches = new Map<string, NevoboMatch>();
  const getMatch = (item: FeedItem) => {
    const nevoboMatchId = feedMatchId(item.guid);
    if (!nevoboMatchId) throw new Error("Een wedstrijd zonder Nevobo-ID is overgeslagen.");
    const existing = matches.get(nevoboMatchId);
    if (existing) return existing;
    const [homeTeam, awayTeam] = parseTeams(item.title);
    const created: NevoboMatch & { date: string } = {
      nevoboMatchId,
      date: "",
      time: null,
      location: null,
      homeTeam,
      awayTeam,
      homeScore: 0,
      awayScore: 0,
      sets: [],
    };
    matches.set(nevoboMatchId, created);
    return created;
  };

  for (const item of programme) {
    const match = getMatch(item);
    const [homeTeam, awayTeam] = parseTeams(item.title);
    if (homeTeam) match.homeTeam = homeTeam;
    if (awayTeam) match.awayTeam = awayTeam;
    const date = new Date(item.pubDate);
    if (!Number.isNaN(date.valueOf())) {
      match.date = amsterdamDate(date);
      match.time = amsterdamTime(date);
    }
    const location = item.description.match(/Speellocatie:\s*([^<\r\n]*)/i)?.[1]?.trim();
    if (location) match.location = location;
  }

  for (const item of results) {
    const match = getMatch(item);
    const [homeTeam, awayTeam] = parseTeams(item.title);
    if (homeTeam) match.homeTeam = homeTeam;
    if (awayTeam) match.awayTeam = awayTeam;
    const date = new Date(item.pubDate);
    if (!Number.isNaN(date.valueOf())) {
      match.date = amsterdamDate(date);
      match.time ??= amsterdamTime(date);
    }

    const setText = item.description.match(/Setstanden:\s*([^<\r\n]*)/i)?.[1] ?? "";
    const sets = [...setText.matchAll(/(\d+)\s*[-–]\s*(\d+)/g)]
      .slice(0, 5)
      .map((set, index) => ({
        setNumber: index + 1,
        homePoints: Number(set[1]),
        awayPoints: Number(set[2]),
      }));
    match.sets = sets;
    match.homeScore = sets.filter((set) => set.homePoints > set.awayPoints).length;
    match.awayScore = sets.filter((set) => set.awayPoints > set.homePoints).length;
  }

  return [...matches.values()].filter((match) => match.homeTeam && match.awayTeam && match.date);
}

async function fetchPouleName(source: NevoboSource) {
  if (!source.pageUrl) return null;
  try {
    const html = await fetchText(source.pageUrl, "Poulepagina");
    const title = decodeText(html.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1] ?? "");
    const named = title.match(/^Poule\s+(.+?)\s+-\s+Volleybal/i)?.[1]?.trim();
    return named || title.split(" - ")[0]?.replace(/^Poule\s+/i, "").trim() || null;
  } catch {
    return null;
  }
}

export async function fetchNevoboCompetition(source: NevoboSource) {
  const [programmeXml, resultsXml, pouleName] = await Promise.all([
    fetchText(`${source.feedBaseUrl}programma.rss`, "Programma"),
    fetchText(`${source.feedBaseUrl}resultaten.rss`, "Resultaten"),
    fetchPouleName(source),
  ]);
  const parsed = parseNevoboFeeds(programmeXml, resultsXml);
  return { ...parsed, pouleName };
}

export function parseNevoboFeeds(programmeXml: string, resultsXml: string) {
  if (!/<rss\b/i.test(programmeXml) || !/<channel\b/i.test(programmeXml)) {
    throw new Error("Het Nevobo-programma heeft een onbekend formaat.");
  }
  if (!/<rss\b/i.test(resultsXml) || !/<channel\b/i.test(resultsXml)) {
    throw new Error("De Nevobo-uitslagen hebben een onbekend formaat.");
  }
  const programme = parseFeed(programmeXml);
  const results = parseFeed(resultsXml);
  const matches = buildMatches(programme, results);
  if (matches.length === 0) {
    throw new Error("De Nevobo-feed bevat geen geldige wedstrijden; er is niets gewijzigd.");
  }
  const teamNames = new Map<string, string>();
  for (const match of matches) {
    teamNames.set(normalizeTeamName(match.homeTeam), match.homeTeam);
    teamNames.set(normalizeTeamName(match.awayTeam), match.awayTeam);
  }
  return {
    matches,
    teams: [...teamNames.values()].sort((left, right) => left.localeCompare(right, "nl")),
  };
}
