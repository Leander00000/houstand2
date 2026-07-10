import { useState, type PropsWithChildren } from "react";
import { useSeasons } from "@/data/queries";
import { SeasonContext } from "@/providers/SeasonContext";

const STORAGE_KEY = "houstand2:selected-season";

function storedSeasonId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function SeasonProvider({ children }: PropsWithChildren) {
  const seasonsQuery = useSeasons();
  const seasons = seasonsQuery.data ?? [];
  const [preferredSeasonId, setPreferredSeasonId] = useState(storedSeasonId);
  const preferredSeason = seasons.find((season) => season.id === preferredSeasonId);
  const activeSeason = seasons.find((season) => season.status === "active");
  const selectedSeason = preferredSeason ?? activeSeason ?? seasons[0] ?? null;

  const selectSeason = (seasonId: string) => {
    setPreferredSeasonId(seasonId);
    try {
      window.localStorage.setItem(STORAGE_KEY, seasonId);
    } catch {
      // A blocked localStorage should not prevent season navigation.
    }
  };

  return (
    <SeasonContext.Provider
      value={{
        seasons,
        selectedSeason,
        selectedSeasonId: selectedSeason?.id ?? null,
        selectSeason,
        isLoading: seasonsQuery.isLoading,
        error: seasonsQuery.error,
      }}
    >
      {children}
    </SeasonContext.Provider>
  );
}
