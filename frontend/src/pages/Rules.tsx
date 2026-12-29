import { ChevronDown, Save } from "lucide-react";
import { useState } from "react";
import clsx from "clsx";
import { SeverityBadge } from "../components/security";
import { Card, ErrorState, PageHeader, Sk, Toggle } from "../components/ui";
import { useAct, useRules } from "../hooks/queries";
import { api } from "../services/api";
import { useAuth } from "../stores/auth";
import { useUi } from "../stores/ui";
import type { Rule } from "../types";
import { timeAgo } from "../utils/format";

function RuleCard({ r, admin }: { r: Rule; admin: boolean }) {
  const toast = useUi((s) => s.toast); const [open, setOpen] = useState(false); const [cfg, setCfg] = useState<Record<string, string>>(Object.fromEntries(Object.entries(r.config).map(([k, v]) => [k, String(v)])));
  const dirty = Object.entries(r.config).some(([k, v]) => String(v) !== cfg[k]);
  const patch = useAct((b: { enabled?: boolean; config?: Record<string, number> }) => api(`/rules/${r.id}`, { method: "PATCH", body: b }), ["rules", "audit"]);
  const fail = (e: Error) => toast({ title: "Could not update rule", body: e.message });
  return (
    <Card spot={false} className={clsx("card-pad transition-opacity", !r.enabled && "opacity-70")}>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2.5"><h3 className="font-semibold text-ink">{r.title}</h3><SeverityBadge severity={r.severity} size="sm" plain /><span className="mono text-[11px] text-mute">{r.id}</span></div>
          <p className="mt-1 text-[13px] text-dim">{r.description}</p><div className="mt-2 text-xs text-mute">{r.mitre}</div></div>
        <div className="flex items-center gap-4"><div className="text-right text-xs"><div className="mono text-base font-semibold text-ink">{r.trigger_count}</div><div className="text-mute">{r.last_triggered ? `last ${timeAgo(r.last_triggered)}` : "never fired"}</div></div>
          <Toggle checked={r.enabled} disabled={!admin || patch.isPending} label={`${r.enabled ? "Disable" : "Enable"} ${r.title}`} onChange={(v) => patch.mutate({ enabled: v }, { onSuccess: () => toast({ title: `${r.title} ${v ? "enabled" : "disabled"}` }), onError: fail })} /></div>
      </div>
      <button onClick={() => setOpen(!open)} className="mt-3 inline-flex items-center gap-1 text-xs text-primary" aria-expanded={open}><ChevronDown size={13} className={clsx("transition-transform", open && "rotate-180")} />Thresholds and history</button>
      {open && <div className="mt-3 space-y-4 border-t border-line pt-4">
        {!!Object.keys(r.config).length ? <div className="flex flex-wrap items-end gap-4">{Object.keys(r.config).map((k) => <label key={k} className="text-xs text-mute">{k.replace(/_/g, " ")}<input className="input mono mt-1 !w-32" inputMode="decimal" value={cfg[k]} disabled={!admin} onChange={(e) => setCfg({ ...cfg, [k]: e.target.value })} /></label>)}
          {admin && <button className="btn-primary" disabled={!dirty || patch.isPending} onClick={() => patch.mutate({ config: Object.fromEntries(Object.entries(cfg).map(([k, v]) => [k, Number(v)])) }, { onSuccess: () => toast({ title: "Thresholds saved", body: "Change recorded in the audit trail" }), onError: fail })}><Save size={14} />Save</button>}</div> : <p className="text-[13px] text-dim">This rule has no tunable thresholds.</p>}
        {!admin && <p className="text-xs text-mute">Only administrators can change detection rules.</p>}
        <div><div className="label mb-2">Recent triggers</div>{r.history.length ? r.history.map((a) => <div key={a.id} className="flex justify-between gap-3 py-1 text-[13px]"><span className="truncate text-dim">{a.entity}</span><span className="text-mute">{timeAgo(a.created_at)}</span></div>) : <p className="text-[13px] text-mute">No alerts yet.</p>}</div></div>}
    </Card>
  );
}
export default function Rules() {
  const r = useRules(); const admin = useAuth((s) => s.user?.is_admin) ?? false;
  return (<><PageHeader title="Detection rules" sub="Deterministic detections behind every alert, with MITRE ATT&CK mapping where a real technique exists." />
    {r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : <div className="space-y-3">{!r.data ? [0, 1, 2, 3].map((i) => <Sk key={i} className="h-28" />) : r.data.items.map((x) => <RuleCard key={x.id} r={x} admin={admin} />)}</div>}</>);
}
