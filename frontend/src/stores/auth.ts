import { create } from "zustand";
import type { Me } from "../types";

interface AuthState {
  token: string | null; user: Me | null; status: "unknown" | "authed" | "anon";
  setSession: (token: string, user: Me) => void; clear: () => void;
}
/** Access token lives in memory only. The refresh token is an httpOnly cookie the page cannot read. */
export const useAuth = create<AuthState>((set) => ({
  token: null, user: null, status: "unknown",
  setSession: (token, user) => set({ token, user, status: "authed" }),
  clear: () => set({ token: null, user: null, status: "anon" }),
}));
