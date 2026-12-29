import { CheckCheck, Clock, ShieldCheck, XCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ActionCard, ApprovalDialog } from "../components/response";
import { StatusPill, SeverityBadge } from "../components/security";
import { Card, CardHeader, CountUp, EmptyState, ErrorState, PageHeader, TableSkeleton } from "../components/ui";
import { DataTable } from "../components/ui/DataTable";
import { useResponses } from "../hooks/queries";
import type { ResponseAction } from "../types";
import { timeAgo } from "../utils/format";

export default function ResponseCenter() {
  const r = useResponses(); const [dlg, setDlg] = useState<{ a: ResponseAction; m: "approve" | "reject" } | null>(null);
  const items = r.data?.items ?? []; const pending = items.filter((a) => a.status === "PENDING_APPROVAL"); const hist = items.filter((a) => a.status !== "PENDING_APPROVAL");
  const stat = (f: (a: ResponseAction) => boolean) => items.filter(f).length;
  return (
    <>
      <PageHeader title="Response center" sub="High-impact actions wait here for a human. Low-impact steps run automatically under policy. Every action is audited." />
      {r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : (<div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[["Pending approval", pending.length, Clock, "text-warn"], ["Auto-executed", stat((a) => a.status === "AUTO_EXECUTED"), CheckCheck, "text-primary"], ["Approved & executed", stat((a) => a.status === "EXECUTED"), ShieldCheck, "text-ok"], ["Rejected", stat((a) => a.status === "REJECTED"), XCircle, "text-mute"]].map(([l, v, I, c]: any) => <Card key={l} className="card-pad"><div className="flex items-center justify-between"><span className="label">{l}</span><I size={16} className={c} /></div><CountUp value={v} className="mt-3 block text-4xl font-semibold tabular-nums" /></Card>)}</div>
        <Card spot={false} className="card-pad"><CardHeader title={`Pending approval · ${pending.length}`} sub="Review the evidence in the incident, then approve or reject." />
          {r.isLoading && !r.data ? <TableSkeleton rows={3} /> : !pending.length ? <EmptyState icon={<ShieldCheck size={22} />} title="Nothing waiting for you" body="When the AI analyst recommends a high-impact action it will appear here." /> : (
            <div className="grid gap-3 lg:grid-cols-2">{pending.map((a) => <div key={a.id}><ActionCard a={a} onDecide={(x, m) => setDlg({ a: x, m })} />{a.incident_id && <Link to={`/incidents/${a.incident_id}`} className="mono ml-1 mt-1.5 inline-block text-xs text-primary hover:underline">{a.incident_id} · {a.reason}</Link>}</div>)}</div>)}</Card>
        <Card spot={false} className="card-pad"><CardHeader title="Action history" />
          <DataTable label="Response history" rows={hist} rowKey={(a) => a.id} minWidth={820} empty={<p className="py-8 text-center text-dim">No completed actions yet.</p>}
            cols={[{ key: "a", header: "Action", cell: (a) => <span className="font-medium text-ink">{a.label}</span> }, { key: "t", header: "Target", cell: (a) => <span className="mono text-dim">{a.target}</span> },
              { key: "i", header: "Incident", cell: (a) => (a.incident_id ? <Link to={`/incidents/${a.incident_id}`} className="mono text-primary hover:underline">{a.incident_id}</Link> : "—") }, { key: "s", header: "Severity", hideBelow: "md", cell: (a) => <SeverityBadge severity={a.severity} size="sm" plain /> },
              { key: "st", header: "Status", cell: (a) => <StatusPill status={a.status} /> }, { key: "b", header: "Decided by", hideBelow: "md", cell: (a) => <span className="text-dim">{a.approved_by ?? a.requested_by}</span> }, { key: "w", header: "When", cell: (a) => <span className="text-mute">{timeAgo(a.executed_at ?? a.created_at)}</span> }]} /></Card>
      </div>)}
      <ApprovalDialog action={dlg?.a ?? null} mode={dlg?.m ?? "approve"} onClose={() => setDlg(null)} />
    </>
  );
}
