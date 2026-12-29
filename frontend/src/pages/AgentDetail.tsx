import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { DataTable } from "../components/ui/DataTable";
import { EntityAvatar, RiskBreakdown, RiskScore, SeverityBadge, StatusPill } from "../components/security";
import { Card, CardHeader, ErrorState, Sk } from "../components/ui";
import { useAct, useAgent } from "../hooks/queries";
import { api } from "../services/api";
import { useAuth } from "../stores/auth";
import { useUi } from "../stores/ui";
import { fmtDateTime, timeAgo } from "../utils/format";

export default function AgentDetail() {
  const { id = "" } = useParams(); const q = useAgent(id); const user = useAuth((s) => s.user)!; const toast = useUi((s) => s.toast);
  const restore = useAct(() => api(`/agents/${id}/restore`, { method: "POST", body: {} }), ["agent", "agents"]);
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const a = q.data; if (!a) return <div className="space-y-4"><Sk className="h-10 w-72" /><div className="grid gap-4 lg:grid-cols-3"><Sk className="h-80" /><Sk className="h-80 lg:col-span-2" /></div></div>;
  return (
    <>
      <Link to="/agents" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-mute hover:text-ink"><ArrowLeft size={14} />All agents</Link>
      <div className="mb-6 flex flex-wrap items-center gap-4"><EntityAvatar name={a.name} type="agent" severity={a.severity} size={52} />
        <div className="flex-1"><div className="flex flex-wrap items-center gap-2.5"><h1 className="h-page">{a.name}</h1><SeverityBadge severity={a.severity} /><StatusPill status={a.status === "ACTIVE" ? "RESOLVED" : "FAILED"} /></div><div className="mt-1 text-dim">{a.description} · owned by {a.owner}</div></div>
        {user.is_admin && a.status !== "ACTIVE" && <button className="btn-primary" onClick={() => restore.mutate(undefined as never, { onSuccess: () => toast({ title: "Agent restored", body: "Token re-issued and agent re-activated" }) })}><ShieldCheck size={15} />Restore agent</button>}</div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-4"><Card className="card-pad"><div className="flex justify-center"><RiskScore score={a.risk_score} size="xl" caption="agent risk" /></div><div className="mt-5 border-t border-line pt-5"><RiskBreakdown components={a.risk.components} /></div></Card>
          <Card spot={false} className="card-pad"><CardHeader title="Policy" sub={`Default deny · violations: ${a.policy}`} /><div className="label mb-2">Allowed actions</div><div className="mb-4 flex flex-wrap gap-1.5">{a.allowed_actions.map((x: string) => <span key={x} className="chip mono !text-ok !border-ok/30">{x}</span>)}</div><div className="label mb-2">Allowed resources</div><div className="flex flex-wrap gap-1.5">{a.allowed_resources.map((x: string) => <span key={x} className="chip mono">{x}</span>)}</div>
            <dl className="mt-4 space-y-2 border-t border-line pt-4 text-[13px]"><div className="flex justify-between"><dt className="text-mute">Token</dt><dd className={a.token_status === "VALID" ? "text-ok" : "text-danger"}>{a.token_status}</dd></div><div className="flex justify-between"><dt className="text-mute">Last seen</dt><dd className="text-ink">{timeAgo(a.last_seen)}</dd></div></dl></Card></div>
        <div className="space-y-5 lg:col-span-8">
          <Card spot={false} className="card-pad"><CardHeader title="Request rate vs baseline" sub={`${Math.round(a.current_calls)} calls/hr now · baseline ${Math.round(a.baseline_calls)}/hr`} />
            <div className="h-[250px]" role="img" aria-label="Agent request rate versus baseline"><ResponsiveContainer><ComposedChart data={a.behavior} margin={{ left: -16, right: 8, top: 8 }}><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366F1" stopOpacity={.5} /><stop offset="100%" stopColor="#6366F1" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="rgb(32 41 56)" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="label" tick={{ fill: "#64748B", fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis tick={{ fill: "#64748B", fontSize: 11 }} tickLine={false} axisLine={false} />
              <RTooltip contentStyle={{ background: "#151C28", border: "1px solid #2B374A", borderRadius: 8, fontSize: 12 }} /><Area type="monotone" dataKey="calls" stroke="#818CF8" strokeWidth={2} fill="url(#ag)" name="Calls/hr" /><Line type="monotone" dataKey="baseline" stroke="#64748B" strokeDasharray="5 5" dot={false} name="Baseline" /></ComposedChart></ResponsiveContainer></div></Card>
          <Card spot={false} className="card-pad"><CardHeader title="Blocked actions" sub="Requests outside the allow-list, stopped before execution" />
            <DataTable label="Blocked actions" rows={a.blocked} rowKey={(e: any) => e.id} minWidth={560} empty={<p className="py-8 text-center text-dim">No blocked actions in the last 24 hours.</p>} cols={[{ key: "t", header: "Time", cell: (e: any) => <span className="mono text-mute">{fmtDateTime(e.timestamp)}</span> }, { key: "a", header: "Attempted", cell: (e: any) => <span className="mono text-danger">{e.action}</span> }, { key: "r", header: "Resource", cell: (e: any) => <span className="mono text-dim">{e.resource || "—"}</span> }, { key: "p", header: "Policy", cell: () => <span className="chip !border-danger/40 !text-danger">BLOCK</span> }]} /></Card>
          {!!a.incidents.length && <Card spot={false} className="card-pad"><CardHeader title="Incidents" />{a.incidents.map((i: any) => <Link key={i.id} to={`/incidents/${i.id}`} className="mb-2 flex items-center gap-3 rounded-xl border border-line bg-bg/40 p-3.5 hover:border-primary/50"><span className="mono text-primary">{i.id}</span><span className="flex-1 text-[13px] text-ink">{i.title}</span><SeverityBadge severity={i.severity} size="sm" /><StatusPill status={i.status} /></Link>)}</Card>}
        </div>
      </div>
    </>
  );
}
