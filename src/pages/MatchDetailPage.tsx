import { useMemo, useState } from "react";
import { Archive } from "lucide-react";
import { useParams } from "react-router-dom";
import { TeamPage } from "@/components/TeamPage";
import { PageState } from "@/components/ui/PageState";
import type { Match, PlayerMembership } from "@/domain/models";
import { LineupEditor } from "@/features/match-detail/LineupEditor";
import { buildEditableLineups } from "@/features/match-detail/logic";
import { MatchHeader } from "@/features/match-detail/MatchHeader";
import { MatchNotesEditor } from "@/features/match-detail/MatchNotesEditor";
import { MatchShareSummary } from "@/features/match-detail/MatchShareSummary";
import { OpponentPreview } from "@/features/match-detail/OpponentPreview";
import { PresenceAndReadiness } from "@/features/match-detail/PresenceAndReadiness";
import type {
  EditableLineupSet,
  MatchDetailRecord,
  MatchPlayer,
  PlayingSystem,
  PresenceByPlayer,
  TeamMatchNote,
} from "@/features/match-detail/types";
import { useMatchDetailData } from "@/features/match-detail/useMatchDetailData";
import "@/features/match-detail/match-detail.css";

function toMatchPlayers(memberships: PlayerMembership[], matchDate: string): MatchPlayer[] {
  return memberships
    .filter((membership) => membership.joined_on <= matchDate && (!membership.left_on || membership.left_on >= matchDate))
    .flatMap((membership) => {
      const player = membership.players;
      if (!player) return [];
      const name = [player.first_name, player.last_name].filter(Boolean).join(" ");
      return [{
        id: player.id,
        name,
        shirtNumber: membership.shirt_number,
        gender: player.gender,
        roles: [...(player.player_roles ?? [])]
          .sort((left, right) => left.priority - right.priority || left.role.localeCompare(right.role))
          .map(({ role, priority }) => ({ role, priority })),
      } satisfies MatchPlayer];
    })
    .sort((left, right) => left.shirtNumber - right.shirtNumber || left.name.localeCompare(right.name, "nl"));
}

interface MatchWorkspaceProps {
  match: MatchDetailRecord;
  teamId: string;
  ownTeamName: string;
  opponent: string;
  isHome: boolean;
  matchNumber: number;
  previousMatchId?: string;
  nextMatchId?: string;
  poolMatches: Match[];
  notes: TeamMatchNote[];
  players: MatchPlayer[];
  initialPresence: PresenceByPlayer;
  initialLineups: EditableLineupSet[];
  defaultSystem: PlayingSystem;
  defaultHasLibero: boolean;
  minFemale: number;
  teamNames: string[];
  readOnly: boolean;
}

function MatchWorkspace({
  match,
  teamId,
  ownTeamName,
  opponent,
  isHome,
  matchNumber,
  previousMatchId,
  nextMatchId,
  poolMatches,
  notes,
  players,
  initialPresence,
  initialLineups,
  defaultSystem,
  defaultHasLibero,
  minFemale,
  teamNames,
  readOnly,
}: MatchWorkspaceProps) {
  const [presence, setPresence] = useState(initialPresence);
  const [shareLineups, setShareLineups] = useState(initialLineups);
  const currentNotes = notes.find((note) => note.match_id === match.id)?.notes ?? "";

  return (
    <div className="match-detail-content">
      {readOnly ? <div className="match-archive-notice"><Archive size={17} aria-hidden="true" /> Dit archiefseizoen is alleen-lezen. Je kunt de wedstrijd en deelkaart nog wel bekijken.</div> : null}
      <MatchHeader
        match={match}
        ownTeamName={ownTeamName}
        matchNumber={matchNumber}
        teamId={teamId}
        previousMatchId={previousMatchId}
        nextMatchId={nextMatchId}
      />
      <MatchShareSummary match={match} matchNumber={matchNumber} isHome={isHome} players={players} presence={presence} lineups={shareLineups} />
      <OpponentPreview teamId={teamId} ownTeamName={ownTeamName} opponent={opponent} match={match} poolMatches={poolMatches} notes={notes} />
      <MatchNotesEditor matchId={match.id} teamId={teamId} seasonId={match.season_id} initialNotes={currentNotes} readOnly={readOnly} />
      <PresenceAndReadiness
        matchId={match.id}
        teamId={teamId}
        players={players}
        presence={presence}
        setPresence={setPresence}
        playingSystem={defaultSystem}
        hasLibero={defaultHasLibero}
        minFemale={minFemale}
        teamNames={teamNames}
        readOnly={readOnly}
      />
      <LineupEditor
        matchId={match.id}
        teamId={teamId}
        players={players}
        presence={presence}
        initialSets={initialLineups}
        defaultSystem={defaultSystem}
        defaultHasLibero={defaultHasLibero}
        minFemale={minFemale}
        readOnly={readOnly}
        onLineupsChange={setShareLineups}
      />
    </div>
  );
}

