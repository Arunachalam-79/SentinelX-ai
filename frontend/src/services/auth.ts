import { api, refreshSession } from "./api";
import { useAuth } from "../stores/auth";
import type { Me } from "../types";

export type LoginResult = { mfa_required: true; mfa_token: string } | { mfa_required?: false; access_token: string; user: Me };
export const login = (email: string, password: string) => api<LoginResult>("/auth/login", { body: { email, password }, noAuth: true });
export const verifyMfa = (mfa_token: string, code: string) => api<{ access_token: string; user: Me }>("/auth/mfa/verify", { body: { mfa_token, code }, noAuth: true });
export const logout = async () => { try { await api("/auth/logout", { method: "POST", body: {} , noAuth: true}); } finally { useAuth.getState().clear(); } };
export const bootstrap = async () => { if (!(await refreshSession())) useAuth.getState().clear(); };
