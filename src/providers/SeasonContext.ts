import { createContext } from "react";
import type { Season } from "@/domain/models";

export interface SeasonContextValue {
  seasons: Season[];
  selectedSeason: Season | null;
  selectedSeasonId: string | null;
  selectSeason: (seasonId: string) => void;
  isLoading: boolean;
  error: unknown | null;
}

export const SeasonContext = createContext<SeasonContextValue | null>(null);
