import { motion } from "framer-motion";
import { AlertCircle, AlertTriangle, Bot, CheckCircle2, ShieldAlert, TriangleAlert, User } from "lucide-react";
import clsx from "clsx";
import type { ReactNode } from "react";
import type { RiskComponents, Severity } from "../../types";
import { SEV_CLASS, SEV_HEX, getRiskSeverity } from "../../utils/severity";
import { STATUS_LABEL, initials } from "../../utils/format";
import { CountUp } from "../ui";

const SEV_ICON = { LOW: CheckCircle2, MEDIUM: AlertCircle, HIGH: AlertTriangle, CRITICAL: ShieldAlert } as const;
const SEV_TEXT: Record<Severity, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", CRITICAL: "Critical" };

/** Severity is always colour + icon + text (spec §44). */
export function SeverityBadge({ severity, size = "md", plain }: { severity: Severity; size?: "sm" | "md"; plain?: boolean }) {
  const c = SEV_CLASS[severity]; const I = SEV_ICON[severity];
  return (
    <span className={clsx("inline-flex items-center gap-1.5 rounded-md border font-semibold uppercase tracking-wide", c.text, c.bg, c.border, size === "sm" ? "px-1.5 py-px text-[10px]" : "px-2 py-0.5 text-[11px]", severity === "CRITICAL" && !plain && "glow-crit")}>
      <I size={size === "sm" ? 11 : 13} aria-hidden />{SEV_TEXT[severity]}<span className="sr-only"> severity</span>
    </span>
  );
}
export const ThreatBadge = SeverityBadge;
export function StatusPill({ status }: { status: string }) {
  const tone = status === "RESOLVED" || status === "EXECUTED" || status === "AUTO_EXECUTED" ? "text-ok border-ok/30 bg-ok/10" : status === "UNDER_INVESTIGATION" || status === "ACKNOWLEDGED" ? "text-primary border-primary/30 bg-primary/10"
    : status === "CONTAINED" ? "text-ai border-ai/40 bg-ai/10" : status === "REJECTED" || status === "FAILED" ? "text-mute border-line-strong bg-elevated" : status === "PENDING_APPROVAL" ? "text-warn border-warn/30 bg-warn/10" : "text-dim border-line-strong bg-elevated";
  return <span className={clsx("inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide whitespace-nowrap", tone)}>{STATUS_LABEL[status] ?? status}</span>;
}
export const Mono = ({ children, className }: { children: ReactNode; className?: string }) => <span className={clsx("mono text-dim", className)}>{children}</span>;

export function EntityAvatar({ name, type = "user", severity, size = 32 }: { name: string; type?: "user" | "agent"; severity?: Severity; size?: number }) {
  const ring = severity ? SEV_CLASS[severity].border : "border-line-strong";
  return (
    <span style={{ width: size, height: size }} className={clsx("grid shrink-0 place-items-center rounded-lg border bg-elevated text-[11px] font-semibold text-dim", ring, type === "agent" && "text-ai")}>
      {type === "agent" ? <Bot size={size * 0.5} aria-hidden /> : initials(name) || <User size={14} />}
    </span>
  );
}
export function SecuritySignal({ ok, label }: { ok: boolean; label: string }) {
  return <div className="flex items-center gap-2 text-[13px]">{ok ? <CheckCircle2 size={15} className="text-ok" aria-label="Pass" /> : <TriangleAlert size={15} className="text-warn" aria-label="Warning" />}<span className={ok ? "text-dim" : "text-ink"}>{label}</span></div>;
}

