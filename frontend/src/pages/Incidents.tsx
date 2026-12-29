import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { EntityAvatar, RiskScore, SeverityBadge, StatusPill } from "../components/security";
import { Card, ErrorState, Pagination, PageHeader, Select, TableSkeleton, useDebounced } from "../components/ui";
import { DataTable } from "../components/ui/DataTable";
import { SEVERITY_OPTIONS, SearchBox } from "../components/ui/SearchBox";
import { useIncidents } from "../hooks/queries";
import { timeAgo } from "../utils/format";

const PAGE = 15;
export default function Incidents() {
  const nav = useNavigate(); const [q, setQ] = useState(""); const [sev, setSev] = useState(""); const [st, setSt] = useState(""); const [cat, setCat] = useState(""); const [asg, setAsg] = useState(""); const [page, setPage] = useState(1); const dq = useDebounced(q);
  const r = useIncidents({ q: dq, severity: sev, status: st, category: cat, assigned: asg, limit: PAGE, offset: (page - 1) * PAGE });
  const reset = (f: (v: string) => void) => (v: string) => { f(v); setPage(1); };
  return (
    <>
      <PageHeader title="Incidents" sub="Correlated threats ranked by risk. Open one to see the timeline, the 3D attack path, and the AI analyst's assessment." />
      <Card spot={false}>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line p-4">
          <SearchBox value={q} onChange={reset(setQ)} placeholder="Search incident ID, title or identity" label="Search incidents" className="min-w-[240px] flex-1" />
          <Select label="Severity" value={sev} onChange={reset(setSev)} options={SEVERITY_OPTIONS} />
          <Select label="Status" value={st} onChange={reset(setSt)} options={[{ value: "", label: "All statuses" }, { value: "OPEN", label: "Open" }, { value: "UNDER_INVESTIGATION", label: "Under investigation" }, { value: "CONTAINED", label: "Contained" }, { value: "RESOLVED", label: "Resolved" }]} />
          <Select label="Category" value={cat} onChange={reset(setCat)} options={[{ value: "", label: "All categories" }, ...(r.data?.categories ?? []).map((c) => ({ value: c, label: c }))]} />
          <Select label="Assignment" value={asg} onChange={reset(setAsg)} options={[{ value: "", label: "Any assignee" }, { value: "unassigned", label: "Unassigned" }]} />
        </div>
        {r.isLoading && !r.data ? <TableSkeleton /> : r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : (<>
          <DataTable label="Incidents" rows={r.data!.items} rowKey={(i) => i.id} onRowClick={(i) => nav(`/incidents/${i.id}`)} minWidth={980}
            cols={[{ key: "id", header: "ID", cell: (i) => <span className="mono text-primary">{i.id}</span> },
              { key: "t", header: "Incident", cell: (i) => <div><div className="font-medium text-ink">{i.title}</div><div className="text-xs text-mute">{i.attack_category}</div></div> },
              { key: "s", header: "Severity", cell: (i) => <SeverityBadge severity={i.severity} size="sm" /> },
              { key: "r", header: "Risk", cell: (i) => <RiskScore score={i.risk_score} size="md" /> },
              { key: "e", header: "Affected", cell: (i) => <span className="flex items-center gap-2"><EntityAvatar name={i.entity_label} type={i.entity_type} severity={i.severity} size={26} /><span className="max-w-[170px] truncate text-dim">{i.entity_label}</span></span> },
              { key: "st", header: "Status", cell: (i) => <StatusPill status={i.status} /> },
              { key: "a", header: "Assigned", hideBelow: "md", cell: (i) => (i.assigned_to ? <span className="text-dim">{i.assigned_to}</span> : <span className="text-warn">Unassigned</span>) },
              { key: "c", header: "Created", hideBelow: "lg", cell: (i) => <span className="text-mute">{timeAgo(i.created_at)}</span> }]} />
          <div className="border-t border-line px-4 pb-3"><Pagination page={page} pages={Math.ceil(r.data!.total / PAGE)} onChange={setPage} /></div></>)}
      </Card>
    </>
  );
}
