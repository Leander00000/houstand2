import { useRef, useState } from "react";
import { toBlob } from "html-to-image";
import { Download, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import type { Match } from "@/domain/models";
import type { EditableLineupSet, MatchPlayer, PresenceByPlayer } from "@/features/match-detail/types";
import { formatShortDate, formatTime } from "@/lib/dates";

interface MatchShareSummaryProps {
  match: Match;
  matchNumber: number;
  isHome: boolean;
  players: MatchPlayer[];
  presence: PresenceByPlayer;
  lineups: EditableLineupSet[];
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function MatchShareSummary({ match, matchNumber, isHome, players, presence, lineups }: MatchShareSummaryProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [generating, setGenerating] = useState(false);
  const playerById = new Map(players.map((player) => [player.id, player]));
  const visibleLineups = lineups.filter((set) => set.positions.some((position) => position.playerId));
  const presentPlayers = players.filter((player) => presence[player.id] === "present");
  const opponent = isHome ? match.away_team : match.home_team;
  const filename = `wedstrijd-${opponent.toLowerCase().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "samenvatting"}.png`;

  const generate = async () => {
    if (!cardRef.current) return null;
    setGenerating(true);
    try {
      return await toBlob(cardRef.current, {
        backgroundColor: "#0f1729",
        cacheBust: true,
        pixelRatio: 2,
      });
    } catch {
      toast.error("De wedstrijdafbeelding kon niet worden gemaakt.");
      return null;
    } finally {
      setGenerating(false);
    }
  };

  const download = async () => {
    const blob = await generate();
    if (!blob) return;
    saveBlob(blob, filename);
    toast.success("Wedstrijdafbeelding gedownload.");
  };

  const share = async () => {
    const blob = await generate();
    if (!blob) return;
    const file = new File([blob], filename, { type: "image/png" });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `${match.home_team} – ${match.away_team}` });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    saveBlob(blob, filename);
    toast.success("Delen wordt niet ondersteund; de afbeelding is gedownload.");
  };

  return (
    <>
      <div className="match-share-actions">
        <Button variant="secondary" size="small" disabled={generating} onClick={() => void download()}><Download size={16} aria-hidden="true" /> {generating ? "Maken…" : "Download afbeelding"}</Button>
        <Button variant="secondary" size="small" disabled={generating} onClick={() => void share()}><Share2 size={16} aria-hidden="true" /> Deel</Button>
      </div>

      <div className="match-share-canvas" aria-hidden="true" ref={cardRef}>
        <header>
          <small>Wedstrijd #{matchNumber} · {isHome ? "Thuis" : "Uit"}</small>
          <span>{formatShortDate(match.match_date)} · {formatTime(match.match_time)}{match.location ? ` · ${match.location}` : ""}</span>
        </header>
        <div className="match-share-score">
          <strong>{match.home_team}</strong>
          <span>{match.home_score}–{match.away_score}</span>
          <strong>{match.away_team}</strong>
        </div>

        {visibleLineups.length > 0 ? (
          <section>
            <h2>Opstellingen</h2>
            <div className="match-share-lineups">
              {visibleLineups.map((set) => (
                <div className="match-share-set" key={set.setNumber}>
                  <h3>Set {set.setNumber}</h3>
                  <div>
                    {set.positions.map((position) => {
                      const player = position.playerId ? playerById.get(position.playerId) : undefined;
                      return <span className={`role-${position.role}`} key={position.positionIndex}><small>{position.role}</small><strong>{player?.name.split(" ")[0] ?? "–"}</strong></span>;
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {visibleLineups.length > 0 && presentPlayers.length > 0 ? (
          <section>
            <h2>Speeltijd overzicht</h2>
            <div className="match-share-playtime">
              {presentPlayers.map((player) => {
                const setNumbers = visibleLineups.filter((set) => set.positions.some((position) => position.playerId === player.id)).map((set) => set.setNumber);
                return <div key={player.id}><span>{player.name}</span><strong>{setNumbers.length > 0 ? setNumbers.join(" · ") : "–"} <small>{setNumbers.length}/{visibleLineups.length}</small></strong></div>;
              })}
            </div>
          </section>
        ) : null}
        <footer>Hou Stand · Court Data Pal</footer>
      </div>
    </>
  );
}
