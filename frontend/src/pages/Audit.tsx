import { Bot, Cog, User } from "lucide-react";
import { useState } from "react";
import { SeverityBadge } from "../components/security";
import { Card, Drawer, ErrorState, Pagination, PageHeader, Segmented, TableSkeleton, useDebounced } from "../components/ui";
import { DataTable } from "../components/ui/DataTable";
import { SearchBox } from "../components/ui/SearchBox";
import { useAudit } from "../hooks/queries";
import type { AuditEntry } from "../types";
import { fmtDateTime } from "../utils/format";

const ICON: Record<string, any> = { USER: User, AI: Bot, SYSTEM: Cog };
const PAGE = 30;
function Diff({ before, after }: { before: Record<string, any>; after: Record<string, any> }) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return <div className="grid grid-cols-2 gap-3 text-xs">{[["Before", before, "text-danger"], ["After", after, "text-ok"]].map(([t, o, c]: any) => <div key={t} className="rounded-xl border border-line bg-bg/50 p-3"><div className={`label mb-2 ${c}`}>{t}</div>{keys.map((k) => <div key={k} className="mono flex justify-between gap-2 py-0.5"><span className="text-mute">{k}</span><span className={String(before[k]) !== String(after[k]) ? c : "text-dim"}>{String(o[k] ?? "—")}</span></div>)}</div>)}</div>;
}
export default function Audit() {
  const [q, setQ] = useState(""); const [t, setT] = useState("ALL"); const [page, setPage] = useState(1); const [sel, setSel] = useState<AuditEntry | null>(null); const dq = useDebounced(q);
  const r = useAudit({ q: dq, actor_type: t === "ALL" ? "" : t, limit: PAGE, offset: (page - 1) * PAGE });
  return (<>
    <PageHeader title="Audit trail" sub="Append-only record of every analyst, AI and system action, with before and after state for changes." />
    <Card spot={false}>
      <div className="flex flex-wrap items-center gap-2.5 border-b border-line p-4"><SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search actor, action or target" label="Search audit log" className="min-w-[240px] flex-1" />
        <Segmented label="Actor type" value={t} onChange={(v) => { setT(v); setPage(1); }} options={[{ id: "ALL", label: "All" }, { id: "USER", label: "Analysts" }, { id: "AI", label: "AI" }, { id: "SYSTEM", label: "System" }]} /></div>
      {r.isLoading && !r.data ? <TableSkeleton rows={12} /> : r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : (<>
        <DataTable label="Audit log" rows={r.data!.items} rowKey={(a) => String(a.id)} onRowClick={setSel} minWidth={760}
          cols={[{ key: "t", header: "Time", cell: (a) => <span className="mono text-mute">{fmtDateTime(a.timestamp)}</span> },
            { key: "a", header: "Actor", cell: (a) => { const I = ICON[a.actor_type] ?? User; return <span className="flex items-center gap-2"><I size={14} className={a.actor_type === "AI" ? "text-ai" : "text-mute"} /><span className="text-ink">{a.actor}</span></span>; } },
            { key: "x", header: "Action", cell: (a) => <span className="text-dim">{a.action}</span> },
            { key: "g", header: "Target", cell: (a) => <span className="mono text-mute">{a.target_type && `${a.target_type}:`}{a.target_id}</span> },
            { key: "c", header: "Detail", hideBelow: "md", cell: (a) => (a.metadata?.before ? <span className="chip">before / after</span> : null) }]} />
        <div className="border-t border-line px-4 pb-3"><Pagination page={page} pages={Math.ceil(r.data!.total / PAGE)} onChange={setPage} /></div></>)}
    </Card>
    <Drawer open={!!sel} onClose={() => setSel(null)} title={sel?.action ?? ""} sub={sel && `${sel.actor} · ${fmtDateTime(sel.timestamp)}`}>
      {sel && <div className="space-y-5"><dl className="divide-y divide-line rounded-xl border border-line text-[13px]">{[["Actor", `${sel.actor} (${sel.actor_type.toLowerCase()})`], ["Target", `${sel.target_type}:${sel.target_id}`], ["IP address", sel.ip_address || "—"], ["Entry ID", `#${sel.id}`]].map(([k, v]) => <div key={k} className="grid grid-cols-[100px_1fr] gap-3 px-3.5 py-2.5"><dt className="text-mute">{k}</dt><dd className="mono break-all text-ink">{v}</dd></div>)}</dl>
        {sel.metadata?.before && <div><div className="label mb-2">State change</div><Diff before={sel.metadata.before} after={sel.metadata.after ?? {}} /></div>}
        <div><div className="label mb-2">Metadata</div><pre className="mono max-h-72 overflow-auto rounded-xl border border-line bg-bg/60 p-3.5 text-[12px] text-dim">{JSON.stringify(sel.metadata, null, 2)}</pre></div></div>}
    </Drawer></>);
}
