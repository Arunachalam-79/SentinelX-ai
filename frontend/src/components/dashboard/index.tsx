import { motion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, Minus, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, Cell, Line, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { RiskScore, SeverityBadge } from "../security";
import { Card, CardHeader, ChartSkeleton, CountUp, Segmented, Sk } from "../ui";
import { useThreatActivity } from "../../hooks/queries";
import { useLive } from "../../stores/live";
import type { Overview, Severity, ThreatPoint, SecEvent } from "../../types";
import { EVENT_ICON, EventFallback, describeEvent } from "../../utils/events";
import { fmtTime } from "../../utils/format";
import { SEV_CLASS, SEV_HEX } from "../../utils/severity";

export function MetricCard({ label, value, icon, tone = "primary", foot, delay = 0, children }: { label: string; value: number; icon: ReactNode; tone?: "primary" | Severity; foot?: ReactNode; delay?: number; children?: ReactNode }) {
  const col = tone === "primary" ? "text-primary border-primary/30 bg-primary/10" : `${SEV_CLASS[tone].text} ${SEV_CLASS[tone].border} ${SEV_CLASS[tone].bg}`;
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: .4, ease: "easeOut" }}>
      <Card className="card-pad h-full overflow-hidden">
        <div className="flex items-start justify-between"><span className="label">{label}</span><span className={clsx("grid h-8 w-8 place-items-center rounded-lg border", col)}>{icon}</span></div>
        <div className="mt-3 flex items-end gap-3"><CountUp value={value} className="text-[40px] font-semibold leading-none tracking-tight tabular-nums" />{children}</div>
        <div className="mt-3 text-[13px] text-dim">{foot}</div>
        <div className={clsx("pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full opacity-[.13] blur-2xl", tone === "primary" ? "bg-primary" : SEV_CLASS[tone].dot)} />
      </Card>
    </motion.div>
  );
}
export const Trend = ({ pct, last }: { pct: number | null; last?: number }) => pct === null ? <span className="text-dim">{last ?? 0} new in the last 6 h</span> : pct === 0 ? <span className="inline-flex items-center gap-1 text-mute"><Minus size={13} />No change</span>
  : <span className={clsx("inline-flex items-center gap-1 font-medium", pct > 0 ? "text-danger" : "text-ok")}>{pct > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{Math.abs(pct)}% <span className="font-normal text-mute">vs prior 6 h</span></span>;

function ChartTip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null; const p: ThreatPoint = payload[0].payload;
  return (<div className="rounded-lg border border-line-strong bg-elevated/95 px-3 py-2 text-xs shadow-xl backdrop-blur"><div className="mb-1 font-medium text-ink">{label}</div>
    {[["Threat events", p.threats, "#38BDF8"], ["High", p.high, SEV_HEX.HIGH], ["Critical", p.critical, SEV_HEX.CRITICAL]].map(([n, v, c]) => <div key={n as string} className="flex items-center justify-between gap-6"><span className="flex items-center gap-1.5 text-dim"><i className="h-2 w-2 rounded-full" style={{ background: c as string }} />{n}</span><span className="mono text-ink">{v}</span></div>)}</div>);
}
export function ThreatChart({ eventsPerMin }: { eventsPerMin?: number }) {
  const [range, setRange] = useState<"24h" | "7d" | "30d">("24h"); const q = useThreatActivity(range);
  const pts = q.data?.points ?? [];
  return (
    <Card className="card-pad h-full" spot={false}>
      <CardHeader title="Threat activity" sub={eventsPerMin !== undefined ? `${eventsPerMin} events/min right now · flagged events (risk ≥ 40) over time` : "Flagged events over time"}
        right={<Segmented label="Time range" value={range} onChange={setRange} options={[{ id: "24h", label: "24H" }, { id: "7d", label: "7D" }, { id: "30d", label: "30D" }]} />} />
      {q.isLoading && !pts.length ? <ChartSkeleton /> : (
        <div className="h-[270px]" role="img" aria-label="Chart of threat events over time">
          <ResponsiveContainer width="100%" height="100%"><AreaChart data={pts} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
            <defs><linearGradient id="tg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#38BDF8" stopOpacity={.45} /><stop offset="100%" stopColor="#38BDF8" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid stroke="rgb(32 41 56)" strokeDasharray="3 5" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: "#64748B", fontSize: 11 }} tickLine={false} axisLine={false} interval={range === "24h" ? 7 : range === "7d" ? 0 : 4} />
            <YAxis tick={{ fill: "#64748B", fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
            <RTooltip content={<ChartTip />} cursor={{ stroke: "#38BDF8", strokeOpacity: .3 }} />
            <Area type="monotone" dataKey="threats" stroke="#38BDF8" strokeWidth={2} fill="url(#tg)" animationDuration={900} />
            <Line type="monotone" dataKey="high" stroke={SEV_HEX.HIGH} strokeWidth={1.5} dot={false} animationDuration={900} />
            <Line type="monotone" dataKey="critical" stroke={SEV_HEX.CRITICAL} strokeWidth={1.8} dot={false} animationDuration={900} />
          </AreaChart></ResponsiveContainer></div>)}
      <div className="mt-2 flex gap-4 text-xs text-dim">{[["Threat events", "#38BDF8"], ["High", SEV_HEX.HIGH], ["Critical", SEV_HEX.CRITICAL]].map(([n, c]) => <span key={n} className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: c }} />{n}</span>)}</div>
    </Card>
  );
}
export function RiskDistribution({ dist }: { dist?: Overview["risk_distribution"] }) {
  const order: Severity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"]; const total = dist ? order.reduce((a, k) => a + dist[k], 0) : 0;
  return (
    <Card className="card-pad h-full" spot={false}>
      <CardHeader title="Risk distribution" sub="Identities, devices and AI agents by risk band" />
      {!dist ? <Sk className="mx-auto h-48 w-48 rounded-full" /> : (<>
        <div className="relative mx-auto h-[190px] w-[190px]" role="img" aria-label={order.map((k) => `${dist[k]} ${k.toLowerCase()}`).join(", ")}>
          <ResponsiveContainer><PieChart><Pie data={order.map((k) => ({ name: k, value: Math.max(dist[k], 0.0001) }))} dataKey="value" innerRadius={62} outerRadius={88} paddingAngle={3} stroke="none" startAngle={90} endAngle={-270} animationDuration={900} cornerRadius={4}>
            {order.map((k) => <Cell key={k} fill={SEV_HEX[k]} />)}</Pie></PieChart></ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center"><span className="text-3xl font-semibold tabular-nums">{total}</span><span className="text-[11px] uppercase tracking-wider text-mute">entities</span></div>
        </div>
        <ul className="mt-4 space-y-2">{order.map((k) => <li key={k} className="flex items-center justify-between text-[13px]"><span className="flex items-center gap-2"><i className={clsx("h-2.5 w-2.5 rounded-sm", SEV_CLASS[k].dot)} /><span className="text-dim">{k.charAt(0) + k.slice(1).toLowerCase()}</span></span><span className="mono text-ink">{dist[k]} <span className="text-mute">· {total ? Math.round((dist[k] / total) * 100) : 0}%</span></span></li>)}</ul></>)}
    </Card>
  );
}

