import { useMemo } from "react";
import {
  Activity,
  Award,
  BarChart3,
  CalendarDays,
  Crown,
  Flame,
  MapPin,
  Medal,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from "lucide-react";
import { MetricCard } from "@/components/MetricCard";
import { PublicPage } from "@/components/PublicPage";
import { Badge } from "@/components/ui/Badge";
import { PageState } from "@/components/ui/PageState";
import { useMatches, useTeams } from "@/data/queries";
import { buildAssociationStats } from "@/features/association/association-data";
import "@/features/association/association.css";
import { AssociationFactCard } from "@/features/association/AssociationFactCard";
import { relativeSyncTime, useAssociationLastSync } from "@/features/association/useAssociationLastSync";
import { useSeason } from "@/hooks/useSeason";
import { todayInAmsterdam } from "@/lib/dates";
import { isSupabaseConfigured } from "@/lib/supabase";

export function AssociationStatsPage() {
  const { selectedSeasonId } = useSeason();
  const matchesQuery = useMatches(selectedSeasonId);
  const teamsQuery = useTeams(selectedSeasonId);
  const lastSyncQuery = useAssociationLastSync(selectedSeasonId);
  const stats = useMemo(
    () => buildAssociationStats(teamsQuery.data ?? [], matchesQuery.data ?? [], todayInAmsterdam()),
    [matchesQuery.data, teamsQuery.data],
  );
  const lastSync = relativeSyncTime(lastSyncQuery.data);

  if (!isSupabaseConfigured) return <PublicPage title="Hou Stand in cijfers"><PageState type="config" /></PublicPage>;
  if (matchesQuery.isLoading || teamsQuery.isLoading) return <PublicPage title="Hou Stand in cijfers"><PageState type="loading" /></PublicPage>;
  if (matchesQuery.error || teamsQuery.error) return <PublicPage title="Hou Stand in cijfers"><PageState type="error">De verenigingsstatistieken konden niet worden geladen.</PageState></PublicPage>;

  return (
    <PublicPage title="Hou Stand in cijfers" description="Prestaties en leuke weetjes van de hele vereniging.">
      {lastSync ? <p className="association-sync-note">Laatst gesynchroniseerd: {lastSync}</p> : null}

      <div className="metric-grid">
        <MetricCard label="Teams" value={stats.teamCount} />
        <MetricCard label="Gespeeld" value={stats.playedCount} />
        <MetricCard label="Aankomend" value={stats.upcomingCount} />
        <MetricCard label="Sets" value={stats.totalSets} />
      </div>

      <section className="association-section" aria-labelledby="association-performance-heading">
        <h2 className="association-section__heading" id="association-performance-heading">Prestaties</h2>
        <div className="association-facts-grid">
          <AssociationFactCard
            icon={Activity}
            label="Sets W / V"
            value={`${stats.setsWon} – ${stats.setsLost}`}
            description={`${stats.totalSets} sets gespeeld in totaal`}
          />
          <AssociationFactCard
            icon={TrendingUp}
            label="Win-percentage"
            value={`${stats.winPercentage}%`}
            description={`${stats.matchesWon} gewonnen · ${stats.matchesDrawn} gelijk · ${stats.matchesLost} verloren`}
          />
          <AssociationFactCard
            icon={Award}
            label="Beste team"
            value={stats.bestTeam?.teamName ?? "Nog onbekend"}
            description={stats.bestTeam ? `${Math.round(stats.bestTeam.percentage * 100)}% van maximaal (${stats.bestTeam.points}/${stats.bestTeam.maximum} pt)` : "Nog geen gespeelde wedstrijden"}
          />
          <AssociationFactCard
            icon={Medal}
            label="Beste recente vorm"
            value={stats.bestForm?.teamName ?? "Nog onbekend"}
            description={stats.bestForm ? `${stats.bestForm.wins}W · ${stats.bestForm.draws}G · ${stats.bestForm.losses}V in de laatste ${stats.bestForm.sampleSize}` : "Nog geen gespeelde wedstrijden"}
          />
          <AssociationFactCard
            icon={Flame}
            label="Langste winreeks"
            value={stats.longestStreak ? `${stats.longestStreak.count}×` : "–"}
            description={stats.longestStreak?.teamName ?? "Nog geen winreeks"}
          />
        </div>
      </section>

      {stats.topPositions.length ? (
        <section className="association-section" aria-labelledby="association-top-position-heading">
          <div className="glass-card association-position-highlight">
            <h2 className="association-section__heading" id="association-top-position-heading">
              {stats.champions.length ? "Kampioenen en koplopers" : "Hoogste positie"}
            </h2>
            <div className="association-position-list">
              {stats.topPositions.map((position) => (
                <div className={`association-position-row${position.champion ? " association-position-row--champion" : ""}`} key={position.teamId}>
                  <div className="association-position-row__team">
                    <strong>{position.champion ? <Crown size={17} aria-label="Kampioen" /> : <Trophy size={17} aria-hidden="true" />} {position.teamName} {position.champion ? <Badge tone="planning">Kampioen</Badge> : null}</strong>
                    <span>{position.competitionName} · {position.poolSize} teams</span>
                  </div>
                  <div className="association-position-row__metric"><strong>#{position.position}</strong><span>Positie</span></div>
                  <div className="association-position-row__metric"><strong>{position.points}</strong><span>Punten</span></div>
                  <div className="association-position-row__metric"><strong>{position.setsFor - position.setsAgainst > 0 ? "+" : ""}{position.setsFor - position.setsAgainst}</strong><span>Sets</span></div>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {stats.positionSummary ? (
        <section className="association-section" aria-labelledby="association-positions-heading">
          <h2 className="association-section__heading" id="association-positions-heading">Posities in de poule</h2>
          <div className="association-facts-grid">
            <AssociationFactCard icon={Trophy} label="Teams op #1" value={`${stats.positionSummary.first}/${stats.positionSummary.total}`} description="Koplopers in hun eigen poule" />
            <AssociationFactCard icon={Award} label="In de top 3" value={`${stats.positionSummary.topThree}/${stats.positionSummary.total}`} description={`${Math.round((stats.positionSummary.topThree / stats.positionSummary.total) * 100)}% van onze teams`} />
            <AssociationFactCard icon={TrendingUp} label="Bovenste helft" value={`${stats.positionSummary.topHalf}/${stats.positionSummary.total}`} description={`Onderste helft: ${stats.positionSummary.bottomHalf}`} />
            <AssociationFactCard icon={BarChart3} label="Gemiddelde positie" value={stats.positionSummary.average.toFixed(1)} description={`Mediaan: ${stats.positionSummary.median.toFixed(1)}`} />
            <AssociationFactCard icon={Activity} label="Gem. poulegrootte" value={stats.positionSummary.averagePoolSize.toFixed(1)} description="Teams per poule waarin Hou Stand speelt" />
            <AssociationFactCard icon={Crown} label="Kampioenen" value={stats.champions.length} description={stats.champions.length ? stats.champions.map((position) => position.teamName).join(" · ") : "Nog niet definitief"} />
          </div>

          <div className="association-position-list" aria-label="Alle pouleposities van Hou Stand">
            {stats.positions.map((position) => (
              <div className={`association-position-row${position.champion ? " association-position-row--champion" : ""}`} key={position.teamId}>
                <div className="association-position-row__team">
                  <strong>{position.teamName} {position.champion ? <Badge tone="planning">Kampioen</Badge> : null}</strong>
                  <span>{position.competitionName}</span>
                </div>
                <div className="association-position-row__metric"><strong>#{position.position}</strong><span>Van {position.poolSize}</span></div>
                <div className="association-position-row__metric"><strong>{position.points}</strong><span>Punten</span></div>
                <div className="association-position-row__metric"><strong>{position.played}</strong><span>Wed.</span></div>
              </div>
            ))}
          </div>
          <div className="association-distribution" aria-label="Verdeling over pouleposities">
            {stats.positionDistribution.map((item) => <span key={item.position}>#{item.position}: {item.count} team{item.count === 1 ? "" : "s"}</span>)}
          </div>
        </section>
      ) : null}

      <section className="association-section" aria-labelledby="association-facts-heading">
        <h2 className="association-section__heading" id="association-facts-heading">Leuke weetjes</h2>
        <div className="association-facts-grid">
          <AssociationFactCard
            icon={CalendarDays}
            label="Drukste speeldag"
            value={stats.busiestDay?.day ?? "Nog onbekend"}
            description={stats.busiestDay ? `${stats.busiestDay.count} wedstrijden gepland of gespeeld` : undefined}
          />
          <AssociationFactCard
            icon={MapPin}
            label="Meest gespeelde locatie"
            value={stats.busiestLocation?.name ?? "Nog onbekend"}
            description={stats.busiestLocation ? `${stats.busiestLocation.count} wedstrijden` : undefined}
          />
          <AssociationFactCard
            icon={Zap}
            label="Grootste overwinning"
            value={stats.biggestWin ? `${stats.biggestWin.difference > 0 ? "+" : ""}${stats.biggestWin.difference} pt` : "Nog onbekend"}
            description={stats.biggestWin ? `${stats.biggestWin.teamName} vs ${stats.biggestWin.opponent}` : undefined}
          />
          <AssociationFactCard
            icon={Target}
            label="Spannendste lange wedstrijd"
            value={stats.closestLongMatch ? `${stats.closestLongMatch.difference} pt verschil` : "Nog onbekend"}
            description={stats.closestLongMatch ? `${stats.closestLongMatch.teamName} vs ${stats.closestLongMatch.opponent}` : "Minimaal vier gespeelde sets"}
          />
          <AssociationFactCard icon={BarChart3} label="Totaal sets gespeeld" value={stats.totalSets} description={`Verdeeld over ${stats.playedCount} wedstrijden`} />
        </div>
      </section>
    </PublicPage>
  );
}
