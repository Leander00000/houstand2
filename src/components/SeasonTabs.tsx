import { Badge } from "@/components/ui/Badge";
import { useSeason } from "@/hooks/useSeason";

export function SeasonTabs() {
  const { seasons, selectedSeasonId, selectSeason, isLoading, error } = useSeason();

  if (error) return <p className="form-error" role="alert">De seizoenen konden niet worden geladen.</p>;
  if (isLoading || seasons.length < 2) return null;

  return (
    <div className="season-tabs-wrap">
      <div className="season-tabs" role="group" aria-label="Kies seizoen">
        {seasons.map((season) => (
          <button
            key={season.id}
            type="button"
            className="season-tab"
            aria-pressed={season.id === selectedSeasonId}
            onClick={() => selectSeason(season.id)}
          >
            {season.name}
            <Badge tone={season.status}>{season.status === "active" ? "Actief" : season.status === "archived" ? "Archief" : "Planning"}</Badge>
          </button>
        ))}
      </div>
    </div>
  );
}