export function LiveEventFeed({ initial, limit = 9, compact }: { initial?: SecEvent[]; limit?: number; compact?: boolean }) {
  const live = useLive(); const [paused, setPaused] = useState(false); const [frozen, setFrozen] = useState<SecEvent[]>([]);
  useEffect(() => { if (initial) live.seed(initial); }, [initial]); // eslint-disable-line
  useEffect(() => { if (paused) setFrozen(live.events); }, [paused]); // eslint-disable-line
  const list = (paused ? frozen : live.events).slice(0, limit);
  return (
    <Card className="card-pad" spot={false}>
      <CardHeader title={<span className="flex items-center gap-2">Live security events{!paused && live.status === "live" && <span className="relative flex h-2 w-2"><span className="absolute h-full w-full animate-ping2 rounded-full bg-ok" /><span className="h-2 w-2 rounded-full bg-ok" /></span>}</span>} sub={paused ? "Paused. New events are still being collected." : "Streaming over WebSocket"}
        right={<><button className="btn-secondary !h-8" onClick={() => setPaused(!paused)}>{paused ? <><Play size={13} />Resume</> : <><Pause size={13} />Pause</>}</button>{!compact && <Link to="/events" className="btn-ghost !h-8">View all</Link>}</>} />
      <div className="-mx-1 overflow-x-auto"><div className="min-w-[640px]" role="log" aria-live="off" aria-label="Live security events">
        {!list.length && <div className="py-10 text-center text-dim">Waiting for events… Run a scenario in the Synthetic Lab.</div>}
        {list.map((e) => { const I = EVENT_ICON[e.event_type] ?? EventFallback; const hot = e.severity === "CRITICAL" || e.severity === "HIGH";
          return (<Link key={e.id} to={`/events?q=${e.id}`} className={clsx("grid grid-cols-[72px_22px_minmax(0,1.1fr)_minmax(0,1.5fr)_110px_44px_88px] items-center gap-3 rounded-lg px-2 py-2 text-[13px] transition-colors hover:bg-hover/70", live.fresh.has(e.id) && !paused && "animate-flash")}>
            <span className="mono text-mute">{fmtTime(e.timestamp)}</span><I size={15} className={hot ? SEV_CLASS[e.severity].text : "text-mute"} aria-hidden />
            <span className="truncate text-ink">{e.entity ?? "—"}</span><span className="truncate text-dim">{describeEvent(e)}</span><span className="mono truncate text-mute">{e.ip_address}</span>
            <span className={clsx("mono text-right font-semibold", SEV_CLASS[e.severity].text)}>{e.risk}</span><SeverityBadge severity={e.severity} size="sm" plain /></Link>); })}
      </div></div>
    </Card>
  );
}
export function TopRisky({ items }: { items?: Overview["top_risky"] }) {
  return (
    <Card className="card-pad h-full" spot={false}>
      <CardHeader title="Top risky entities" sub="Highest current risk across identities and agents" right={<Link to="/identities" className="btn-ghost !h-8">All identities</Link>} />
      {!items ? <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Sk key={i} className="h-12" />)}</div> : (
        <ul className="space-y-1.5">{items.map((r, i) => (
          <motion.li key={r.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: .1 + i * .05 }}>
            <Link to={r.type === "agent" ? `/agents/${r.id}` : `/identities/${r.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-hover/70">
              <span className="mono w-4 text-xs text-mute">{i + 1}</span>
              <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium text-ink">{r.label}</div><div className="truncate text-xs text-mute">{r.note || (r.type === "agent" ? "AI agent" : "Identity")}</div></div>
              <RiskScore score={r.score} size="md" /><SeverityBadge severity={r.severity} size="sm" plain /></Link></motion.li>))}</ul>)}
    </Card>
  );
}
