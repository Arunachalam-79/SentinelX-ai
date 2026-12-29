export const fmtTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour12: false }) : "—");
export const fmtHM = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }) : "—");
export const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "—");
export const fmtDateTime = (iso?: string | null) => (iso ? `${fmtDate(iso)} ${fmtTime(iso)}` : "—");
export function timeAgo(iso?: string | null): string {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
export const titleCase = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
export const initials = (n: string) => n.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
export const STATUS_LABEL: Record<string, string> = { OPEN: "Open", UNDER_INVESTIGATION: "Under investigation", CONTAINED: "Contained", RESOLVED: "Resolved", ACKNOWLEDGED: "Acknowledged", PENDING_APPROVAL: "Pending approval", EXECUTED: "Executed", AUTO_EXECUTED: "Auto-executed", REJECTED: "Rejected", FAILED: "Blocked by policy" };
