import { Check, ExternalLink, Flag, Siren } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { SeverityBadge, StatusPill } from "../components/security";
import { Card, Drawer, ErrorState, PageHeader, Select, TableSkeleton, useDebounced } from "../components/ui";
import { DataTable } from "../components/ui/DataTable";
import { SEVERITY_OPTIONS, SearchBox } from "../components/ui/SearchBox";
import { useAct, useAlerts } from "../hooks/queries";
import { api } from "../services/api";
import { useAuth } from "../stores/auth";
import { useUi } from "../stores/ui";
import type { Alert } from "../types";
import { fmtDateTime, timeAgo } from "../utils/format";

export default function Alerts() {
  const [sp] = useSearchParams(); const [q, setQ] = useState(sp.get("q") ?? ""); const [sev, setSev] = useState(""); const [st, setSt] = useState(""); const [sel, setSel] = useState<Alert | null>(null); const dq = useDebounced(q);
  const r = useAlerts({ q: dq, severity: sev, status: st }); const can = useAuth((s) => s.user?.can_respond); const toast = useUi((s) => s.toast); const nav = useNavigate();
  const inv = ["alerts", "overview", "audit", "incidents", "identities", "identity", "agents", "agent"];
  const ack = useAct((id: string) => api<Alert>(`/alerts/${id}/acknowledge`, { method: "POST", body: {} }), inv);
  const resolve = useAct((v: { id: string; label: string }) => api<Alert>(`/alerts/${v.id}/resolve`, { body: { label: v.label } }), inv);
  const toInc = useAct((id: string) => api<{ incident_id: string }>(`/alerts/${id}/incident`, { method: "POST", body: {} }), inv);
  const fail = (e: Error) => toast({ title: "Action failed", body: e.message });
  return (
    <>
      <PageHeader title="Alerts" sub="Detections raised by rules and anomaly models. Related alerts are grouped into incidents automatically." />
      <Card spot={false}>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line p-4">
          <SearchBox value={q} onChange={setQ} placeholder="Search by title or rule ID" label="Search alerts" className="min-w-[240px] flex-1" />
          <Select label="Severity" value={sev} onChange={setSev} options={SEVERITY_OPTIONS} />
          <Select label="Status" value={st} onChange={setSt} options={[{ value: "", label: "All statuses" }, { value: "OPEN", label: "Open" }, { value: "ACKNOWLEDGED", label: "Acknowledged" }, { value: "RESOLVED", label: "Resolved" }]} />
        </div>
        {r.isLoading && !r.data ? <TableSkeleton /> : r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : (
          <DataTable label="Alerts" rows={r.data!.items} rowKey={(a) => a.id} onRowClick={setSel} minWidth={880}
            cols={[{ key: "s", header: "Severity", cell: (a) => <SeverityBadge severity={a.severity} size="sm" /> },
              { key: "t", header: "Alert", cell: (a) => <div><div className="font-medium text-ink">{a.title}</div><div className="mono text-[11px] text-mute">{a.rule_id}</div></div> },
              { key: "e", header: "Entity", cell: (a) => <span className="text-dim">{a.entity}</span> },
              { key: "c", header: "Confidence", hideBelow: "md", cell: (a) => <span className="mono text-dim">{Math.round(a.confidence * 100)}%</span> },
              { key: "r", header: "Risk", cell: (a) => <span className="mono font-semibold text-ink">{a.risk_score}</span> },
              { key: "st", header: "Status", cell: (a) => <StatusPill status={a.status} /> },
              { key: "i", header: "Incident", hideBelow: "lg", cell: (a) => (a.incident_id ? <Link to={`/incidents/${a.incident_id}`} onClick={(e) => e.stopPropagation()} className="mono text-primary hover:underline">{a.incident_id}</Link> : <span className="text-mute">—</span>) },
              { key: "w", header: "When", cell: (a) => <span className="text-mute">{timeAgo(a.created_at)}</span> }]} />)}
      </Card>
      <Drawer open={!!sel} onClose={() => setSel(null)} title={sel?.title ?? ""} sub={sel && <span className="mono">{sel.id} · {sel.rule_id}</span>}>
        {sel && <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={sel.severity} /><StatusPill status={sel.status} /><span className="chip">Confidence {Math.round(sel.confidence * 100)}%</span><span className="chip">Risk {sel.risk_score}</span></div>
          <div><div className="label mb-1.5">What was detected</div><p className="text-[13.5px] leading-relaxed text-ink">{sel.description}</p></div>
          <dl className="divide-y divide-line rounded-xl border border-line text-[13px]">{[["Entity", sel.entity], ["Created", fmtDateTime(sel.created_at)], ["Last updated", fmtDateTime(sel.updated_at)], ["Triggering events", sel.event_count], ["Analyst label", sel.label ?? "Not labelled"]].map(([k, v]) => <div key={k as string} className="grid grid-cols-[130px_1fr] gap-3 px-3.5 py-2.5"><dt className="text-mute">{k}</dt><dd className="text-ink">{String(v)}</dd></div>)}</dl>
          <div className="flex flex-wrap gap-2">
            <Link to={`/events?q=${sel.event_id}`} className="btn-secondary"><ExternalLink size={14} />Trigger event</Link>
            {sel.incident_id && <Link to={`/incidents/${sel.incident_id}`} className="btn-secondary"><Siren size={14} />Open {sel.incident_id}</Link>}
          </div>
          {can && sel.status !== "RESOLVED" && <div className="space-y-2 border-t border-line pt-4"><div className="label">Analyst actions</div>
            <div className="flex flex-wrap gap-2">
              {sel.status === "OPEN" && <button className="btn-secondary" onClick={() => ack.mutate(sel.id, { onSuccess: (a) => setSel(a), onError: fail })}><Check size={14} />Acknowledge</button>}
              {!sel.incident_id && <button className="btn-primary" onClick={() => toInc.mutate(sel.id, { onSuccess: (r) => nav(`/incidents/${r.incident_id}`), onError: fail })}><Siren size={14} />Create incident</button>}
              <button className="btn-secondary" onClick={() => resolve.mutate({ id: sel.id, label: "TRUE_POSITIVE" }, { onSuccess: (a) => { setSel(a); toast({ title: "Marked true positive" }); }, onError: fail })}><Flag size={14} />True positive</button>
              <button className="btn-ghost" onClick={() => resolve.mutate({ id: sel.id, label: "FALSE_POSITIVE" }, { onSuccess: (a) => { setSel(a); toast({ title: "Marked false positive", body: "Excluded from risk scoring" }); }, onError: fail })}>False positive</button>
            </div></div>}
        </div>}
      </Drawer>
    </>
  );
}
