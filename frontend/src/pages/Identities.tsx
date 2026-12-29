import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { EntityAvatar, RiskScore, SeverityBadge } from "../components/security";
import { Card, ErrorState, PageHeader, Select, TableSkeleton, useDebounced } from "../components/ui";
import { DataTable } from "../components/ui/DataTable";
import { SEVERITY_OPTIONS, SearchBox } from "../components/ui/SearchBox";
import { useIdentities } from "../hooks/queries";
import { timeAgo } from "../utils/format";

export default function Identities() {
  const nav = useNavigate(); const [q, setQ] = useState(""); const [sev, setSev] = useState(""); const dq = useDebounced(q); const r = useIdentities({ q: dq, severity: sev });
  return (
    <>
      <PageHeader title="Identities" sub="Every monitored identity ranked by current risk, with the reasons behind each score." />
      <Card spot={false}>
        <div className="flex flex-wrap gap-2.5 border-b border-line p-4"><SearchBox value={q} onChange={setQ} placeholder="Search by name or email" label="Search identities" className="min-w-[240px] flex-1" /><Select label="Risk level" value={sev} onChange={setSev} options={SEVERITY_OPTIONS} /></div>
        {r.isLoading && !r.data ? <TableSkeleton rows={10} /> : r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : (
          <DataTable label="Identities" rows={r.data!.items} rowKey={(i) => i.id} onRowClick={(i) => nav(`/identities/${i.id}`)} minWidth={900}
            cols={[{ key: "n", header: "Identity", cell: (i) => <span className="flex items-center gap-3"><EntityAvatar name={i.name} severity={i.severity} /><span className="min-w-0"><span className="block truncate font-medium text-ink">{i.name}{!i.is_active && <span className="ml-2 chip !border-danger/40 !text-danger">Disabled</span>}</span><span className="block truncate text-xs text-mute">{i.email}</span></span></span> },
              { key: "d", header: "Department", hideBelow: "md", cell: (i) => <span className="text-dim">{i.department}</span> },
              { key: "r", header: "Risk", cell: (i) => <RiskScore score={i.risk} size="md" /> },
              { key: "s", header: "Level", cell: (i) => <SeverityBadge severity={i.severity} size="sm" /> },
              { key: "dv", header: "Devices", hideBelow: "lg", cell: (i) => <span className="mono text-dim">{i.devices}</span> },
              { key: "a", header: "Open alerts", hideBelow: "lg", cell: (i) => <span className={i.alerts ? "mono font-semibold text-orange" : "mono text-mute"}>{i.alerts}</span> },
              { key: "l", header: "Last activity", cell: (i) => <span className="text-mute">{timeAgo(i.last_activity)}</span> }]} />)}
      </Card>
    </>
  );
}
