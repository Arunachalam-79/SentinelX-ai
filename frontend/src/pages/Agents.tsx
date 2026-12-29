import { Bot, Hand, ShieldAlert } from "lucide-react";
import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Graph3D } from "../components/three/Graph3D";
import { EntityAvatar, RiskScore, SeverityBadge, StatusPill } from "../components/security";
import { Card, CardHeader, CountUp, ErrorState, PageHeader, Sk } from "../components/ui";
import { useAgents } from "../hooks/queries";
import type { GraphData } from "../types";

export default function Agents() {
  const r = useAgents(); const nav = useNavigate();
  const graph = useMemo<GraphData | null>(() => {
    if (!r.data) return null; const nodes: GraphData["nodes"] = [{ id: "hub", label: "Policy engine", kind: "hub", severity: "LOW", sub: "default deny" }]; const edges: GraphData["edges"] = [];
    r.data.items.forEach((a) => { nodes.push({ id: a.id, label: a.name, kind: "agent", severity: a.severity, sub: `risk ${a.risk_score}` }); edges.push({ from: "hub", to: a.id, label: "governs", severity: a.status === "SUSPENDED" ? "CRITICAL" : "LOW", count: 1 });
      if (a.blocked_count) { nodes.push({ id: `b-${a.id}`, label: `${a.blocked_count} blocked`, kind: "privilege", severity: a.blocked_count > 3 ? "CRITICAL" : "HIGH", sub: "outside allow-list" }); edges.push({ from: a.id, to: `b-${a.id}`, label: "blocked", severity: "HIGH", count: a.blocked_count * 4 }); } });
    return { nodes, edges };
  }, [r.data]);
  const s = r.data?.summary;
  return (
    <>
      <PageHeader title="AI agents" sub="Autonomous agents run under default-deny allow-lists. Anything outside policy is blocked, logged and scored." />
      {r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : (<div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">{[["Active agents", s?.active, Bot, "text-primary"], ["High-risk agents", s?.high_risk, ShieldAlert, "text-orange"], ["Blocked actions", s?.blocked_actions, Hand, "text-danger"]].map(([l, v, I, c]: any) => <Card key={l} className="card-pad"><div className="flex items-center justify-between"><span className="label">{l}</span><I size={17} className={c} /></div><div className="mt-3 text-4xl font-semibold tabular-nums">{v === undefined ? <Sk className="h-10 w-16" /> : <CountUp value={v} />}</div></Card>)}</div>
        <Card spot={false} className="overflow-hidden"><div className="card-pad pb-0"><CardHeader title="Agent constellation" sub="Each agent orbits the policy engine. Red nodes are actions it attempted outside its allow-list. Click an agent to open it." /></div>
          {graph ? <div className="relative"><Graph3D data={graph} hub="hub" height={430} onSelect={(n) => { if (n && n.kind === "agent") nav(`/agents/${n.id}`); }} /></div> : <Sk className="mx-5 mb-5 h-[400px]" />}</Card>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {r.data?.items.map((a) => { const ratio = a.current_calls / Math.max(a.baseline_calls, 1); return (
            <Link key={a.id} to={`/agents/${a.id}`}><Card className="card-pad h-full transition-colors hover:border-primary/40">
              <div className="flex items-start gap-3"><EntityAvatar name={a.name} type="agent" severity={a.severity} size={38} /><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="truncate font-semibold text-ink">{a.name}</span></div><div className="text-xs text-mute">{a.owner} · {a.description}</div></div><RiskScore score={a.risk_score} size="sm" label={false} /></div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center text-xs"><div className="rounded-lg bg-bg/50 p-2"><div className="mono text-base font-semibold text-ink">{Math.round(a.current_calls)}</div><div className="text-mute">calls/hr</div></div><div className="rounded-lg bg-bg/50 p-2"><div className={`mono text-base font-semibold ${ratio > 3 ? "text-danger" : "text-ink"}`}>{ratio.toFixed(1)}×</div><div className="text-mute">vs baseline</div></div><div className="rounded-lg bg-bg/50 p-2"><div className={`mono text-base font-semibold ${a.blocked_count ? "text-orange" : "text-ink"}`}>{a.blocked_count}</div><div className="text-mute">blocked</div></div></div>
              <div className="mt-3 flex items-center justify-between"><SeverityBadge severity={a.severity} size="sm" plain /><span className="flex items-center gap-2"><span className="text-[11px] text-mute">Token {a.token_status.toLowerCase()}</span><StatusPill status={a.status === "ACTIVE" ? "RESOLVED" : "FAILED"} /></span></div></Card></Link>); })}
        </div></div>)}
    </>
  );
}