export function MatchDetailPage() {
  const { teamId = "", matchId = "" } = useParams<{ teamId: string; matchId: string }>();
  const data = useMatchDetailData(matchId, teamId);
  const match = data.matchQuery.data;
  const team = data.teamQuery.data;
  const setting = team?.team_season_settings?.[0];
  const players = useMemo(() => match ? toMatchPlayers(data.membershipsQuery.data ?? [], match.match_date) : [], [data.membershipsQuery.data, match]);
  const presence = useMemo(() => Object.fromEntries([
    ...players.map((player) => [player.id, "unknown"] as const),
    ...(data.presenceQuery.data ?? []).map((row) => [row.player_id, row.status] as const),
  ]) as PresenceByPlayer, [data.presenceQuery.data, players]);

  if (data.isLoading) return <TeamPage title="Wedstrijddetail" showSeasonTabs={false}><PageState type="loading" /></TeamPage>;
  if (data.isError) return <TeamPage title="Wedstrijddetail" showSeasonTabs={false}><PageState type="error">De wedstrijdgegevens konden niet worden geladen.</PageState></TeamPage>;
  if (!match) return <TeamPage title="Wedstrijddetail" showSeasonTabs={false}><PageState type="empty">Deze wedstrijd bestaat niet of hoort niet bij dit team.</PageState></TeamPage>;
  if (!team || !setting) return <TeamPage title="Wedstrijddetail" showSeasonTabs={false}><PageState type="config">De teaminstellingen voor dit seizoen ontbreken.</PageState></TeamPage>;

  const teamSide = match.match_teams.find((row) => row.team_id === teamId)?.side;
  const isHome = teamSide ? teamSide === "home" : match.home_team === (setting.nevobo_team_name ?? team.name);
  const ownTeamName = isHome ? match.home_team : match.away_team;
  const opponent = isHome ? match.away_team : match.home_team;
  const teamMatches = data.teamMatchesQuery.data ?? [];
  const matchIndex = teamMatches.findIndex((candidate) => candidate.id === match.id);
  const poolMatches = (data.poolMatchesQuery.data ?? []).filter((candidate) => candidate.competition_id === match.competition_id);
  const initialLineups = buildEditableLineups(
    setting.set_count,
    setting.playing_system,
    setting.has_libero,
    data.lineupsQuery.data ?? [],
    data.configsQuery.data ?? [],
  );
  const readOnly = data.seasonQuery.data?.status === "archived";

  return (
    <TeamPage
      title="Wedstrijddetail"
      eyebrow={data.seasonQuery.data?.name}
      description={readOnly ? "Wedstrijdvoorbereiding en opstellingen uit het archief." : "Aanwezigheid, voorbereiding, opstellingen en deelkaart."}
      showSeasonTabs={false}
    >
      <MatchWorkspace
        key={match.id}
        match={match}
        teamId={teamId}
        ownTeamName={ownTeamName}
        opponent={opponent}
        isHome={isHome}
        matchNumber={matchIndex >= 0 ? matchIndex + 1 : 1}
        previousMatchId={matchIndex > 0 ? teamMatches[matchIndex - 1]?.id : undefined}
        nextMatchId={matchIndex >= 0 && matchIndex < teamMatches.length - 1 ? teamMatches[matchIndex + 1]?.id : undefined}
        poolMatches={poolMatches}
        notes={data.notesQuery.data ?? []}
        players={players}
        initialPresence={presence}
        initialLineups={initialLineups}
        defaultSystem={setting.playing_system}
        defaultHasLibero={setting.has_libero}
        minFemale={setting.min_female}
        teamNames={[team.name, setting.nevobo_team_name ?? ownTeamName]}
        readOnly={readOnly}
      />
    </TeamPage>
  );
}
