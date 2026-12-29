import { motion } from "framer-motion";
import { Activity, Bot, DatabaseZap, FlaskConical, KeyRound, Loader2, MonitorSmartphone, Plane, RotateCcw, ShieldAlert, ShieldCheck, Workflow, Play } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { SeverityBadge } from "../components/security";
import { Card, CardHeader, ErrorState, Modal, PageHeader, Select, Sk } from "../components/ui";
import { useAct, useLabScenarios } from "../hooks/queries";
import { queryClient } from "../app/queryClient";
import { api } from "../services/api";
import { useAuth } from "../stores/auth";
import { useLive } from "../stores/live";
import { useUi } from "../stores/ui";
import { describeEvent } from "../utils/events";
import { fmtTime } from "../utils/format";
import { SEV_CLASS } from "../utils/severity";

const ICONS: Record<string, any> = { KeyRound, Plane, MonitorSmartphone, ShieldAlert, Activity, DatabaseZap, Bot, Workflow };
export default function Lab() {
  const s = useLabScenarios(); const user = useAuth((u) => u.user)!; const toast = useUi((u) => u.toast); const events = useLive((l) => l.events);
  const [target, setTarget] = useState("arun@example.com"); const [agent, setAgent] = useState("FinanceBot"); const [running, setRunning] = useState<string | null>(null); const [res, setRes] = useState<any>(null); const [start, setStart] = useState(0); const [reset, setReset] = useState(false);
  const run = useAct((id: string) => api<any>(`/lab/run/${id}`, { body: { target, agent } }));
  const doReset = useAct(() => api("/lab/reset", { method: "POST", body: {} }));
  const stream = events.filter((e) => e.source === "synthetic-lab").slice(0, 14); const gen = running ? events.filter((e) => e.source === "synthetic-lab" && new Date(e.timestamp).getTime() >= start - 1500).length : 0;
  const go = (id: string, total: number) => { setRunning(id); setRes(null); setStart(Date.now()); run.mutate(id, { onSuccess: (r) => { setRes(r); setRunning(null); queryClient.invalidateQueries(); }, onError: (e) => { setRunning(null); toast({ title: "Simulation failed", body: e.message }); } }); void total; };
  if (s.isError && !s.data) return <ErrorState error={s.error} onRetry={() => s.refetch()} />;
  const chain = s.data?.scenarios.find((x: any) => x.id === "attack_chain");
  return (<>
    <PageHeader title="Synthetic lab" sub="Generate realistic fake telemetry to watch detection, correlation, AI triage and response work end to end." right={user.is_admin && <button className="btn-secondary" onClick={() => setReset(true)}><RotateCcw size={14} />Reset demo data</button>} />
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-ok/30 bg-ok/[.06] px-4 py-3 text-[13px]"><ShieldCheck size={18} className="mt-px shrink-0 text-ok" /><div><b className="text-ink">Safe simulation.</b> <span className="text-dim">No real attacks are performed. Events are generated inside SentinelX with documentation-only IP addresses and never leave this application.</span></div></div>
    <div className="grid gap-5 xl:grid-cols-12">
      <div className="space-y-5 xl:col-span-7">
        {chain && <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}><Card className="relative overflow-hidden border-primary/30 card-pad"><div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary/15 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-4"><div><div className="label !text-primary mb-1">Recommended demo</div><h3 className="text-lg font-semibold">Full account-takeover chain</h3><p className="mt-1 max-w-md text-[13px] text-dim">Brute force → new device → privilege escalation → API abuse. Watch one incident form, grow and reach critical.</p></div>
            <button className="btn-primary !h-11 !px-5" disabled={!!running} onClick={() => go("attack_chain", chain.events)}>{running === "attack_chain" ? <><Loader2 size={16} className="animate-spin" />Running…</> : <><Play size={15} />Run full chain</>}</button></div></Card></motion.div>}
        <Card spot={false} className="card-pad"><CardHeader title="Targets" sub="Choose which monitored identity and agent the scenarios act on." />
          <div className="flex flex-wrap gap-4"><label className="text-xs text-mute">Identity<div className="mt-1">{s.data ? <Select label="Target identity" value={target} onChange={setTarget} options={s.data.targets.map((t: string) => ({ value: t, label: t }))} className="!w-64" /> : <Sk className="h-9 w-64" />}</div></label>
            <label className="text-xs text-mute">AI agent<div className="mt-1">{s.data ? <Select label="Target agent" value={agent} onChange={setAgent} options={s.data.agents.map((t: string) => ({ value: t, label: t }))} className="!w-52" /> : <Sk className="h-9 w-52" />}</div></label></div></Card>
        <div className="grid gap-4 sm:grid-cols-2">{!s.data ? [0, 1, 2, 3].map((i) => <Sk key={i} className="h-36" />) : s.data.scenarios.filter((x: any) => x.id !== "attack_chain").map((sc: any, i: number) => { const I = ICONS[sc.icon] ?? FlaskConical; const on = running === sc.id;
          return (<motion.div key={sc.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * .04 }}><Card className={clsx("card-pad h-full transition-colors", on && "border-primary/60")}>
            <div className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line-strong bg-elevated text-primary"><I size={17} /></span><div><div className="font-semibold text-ink">{sc.title}</div><p className="mt-0.5 text-[13px] text-dim">{sc.desc}</p></div></div>
            <div className="mt-4 flex items-center justify-between"><span className="text-xs text-mute">{sc.events} events · {sc.target === "agent" ? agent : "identity"}</span><button className="btn-secondary !h-8" disabled={!!running} onClick={() => go(sc.id, sc.events)}>{on ? <Loader2 size={14} className="animate-spin" /> : <Play size={13} />}{on ? "Running" : "Run"}</button></div></Card></motion.div>); })}</div>
      </div>
      <div className="space-y-5 xl:col-span-5">
        {(running || res) && <Card spot={false} className="card-pad border-primary/30">
          <CardHeader title={running ? "Simulation running" : "Simulation complete"} />
          {running ? <div><div className="mb-2 flex justify-between text-[13px] text-dim"><span>Generating synthetic telemetry…</span><span className="mono">{gen} events</span></div><div className="h-2 overflow-hidden rounded-full bg-elevated"><motion.div className="h-full rounded-full bg-gradient-to-r from-primary to-ai" animate={{ x: ["-100%", "100%"] }} transition={{ repeat: Infinity, duration: 1.3, ease: "easeInOut" }} style={{ width: "45%" }} /></div></div> : res && <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3 text-center">{[["Events", res.events_generated], ["Alerts", res.alerts_created], ["Risk", res.risk]].map(([k, v]) => <div key={k as string} className="rounded-xl bg-bg/50 p-3"><div className="mono text-2xl font-semibold text-ink">{v}</div><div className="text-xs text-mute">{k}</div></div>)}</div>
            {res.incident_id ? <div className="rounded-xl border border-line bg-bg/40 p-3.5"><div className="mb-1.5 flex items-center gap-2 text-[13px] text-dim">{res.incident_created ? "Incident created" : "Incident updated"}{res.severity && <SeverityBadge severity={res.severity} size="sm" />}</div><div className="font-medium text-ink">{res.incident_title}</div><Link to={`/incidents/${res.incident_id}`} className="btn-primary mt-3 w-full">Open {res.incident_id}</Link></div> : <p className="text-[13px] text-dim">Events were processed but no incident threshold was reached. Try running another scenario on the same identity.</p>}</div>}
        </Card>}
        <Card spot={false} className="card-pad"><CardHeader title="Generated events" sub="Live from the WebSocket stream" />
          <div className="max-h-[420px] space-y-px overflow-y-auto" role="log">{!stream.length && <p className="py-8 text-center text-[13px] text-dim">Run a scenario to see events appear here in real time.</p>}
            {stream.map((e) => <div key={e.id} className="grid grid-cols-[62px_1fr_34px] items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] animate-flash"><span className="mono text-mute">{fmtTime(e.timestamp)}</span><span className="truncate text-dim">{describeEvent(e)}</span><span className={clsx("mono text-right font-semibold", SEV_CLASS[e.severity].text)}>{e.risk}</span></div>)}</div></Card>
      </div>
    </div>
    <Modal open={reset} onClose={() => setReset(false)} title="Reset demo data?" tone="danger" footer={<><button className="btn-ghost" onClick={() => setReset(false)}>Cancel</button><button className="btn-danger" disabled={doReset.isPending} onClick={() => doReset.mutate(undefined as never, { onSuccess: () => { setReset(false); setRes(null); toast({ title: "Demo data reset" }); queryClient.invalidateQueries(); }, onError: (e) => toast({ title: "Reset failed", body: e.message }) })}>{doReset.isPending ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}Reset everything</button></>}>
      <p className="text-[13px]">This deletes all incidents, alerts, events and audit history from the demo database and re-creates the starting dataset. Users and passwords are restored to defaults.</p></Modal>
  </>);
}
