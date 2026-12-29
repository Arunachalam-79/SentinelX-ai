import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { EventDrawer } from "../components/incidents";
import { SeverityBadge } from "../components/security";
import { Card, ErrorState, Pagination, PageHeader, Select, TableSkeleton, useDebounced } from "../components/ui";
import { DataTable } from "../components/ui/DataTable";
import { SEVERITY_OPTIONS, SearchBox } from "../components/ui/SearchBox";
import { useEvents } from "../hooks/queries";
import { useLive } from "../stores/live";
import type { SecEvent } from "../types";
import { EVENT_ICON, EVENT_TYPES, EventFallback, describeEvent } from "../utils/events";
import { fmtDateTime } from "../utils/format";
import { SEV_CLASS } from "../utils/severity";

const PAGE = 25;
export default function Events() {
  const [sp] = useSearchParams(); const [q, setQ] = useState(sp.get("q") ?? ""); const [sev, setSev] = useState(""); const [type, setType] = useState(""); const [page, setPage] = useState(1); const [sel, setSel] = useState<SecEvent | null>(null);
  const dq = useDebounced(q); const live = useLive();
  const r = useEvents({ q: dq, severity: sev, event_type: type, limit: PAGE, offset: (page - 1) * PAGE });
  return (
    <>
      <PageHeader title="Live events" sub="Every normalised security event from identity, API, device and AI-agent sources." right={<span className="chip"><i className={clsx("h-1.5 w-1.5 rounded-full", live.status === "live" ? "bg-ok" : "bg-warn")} />{live.status === "live" ? "Streaming" : "Reconnecting"}</span>} />
      <Card spot={false}>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-line p-4">
          <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Search by identity, IP address or event ID" label="Search events" className="min-w-[240px] flex-1" />
          <Select label="Severity" value={sev} onChange={(v) => { setSev(v); setPage(1); }} options={SEVERITY_OPTIONS} />
          <Select label="Event type" value={type} onChange={(v) => { setType(v); setPage(1); }} options={[{ value: "", label: "All event types" }, ...EVENT_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) }))]} />
        </div>
        {r.isLoading && !r.data ? <TableSkeleton rows={10} /> : r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : (<>
          <DataTable label="Security events" rows={r.data!.items} rowKey={(e) => e.id} onRowClick={setSel} minWidth={900}
            rowClass={(e) => (live.fresh.has(e.id) ? "animate-flash" : undefined)}
            cols={[{ key: "t", header: "Time", cell: (e) => <span className="mono text-mute">{fmtDateTime(e.timestamp)}</span> },
              { key: "e", header: "Event", cell: (e) => { const I = EVENT_ICON[e.event_type] ?? EventFallback; return <span className="flex items-center gap-2.5"><I size={15} className={e.severity === "LOW" ? "text-mute" : SEV_CLASS[e.severity].text} />{describeEvent(e)}</span>; } },
              { key: "who", header: "Entity", cell: (e) => <span className="text-ink">{e.entity ?? "—"}</span> },
              { key: "ip", header: "Source", hideBelow: "md", cell: (e) => <span className="mono text-dim">{e.ip_address}<span className="text-mute"> · {e.city}</span></span> },
              { key: "r", header: "Risk", cell: (e) => <span className={clsx("mono font-semibold", SEV_CLASS[e.severity].text)}>{e.risk}</span> },
              { key: "s", header: "Severity", cell: (e) => <SeverityBadge severity={e.severity} size="sm" plain /> }]} />
          <div className="border-t border-line px-4 pb-3 text-xs text-mute"><Pagination page={page} pages={Math.ceil(r.data!.total / PAGE)} onChange={setPage} /><div className="-mt-7">{r.data!.total.toLocaleString()} events</div></div></>)}
      </Card>
      <EventDrawer event={sel} onClose={() => setSel(null)} />
    </>
  );
}
