import { useAuth } from "../stores/auth";
import type { Me } from "../types";

const BASE = "/api/v1";
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }

function friendly(status: number, detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (status === 422) return "Some of the values you entered are not valid.";
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status >= 500) return "The security service is temporarily unavailable.";
  return "The request could not be completed.";
}

let refreshing: Promise<boolean> | null = null;
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${BASE}/auth/refresh`, { method: "POST", credentials: "same-origin" })
    .then(async (r) => {
      if (!r.ok) return false;
      const d = await r.json();
      useAuth.getState().setSession(d.access_token, d.user as Me);
      return true;
    }).catch(() => false).finally(() => { refreshing = null; });
  return refreshing;
}

interface Opts { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined | null>; noAuth?: boolean }
export async function api<T = any>(path: string, opts: Opts = {}, retry = true): Promise<T> {
  const qs = opts.query ? "?" + new URLSearchParams(Object.entries(opts.query).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)])).toString() : "";
  const token = useAuth.getState().token;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${qs}`, {
      method: opts.method ?? (opts.body ? "POST" : "GET"), credentials: "same-origin",
      headers: { ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(token && !opts.noAuth ? { Authorization: `Bearer ${token}` } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch { throw new ApiError(0, "Cannot reach the SentinelX service. Check that the backend is running."); }
  if (res.status === 401 && retry && !opts.noAuth && !path.startsWith("/auth/")) {
    if (await refreshSession()) return api<T>(path, opts, false);
    useAuth.getState().clear();
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, friendly(res.status, data?.detail));
  return data as T;
}
