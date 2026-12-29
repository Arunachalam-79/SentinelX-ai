import { ArrowLeft, CheckCircle2, UserCheck } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AIAnalystPanel } from "../components/ai/AIAnalystPanel";
import { AttackGraph, IncidentTimeline } from "../components/incidents";
import { ActionCard, ApprovalDialog } from "../components/response";
import { EntityAvatar, RiskBreakdown, RiskScore, SeverityBadge, StatusPill } from "../components/security";
import { Card, CardHeader, ErrorState, Modal, Sk, Tabs } from "../components/ui";
import { useAct, useIncident } from "../hooks/queries";
import { api } from "../services/api";
import { useAuth } from "../stores/auth";
import { useUi } from "../stores/ui";
import type { ResponseAction } from "../types";
import { fmtDateTime, timeAgo } from "../utils/format";

export default function IncidentDetail() {
  const { id = "" } = useParams(); const nav = useNavigate(); const q = useIncident(id); const inc = q.data; const user = useAuth((s) => s.user)!; const toast = useUi((s) => s.toast);
  const [tab, setTab] = useState<"timeline" | "graph" | "alerts" | "response">("timeline"); const [resolveOpen, setResolveOpen] = useState(false); const [dlg, setDlg] = useState<{ a: ResponseAction; m: "approve" | "reject" } | null>(null);
  const inv = ["incident", "incidents", "overview", "audit", "identities", "identity", "agents", "agent"];
  const assign = useAct(() => api(`/incidents/${id}/assign`, { body: {} }), inv);
  const status = useAct((v: { status: string; label?: string }) => api(`/incidents/${id}/status`, { body: v }), [...inv, "alerts", "responses"]);
  if (q.isError && !inc) return <ErrorState title={q.error?.message.includes("not found") ? "Incident not found" : undefined} error={q.error} onRetry={() => q.refetch()} />;
  if (!inc) return <div className="space-y-4"><Sk className="h-8 w-72" /><Sk className="h-5 w-[28rem]" /><div className="grid gap-4 xl:grid-cols-12"><Sk className="h-[520px] xl:col-span-8" /><Sk className="h-[520px] xl:col-span-4" /></div></div>;
  const open = inc.status !== "RESOLVED"; const can = user.can_respond;
  return (
    <>
      <Link to="/incidents" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-mute hover:text-ink"><ArrowLeft size={14} />All incidents</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2.5"><span className="mono text-sm text-primary">{inc.id}</span><SeverityBadge severity={inc.severity} /><StatusPill status={inc.status} />{inc.mitre.length > 0 && <span className="chip hidden md:inline-flex">{inc.attack_category}</span>}</div>
          <h1 className="h-page">{inc.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-dim">
            <Link to={inc.entity_type === "agent" ? `/agents/${inc.entity_id}` : `/identities/${inc.entity_id}`} className="flex items-center gap-2 hover:text-ink"><EntityAvatar name={inc.entity_label} type={inc.entity_type} severity={inc.severity} size={24} />{inc.entity_label}</Link>
            <span>Created {timeAgo(inc.created_at)} <span className="text-mute">({fmtDateTime(inc.created_at)})</span></span><span>{inc.assigned_to ? <>Assigned to <b className="text-ink">{inc.assigned_to}</b></> : <span className="text-warn">Unassigned</span>}</span>
          </div>
        </div>
        {can && open && <div className="flex flex-wrap gap-2">
          {!inc.assigned_to_id || inc.assigned_to_id !== user.id ? <button className="btn-secondary" disabled={assign.isPending} onClick={() => assign.mutate(undefined as never, { onSuccess: () => toast({ title: `${inc.id} assigned to you` }), onError: (e) => toast({ title: "Could not assign", body: e.message }) })}><UserCheck size={15} />Take ownership</button> : null}
          <button className="btn-primary" onClick={() => setResolveOpen(true)}><CheckCircle2 size={15} />Resolve</button></div>}
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-7 2xl:col-span-8">
          <Card spot={false} className="card-pad">
            <Tabs value={tab} onChange={setTab} tabs={[{ id: "timeline", label: "Timeline", count: inc.event_count }, { id: "graph", label: "Attack path · 3D" }, { id: "alerts", label: "Alerts", count: inc.alerts.length }, { id: "response", label: "Response", count: inc.actions.length }]} />
            <div className="pt-5" role="tabpanel">
              {tab === "timeline" && <IncidentTimeline id={id} />}
              {tab === "graph" && <AttackGraph id={id} />}
              {tab === "alerts" && <div className="space-y-3">{inc.alerts.map((a) => (
                <div key={a.id} className="rounded-xl border border-line bg-bg/40 p-4"><div className="flex flex-wrap items-center gap-2"><SeverityBadge severity={a.severity} size="sm" /><span className="font-medium text-ink">{a.title}</span><span className="mono text-xs text-mute">{a.rule_id}</span><span className="ml-auto text-xs text-mute">{timeAgo(a.created_at)}</span></div>
                  <p className="mt-2 text-[13px] text-dim">{a.description}</p><div className="mt-2 text-xs text-mute">Confidence {Math.round(a.confidence * 100)}% · {a.event_count} event{a.event_count > 1 ? "s" : ""}</div></div>))}</div>}
              {tab === "response" && (inc.actions.length ? <div className="space-y-2.5">{inc.actions.map((a) => <ActionCard key={a.id} a={a} onDecide={(x, m) => setDlg({ a: x, m })} />)}</div> : <p className="py-8 text-center text-dim">No response actions have been requested yet.</p>)}
            </div>
          </Card>
          <Card spot={false} className="card-pad"><CardHeader title="Risk explanation" sub="Every point in the score is traceable to a signal" />
            <ul className="space-y-2">{inc.explanation.map((e, i) => <li key={i} className="flex gap-3 text-[13px]"><span className="chip shrink-0 capitalize">{e.component}</span><span className="text-dim">{e.text}</span></li>)}{!inc.explanation.length && <li className="text-dim">No elevated signals.</li>}</ul>
            {!!inc.mitre.length && <div className="mt-5 border-t border-line pt-4"><div className="label mb-2">MITRE ATT&CK mapping</div><div className="flex flex-wrap gap-2">{inc.mitre.map((m) => <span key={m} className="chip">{m}</span>)}</div></div>}</Card>
        </div>
        <div className="space-y-5 xl:col-span-5 2xl:col-span-4">
          <Card className="card-pad"><div className="flex flex-col items-center"><RiskScore score={inc.risk_score} size="xl" caption="incident risk" /></div><div className="mt-5 border-t border-line pt-5"><div className="label mb-3">Risk components</div><RiskBreakdown components={inc.breakdown} /></div></Card>
          <AIAnalystPanel inc={inc} />
        </div>
      </div>
      <Modal open={resolveOpen} onClose={() => setResolveOpen(false)} title={`Resolve ${inc.id}`} footer={<><button className="btn-ghost" onClick={() => setResolveOpen(false)}>Cancel</button>
        <button className="btn-secondary" onClick={() => status.mutate({ status: "RESOLVED", label: "FALSE_POSITIVE" }, { onSuccess: () => { setResolveOpen(false); toast({ title: "Resolved as false positive" }); } })}>False positive</button>
        <button className="btn-primary" onClick={() => status.mutate({ status: "RESOLVED", label: "TRUE_POSITIVE" }, { onSuccess: () => { setResolveOpen(false); toast({ title: "Resolved as true positive" }); nav("/incidents"); } })}>True positive</button></>}>
        <p className="text-[13px]">Resolving closes linked alerts and rejects any pending response actions. Your label is stored in the audit trail for offline model review.</p>
      </Modal>
      <ApprovalDialog action={dlg?.a ?? null} mode={dlg?.m ?? "approve"} onClose={() => setDlg(null)} />
    </>
  );
}
