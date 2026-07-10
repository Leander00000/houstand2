import { useContext } from "react";
import { AuthContext } from "@/providers/AuthContext";

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth moet binnen AuthProvider worden gebruikt.");
  return value;
}
