import type { Severity } from "../types";

/** Single source of truth (spec §45): 0-30 LOW, 31-60 MEDIUM, 61-80 HIGH, 81-100 CRITICAL */
export function getRiskSeverity(score: number): Severity {
  const s = Math.round(score);
  return s <= 30 ? "LOW" : s <= 60 ? "MEDIUM" : s <= 80 ? "HIGH" : "CRITICAL";
}
export const SEV_ORDER: Severity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
export const SEV_HEX: Record<Severity, string> = { LOW: "#22C55E", MEDIUM: "#F59E0B", HIGH: "#FB923C", CRITICAL: "#EF4444" };
export const SEV_CLASS: Record<Severity, { text: string; bg: string; border: string; dot: string }> = {
  LOW: { text: "text-ok", bg: "bg-ok/10", border: "border-ok/30", dot: "bg-ok" },
  MEDIUM: { text: "text-warn", bg: "bg-warn/10", border: "border-warn/30", dot: "bg-warn" },
  HIGH: { text: "text-orange", bg: "bg-orange/10", border: "border-orange/30", dot: "bg-orange" },
  CRITICAL: { text: "text-danger", bg: "bg-danger/12", border: "border-danger/40", dot: "bg-danger" },
};
