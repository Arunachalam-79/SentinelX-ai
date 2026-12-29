import { Globe2, Loader2, Search } from "lucide-react";
import { useState } from "react";
import { motion } from "framer-motion";
import { Card, CardHeader, ErrorState, PageHeader, Sk } from "../components/ui";
import { DataTable } from "../components/ui/DataTable";
import { useAct, useIntelRecent } from "../hooks/queries";
import { api } from "../services/api";
import { fmtDate } from "../utils/format";
import type { Severity } from "../types";
import { SEV_CLASS } from "../utils/severity";
import clsx from "clsx";

const REP: Record<string, { sev: Severity | null; label: string }> = { MALICIOUS: { sev: "CRITICAL", label: "Malicious" }, SUSPICIOUS: { sev: "HIGH", label: "Suspicious" }, CLEAN: { sev: "LOW", label: "Clean" }, UNKNOWN: { sev: null, label: "Unknown" } };
export const RepBadge = ({ rep }: { rep: string }) => { const r = REP[rep] ?? REP.UNKNOWN; const c = r.sev ? SEV_CLASS[r.sev] : null; return <span className={clsx("inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide", c ? `${c.text} ${c.bg} ${c.border}` : "border-line-strong bg-elevated text-dim")}>{r.label}</span>; };

export default function ThreatIntel() {
  const [q, setQ] = useState(""); const [err, setErr] = useState(""); const recent = useIntelRecent();
  const look = useAct((v: string) => api<any>("/intel/lookup", { query: { q: v } }));
  const go = (v: string) => { setErr(""); if (v.trim().length < 3) return; look.mutate(v.trim(), { onError: (e) => setErr(e.message) }); };
  const r = look.data;
  return (
    <>
      <PageHeader title="Threat intelligence" sub="Look up an IP address, domain or file hash. This build uses a synthetic provider: no external lookups are made and no keys are stored in the browser." />
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <Card spot={false} className="card-pad">
            <form onSubmit={(e) => { e.preventDefault(); go(q); }} className="flex gap-2"><div className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input value={q} onChange={(e) => setQ(e.target.value)} className="input !h-11 pl-10 mono" placeholder="203.0.113.42, example.com or a SHA-256 hash" aria-label="Indicator to look up" maxLength={160} /></div><button className="btn-primary !h-11" disabled={look.isPending}>{look.isPending ? <Loader2 size={15} className="animate-spin" /> : <Globe2 size={15} />}Look up</button></form>
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-mute">Try: {["203.0.113.42", "198.51.100.30", "login-sentinelx-verify.example", "8.8.8.8"].map((s) => <button key={s} className="chip mono transition-colors hover:text-ink" onClick={() => { setQ(s); go(s); }}>{s}</button>)}</div>
          </Card>
          {err && <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[13px] text-danger">{err}</div>}
          {look.isPending && <Sk className="h-56" />}
          {r && !look.isPending && <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}><Card spot={false} className="card-pad">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="label mb-1">{r.type}</div><div className="mono break-all text-lg text-ink">{r.indicator}</div></div><RepBadge rep={r.reputation} /></div>
            <div className="mt-5"><div className="mb-1.5 flex justify-between text-xs"><span className="text-mute">Confidence</span><span className="mono text-ink">{Math.round(r.confidence * 100)}%</span></div><div className="h-2 overflow-hidden rounded-full bg-elevated"><motion.div className="h-full rounded-full bg-gradient-to-r from-primary to-ai" initial={{ width: 0 }} animate={{ width: `${r.confidence * 100}%` }} transition={{ duration: .8 }} /></div></div>
            <dl className="mt-5 grid gap-x-8 gap-y-3 text-[13px] sm:grid-cols-2">{[["Sources", r.sources.join(", ")], ["Seen in your environment", `${r.seen_in_environment} events`], ["First seen", r.first_seen ? fmtDate(r.first_seen) : "—"], ["Last seen", r.last_seen ? fmtDate(r.last_seen) : "—"]].map(([k, v]) => <div key={k}><dt className="text-mute">{k}</dt><dd className="text-ink">{v}</dd></div>)}</dl>
            {!!r.tags.length && <div className="mt-4 flex flex-wrap gap-1.5">{r.tags.map((t: string) => <span key={t} className="chip">{t}</span>)}</div>}
            {r.seen_in_environment > 0 && <a href={`/events?q=${r.indicator}`} className="btn-secondary mt-5">View related events</a>}
            <p className="mt-4 border-t border-line pt-3 text-xs text-mute">{r.note}</p></Card></motion.div>}
        </div>
        <Card spot={false} className="card-pad lg:col-span-5"><CardHeader title="Known indicators" sub="Highest-confidence entries in the local feed" />
          {recent.isError ? <ErrorState onRetry={() => recent.refetch()} /> : <DataTable label="Indicators" rows={recent.data?.items ?? []} rowKey={(x) => x.indicator} minWidth={420} onRowClick={(x) => { setQ(x.indicator); go(x.indicator); }} cols={[{ key: "i", header: "Indicator", cell: (x) => <span className="mono block max-w-[190px] truncate text-dim">{x.indicator}</span> }, { key: "t", header: "Type", cell: (x) => <span className="text-mute">{x.type}</span> }, { key: "r", header: "Reputation", cell: (x) => <RepBadge rep={x.reputation} /> }]} />}</Card>
      </div>
    </>
  );
}
