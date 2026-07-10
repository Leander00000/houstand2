import { createContext } from "react";

export type AccessRole = "team" | "admin" | null;

export interface AccessState {
  role: AccessRole;
  teamId: string | null;
  expiresAt: string | null;
  loading: boolean;
  verifyTeam: (teamId: string, code: string) => Promise<void>;
  verifyAdmin: (pin: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AccessState | null>(null);
