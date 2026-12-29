import { Activity, Bot, DatabaseZap, FileText, KeyRound, LogIn, LogOut, ShieldAlert, ShieldX, UserCog, type LucideIcon } from "lucide-react";
import type { SecEvent } from "../types";

export function describeEvent(e: SecEvent): string {
  const m = e.metadata ?? {};
  switch (e.event_type) {
    case "LOGIN": return m.new_device ? "Successful login from new device" : `Successful login · ${e.city}`;
    case "LOGIN_FAILURE": return "Failed login attempt";
    case "MFA_FAILURE": return "MFA verification failed";
    case "LOGOUT": return "Session ended";
    case "ROLE_CHANGED": return `Role changed ${m.old_role ?? "?"} → ${m.new_role ?? "?"}`;
    case "PERMISSION_CHANGED": return "Permissions changed";
    case "API_REQUEST": return m.rate_per_hr ? `API activity ${Math.round(m.rate_per_hr)}/hr` : "API request";
    case "DATA_TRANSFER": return `Data transfer ${((m.mb ?? 0) / 1024).toFixed(1)} GB (synthetic)`;
    case "AGENT_ACTION": return `${e.action} ${e.result === "blocked" ? "blocked" : "allowed"}`;
    case "FILE_ACCESS": return "File access";
    case "CLOUD_API_CALL": return "Cloud API call";
    default: return e.event_type.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  }
}
export const EVENT_ICON: Record<string, LucideIcon> = { LOGIN: LogIn, LOGIN_FAILURE: ShieldX, MFA_FAILURE: KeyRound, LOGOUT: LogOut, ROLE_CHANGED: UserCog, PERMISSION_CHANGED: UserCog, API_REQUEST: Activity, DATA_TRANSFER: DatabaseZap, AGENT_ACTION: Bot, FILE_ACCESS: FileText, CLOUD_API_CALL: Activity };
export const EventFallback = ShieldAlert;
export const EVENT_TYPES = ["LOGIN", "LOGIN_FAILURE", "MFA_FAILURE", "ROLE_CHANGED", "PERMISSION_CHANGED", "API_REQUEST", "DATA_TRANSFER", "AGENT_ACTION", "FILE_ACCESS", "CLOUD_API_CALL", "LOGOUT"];
