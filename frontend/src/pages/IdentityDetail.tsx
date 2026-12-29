import { ArrowLeft, MapPin, ShieldCheck, ShieldOff } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { DataTable } from "../components/ui/DataTable";
import { DeviceTrust, EntityAvatar, RiskBreakdown, RiskScore, SeverityBadge, StatusPill } from "../components/security";
import { Card, CardHeader, ErrorState, Sk, Tabs } from "../components/ui";
import { useAct, useIdentity } from "../hooks/queries";
import { api } from "../services/api";
import { useAuth } from "../stores/auth";
import { useUi } from "../stores/ui";
import { describeEvent } from "../utils/events";
import { fmtDateTime, fmtHM, timeAgo } from "../utils/format";
import { SEV_HEX, getRiskSeverity } from "../utils/severity";

export default function IdentityDetail() {
  const { id = "" } = useParams(); const q = useIdentity(id); const [tab, setTab] = useState("overview"); const nav = useNavigate(); const user = useAuth((s) => s.user)!; const toast = useUi((s) => s.toast);
  const enable = useAct(() => api(`/identities/${id}/enable`, { method: "POST", body: {} }), ["identity", "identities"]);
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data; if (!d) return <div className="space-y-4"><Sk className="h-10 w-80" /><div className="grid gap-4 lg:grid-cols-3"><Sk className="h-80" /><Sk className="h-80 lg:col-span-2" /></div></div>;
  const p = d.profile; const maxLoc = Math.max(...d.locations.map((l: any) => l.events), 1);
  return (
    <>
      <Link to="/identities" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-mute hover:text-ink"><ArrowLeft size={14} />All identities</Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <EntityAvatar name={p.name} severity={d.risk.severity} size={52} />
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2.5"><h1 className="h-page">{p.name}</h1><SeverityBadge severity={d.risk.severity} />{!p.is_active && <span className="chip !border-danger/40 !text-danger">Account disabled</span>}</div>
          <div className="mt-1 text-dim">{p.email} · {p.title}, {p.department}</div></div>
        {!p.is_active && user.is_admin && <button className="btn-primary" onClick={() => enable.mutate(undefined as never, { onSuccess: () => toast({ title: "Account re-enabled" }) })}><ShieldCheck size={15} />Re-enable account</button>}
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-4">
          <Card className="card-pad"><div className="flex justify-center"><RiskScore score={d.risk.score} size="xl" caption="identity risk" /></div><div className="mt-5 border-t border-line pt-5"><RiskBreakdown components={d.risk.components} /></div></Card>
          <Card spot={false} className="card-pad"><CardHeader title="Why this score" />
            <ul className="space-y-2.5">{d.risk.explanation.map((e: any, i: number) => <li key={i} className="flex gap-3 text-[13px]"><span className="chip shrink-0 capitalize">{e.component}</span><span className="text-dim">{e.text}</span></li>)}{!d.risk.explanation.length && <li className="text-[13px] text-dim">No elevated signals. Behaviour matches this identity's baseline.</li>}</ul></Card>
          <Card spot={false} className="card-pad"><CardHeader title="Profile" />
            <dl className="space-y-2.5 text-[13px]">{[["Role", p.role], ["MFA", p.mfa_enabled ? "Enrolled" : "Not enrolled"], ["Step-up MFA", p.mfa_required ? "Required by policy" : "Not required"], ["Home location", p.home_city], ["Active sessions", p.sessions], ["Last login", timeAgo(p.last_login)]].map(([k, v]) => <div key={k as string} className="flex justify-between gap-3"><dt className="text-mute">{k}</dt><dd className="text-ink">{String(v)}</dd></div>)}</dl></Card>
        </div>
        <Card spot={false} className="card-pad lg:col-span-8">
          <Tabs value={tab} onChange={setTab} tabs={[{ id: "overview", label: "Overview" }, { id: "activity", label: "Activity", count: d.activity.length }, { id: "alerts", label: "Alerts & incidents", count: d.alerts.length + d.incidents.length }, { id: "history", label: "Risk history" }]} />
          <div className="pt-5">
            {tab === "overview" && <div className="space-y-7">
              <div><div className="label mb-3">Devices</div><div className="grid gap-3 sm:grid-cols-2">{d.devices.map((v: any) => <div key={v.id} className="rounded-xl border border-line bg-bg/40 p-4"><div className="mb-3 flex items-center justify-between"><div><div className="text-[13px] font-medium text-ink">{v.name}</div><div className="mono text-[11px] text-mute">{v.code} · {v.platform} · {v.browser}</div></div></div><DeviceTrust score={v.trust_score} trusted={v.is_trusted} /></div>)}</div></div>
              <div><div className="label mb-3">Locations seen</div><div className="space-y-2.5">{d.locations.slice(0, 6).map((l: any) => <div key={l.city} className="grid grid-cols-[130px_1fr_40px] items-center gap-3 text-[13px]"><span className="flex items-center gap-1.5 text-dim"><MapPin size={13} className="text-mute" />{l.city}, {l.country}</span><div className="h-2 overflow-hidden rounded-full bg-elevated"><div className="h-full rounded-full bg-primary/70" style={{ width: `${(l.events / maxLoc) * 100}%` }} /></div><span className="mono text-right text-mute">{l.events}</span></div>)}</div></div>
            </div>}
            {tab === "activity" && <DataTable label="Recent activity" rows={d.activity} rowKey={(e: any) => e.id} minWidth={640} cols={[{ key: "t", header: "Time", cell: (e: any) => <span className="mono text-mute">{fmtDateTime(e.timestamp)}</span> }, { key: "e", header: "Event", cell: (e: any) => describeEvent(e) }, { key: "ip", header: "Source", cell: (e: any) => <span className="mono text-dim">{e.ip_address} · {e.city}</span> }, { key: "s", header: "Severity", cell: (e: any) => <SeverityBadge severity={e.severity} size="sm" plain /> }]} />}
            {tab === "alerts" && <div className="space-y-5">
              <div><div className="label mb-2">Incidents</div>{d.incidents.length ? d.incidents.map((i: any) => <Link key={i.id} to={`/incidents/${i.id}`} className="mb-2 flex items-center gap-3 rounded-xl border border-line bg-bg/40 p-3.5 hover:border-primary/50"><span className="mono text-primary">{i.id}</span><span className="flex-1 text-[13px] text-ink">{i.title}</span><SeverityBadge severity={i.severity} size="sm" /><StatusPill status={i.status} /></Link>) : <p className="text-[13px] text-dim">No incidents.</p>}</div>
              <div><div className="label mb-2">Alerts</div>{d.alerts.length ? d.alerts.map((a: any) => <div key={a.id} className="mb-2 flex items-center gap-3 rounded-xl border border-line bg-bg/40 p-3.5"><SeverityBadge severity={a.severity} size="sm" /><span className="flex-1 text-[13px] text-ink">{a.title}</span><span className="text-xs text-mute">{timeAgo(a.created_at)}</span><StatusPill status={a.status} /></div>) : <p className="text-[13px] text-dim">No alerts.</p>}</div></div>}
            {tab === "history" && <div className="h-[280px]" role="img" aria-label="Risk score history"><ResponsiveContainer><AreaChart data={d.risk_history.map((h: any) => ({ t: fmtHM(h.ts), score: h.score }))} margin={{ left: -20, right: 8, top: 8 }}>
              <defs><linearGradient id="rh" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SEV_HEX[getRiskSeverity(d.risk.score)]} stopOpacity={.4} /><stop offset="100%" stopColor={SEV_HEX[getRiskSeverity(d.risk.score)]} stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="rgb(32 41 56)" strokeDasharray="3 5" vertical={false} /><XAxis dataKey="t" tick={{ fill: "#64748B", fontSize: 11 }} tickLine={false} axisLine={false} /><YAxis domain={[0, 100]} tick={{ fill: "#64748B", fontSize: 11 }} tickLine={false} axisLine={false} />
              <RTooltip contentStyle={{ background: "#151C28", border: "1px solid #2B374A", borderRadius: 8, fontSize: 12 }} /><Area type="stepAfter" dataKey="score" stroke={SEV_HEX[getRiskSeverity(d.risk.score)]} strokeWidth={2} fill="url(#rh)" /></AreaChart></ResponsiveContainer></div>}
          </div>
        </Card>
      </div>
    </>
  );
}
