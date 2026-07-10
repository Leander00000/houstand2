import { useContext } from "react";
import { SeasonContext } from "@/providers/SeasonContext";

export function useSeason() {
  const value = useContext(SeasonContext);
  if (!value) throw new Error("useSeason moet binnen SeasonProvider worden gebruikt.");
  return value;
}