/** Reusable risk score. `lg` is the animated arc gauge. Always shows number + text severity. */
export function RiskScore({ score, size = "md", label = true, caption }: { score: number; size?: "sm" | "md" | "lg" | "xl"; label?: boolean; caption?: string }) {
  const sev = getRiskSeverity(score); const col = SEV_HEX[sev]; const c = SEV_CLASS[sev];
  if (size === "sm") return <span className="inline-flex items-center gap-2"><span className={clsx("mono font-semibold tabular-nums", c.text)}>{Math.round(score)}</span>{label && <SeverityBadge severity={sev} size="sm" plain />}</span>;
  if (size === "md") return (
    <div className="flex items-center gap-2.5"><div className="h-1.5 w-16 overflow-hidden rounded-full bg-elevated"><motion.div className="h-full rounded-full" style={{ background: col }} initial={{ width: 0 }} animate={{ width: `${score}%` }} transition={{ duration: .8, ease: "easeOut" }} /></div>
      <span className={clsx("mono font-semibold tabular-nums", c.text)}>{Math.round(score)}</span></div>
  );
  const dim = size === "xl" ? 220 : 168; const r = dim / 2 - 14; const circ = 2 * Math.PI * r; const arc = circ * 0.75;
  return (
    <div className="relative" style={{ width: dim, height: dim }} role="img" aria-label={`Risk score ${Math.round(score)} of 100, ${sev.toLowerCase()}`}>
      <svg viewBox={`0 0 ${dim} ${dim}`} className="absolute inset-0 -rotate-[225deg]">
        <defs><filter id={`g${size}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
        <circle cx={dim / 2} cy={dim / 2} r={r} fill="none" stroke="rgb(var(--border))" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${arc} ${circ}`} />
        {[30, 60, 80].map((t) => { const a = (t / 100) * arc; return <circle key={t} cx={dim / 2} cy={dim / 2} r={r} fill="none" stroke="rgb(var(--bg))" strokeWidth="12" strokeDasharray={`2 ${circ}`} strokeDashoffset={-a} />; })}
        <motion.circle cx={dim / 2} cy={dim / 2} r={r} fill="none" stroke={col} strokeWidth="10" strokeLinecap="round" filter={`url(#g${size})`} strokeDasharray={`${arc} ${circ}`}
          initial={{ strokeDashoffset: arc }} animate={{ strokeDashoffset: arc - (arc * score) / 100 }} transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }} />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <CountUp value={Math.round(score)} className={clsx("font-semibold tabular-nums leading-none", size === "xl" ? "text-6xl" : "text-5xl", c.text)} />
        <div className={clsx("mt-1.5 text-[11px] font-semibold uppercase tracking-[.14em]", c.text)}>{sev}</div>
        {caption && <div className="mt-0.5 text-[10px] uppercase tracking-wider text-mute">{caption}</div>}
      </div>
    </div>
  );
}

const COMP_LABEL: Record<keyof RiskComponents, string> = { identity: "Identity", device: "Device", location: "Location", behavior: "Behavior", threat: "Threat intel", data: "Data" };
export function RiskBreakdown({ components }: { components: Partial<RiskComponents> }) {
  const keys = Object.keys(COMP_LABEL) as (keyof RiskComponents)[];
  return (
    <div className="space-y-2.5">
      {keys.map((k, i) => { const v = components[k] ?? 0; const s = getRiskSeverity(v); return (
        <div key={k} className="grid grid-cols-[88px_1fr_36px] items-center gap-3 text-[13px]">
          <span className="text-dim">{COMP_LABEL[k]}</span>
          <div className="h-2 overflow-hidden rounded-full bg-elevated" role="meter" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={`${COMP_LABEL[k]} risk ${v}`}>
            <motion.div className="h-full rounded-full" style={{ background: SEV_HEX[s] }} initial={{ width: 0 }} animate={{ width: `${v}%` }} transition={{ duration: .7, delay: i * .06, ease: "easeOut" }} />
          </div><span className="mono text-right tabular-nums text-ink">{v}</span>
        </div>); })}
    </div>
  );
}
export function DeviceTrust({ score, trusted }: { score: number; trusted: boolean }) {
  const label = !trusted ? "Untrusted" : score >= 85 ? "Trusted" : score >= 60 ? "Trusted with conditions" : "Low trust";
  const col = !trusted || score < 40 ? SEV_HEX.CRITICAL : score < 60 ? SEV_HEX.MEDIUM : score < 85 ? "#38BDF8" : SEV_HEX.LOW;
  return (
    <div>
      <div className="flex gap-[3px]" role="meter" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100} aria-label={`Device trust ${score}`}>
        {Array.from({ length: 20 }).map((_, i) => <motion.span key={i} className="h-3 flex-1 rounded-[3px]" style={{ background: i < Math.round(score / 5) ? col : "rgb(var(--elevated))" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * .02 }} />)}
      </div>
      <div className="mt-2 flex items-baseline justify-between"><span className="mono text-2xl font-semibold text-ink">{score}</span><span className="text-xs font-medium" style={{ color: col }}>{label}</span></div>
    </div>
  );
}
