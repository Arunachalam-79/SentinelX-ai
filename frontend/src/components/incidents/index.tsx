import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Database, Fingerprint, KeyRound, MonitorSmartphone, Network, ShieldAlert, Bot, Server } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Graph3D } from "../three/Graph3D";
import { SeverityBadge } from "../security";
import { Async, Drawer, EmptyState, TimelineSkeleton } from "../ui";
import { useGraph, useTimeline } from "../../hooks/queries";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/api";
import type { SecEvent, TimelineItem } from "../../types";
import { describeEvent } from "../../utils/events";
import { fmtDateTime, fmtTime } from "../../utils/format";
import { SEV_CLASS, SEV_HEX } from "../../utils/severity";

export function EventDrawer({ event, onClose }: { event: SecEvent | null; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ["event", event?.id], queryFn: () => api<any>(`/events/${event!.id}`), enabled: !!event });
  const rows = event ? [["Event ID", event.id], ["Type", event.event_type], ["Entity", event.entity], ["Time", fmtDateTime(event.timestamp)], ["Source IP", event.ip_address], ["Location", `${event.city}, ${event.country}`], ["Resource", event.resource || "—"], ["Action", event.action || "—"], ["Result", event.result], ["Source", event.source], ["User agent", event.user_agent || "—"]] : [];
  return (
    <Drawer open={!!event} onClose={onClose} title={event ? describeEvent(event) : ""} sub={event && <span className="mono">{event.id}</span>}>
      {event && <div className="space-y-5">
        <div className="flex items-center gap-3"><SeverityBadge severity={event.severity} /><span className="mono text-lg font-semibold">risk {event.risk}</span>{event.metadata?.ml_score !== undefined && <span className="chip">ML anomaly {event.metadata.ml_score}/100</span>}</div>
        <dl className="divide-y divide-line rounded-xl border border-line">{rows.map(([k, v]) => <div key={k as string} className="grid grid-cols-[110px_1fr] gap-3 px-3.5 py-2.5 text-[13px]"><dt className="text-mute">{k}</dt><dd className="mono break-all text-ink">{String(v)}</dd></div>)}</dl>
        {!!data?.incident_ids?.length && <div><div className="label mb-2">Part of</div><div className="flex flex-wrap gap-2">{data.incident_ids.map((i: string) => <Link key={i} to={`/incidents/${i}`} className="btn-secondary !h-8 mono">{i}</Link>)}</div></div>}
        <div><div className="label mb-2">Metadata</div><pre className="mono max-h-64 overflow-auto rounded-xl border border-line bg-bg/60 p-3.5 text-[12px] text-dim">{JSON.stringify(event.metadata, null, 2)}</pre></div>
      </div>}
    </Drawer>
  );
}

export function IncidentTimeline({ id }: { id: string }) {
  const q = useTimeline(id); const [open, setOpen] = useState<Set<string>>(new Set()); const [ev, setEv] = useState<SecEvent | null>(null);
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  return (<>
    <Async q={q} skeleton={<TimelineSkeleton />} empty={(d) => (!d.items.length ? <EmptyState title="No events yet" body="Related events will appear here as they are correlated into this incident." /> : null)}>
      {(d) => (
        <ol className="relative ml-1.5 space-y-0 border-l border-line-strong pl-6" aria-label="Incident timeline">
          {d.items.map((t: TimelineItem, i) => { const c = SEV_CLASS[t.severity]; const isOpen = open.has(t.id); const group = t.kind === "group";
            return (
              <motion.li key={t.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i * .06, .5) }} className="relative pb-6 last:pb-0">
                <span className={clsx("absolute -left-[31px] top-1 grid h-4 w-4 place-items-center rounded-full border-2 border-bg", c.dot, t.severity === "CRITICAL" && "shadow-[0_0_14px_rgb(var(--danger))]")} />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="mono text-xs text-mute">{fmtTime(t.timestamp)}</span><button className="text-left text-[13.5px] font-medium text-ink hover:underline" onClick={() => (group ? toggle(t.id) : setEv(t.event!))}>{t.title}</button><SeverityBadge severity={t.severity} size="sm" plain />{t.ml_score !== undefined && t.ml_score >= 60 && <span className="chip !text-[10px]">ML {t.ml_score}</span>}</div>
                <div className="mt-0.5 text-xs text-mute">{t.detail} · {t.source}</div>
                {group && t.children && t.children.length > 1 && <button onClick={() => toggle(t.id)} className="mt-1.5 inline-flex items-center gap-1 text-xs text-primary" aria-expanded={isOpen}><ChevronDown size={13} className={clsx("transition-transform", isOpen && "rotate-180")} />{isOpen ? "Hide" : "Show"} {t.event_type === "API_REQUEST" ? "requests" : "attempts"}</button>}
                <AnimatePresence>{group && isOpen && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden"><div className="mt-2 max-h-56 space-y-px overflow-y-auto rounded-lg border border-line bg-bg/40">{t.children!.map((c) => <button key={c.id} onClick={() => setEv(c)} className="grid w-full grid-cols-[70px_1fr_auto] gap-3 px-3 py-1.5 text-left text-xs hover:bg-hover"><span className="mono text-mute">{fmtTime(c.timestamp)}</span><span className="truncate text-dim">{c.event_type === "API_REQUEST" ? `${Math.round(c.metadata?.rate_per_hr ?? 0)}/hr` : c.user_agent || c.ip_address}</span><span className="mono text-mute">{c.id.slice(0, 10)}</span></button>)}</div></motion.div>}</AnimatePresence>
              </motion.li>); })}
        </ol>)}
    </Async>
    <EventDrawer event={ev} onClose={() => setEv(null)} />
  </>);
}

const KIND_ICON: Record<string, any> = { identity: Fingerprint, agent: Bot, ip: Network, device: MonitorSmartphone, privilege: KeyRound, resource: Server, data: Database };
export function AttackGraph({ id }: { id: string }) {
  const q = useGraph(id);
  return (
    <Async q={q} skeleton={<div className="skeleton h-[460px]" />} empty={(d) => (d.nodes.length < 2 ? <EmptyState title="Not enough relationships yet" body="The attack path graph appears once events link sources, devices, identities and resources." icon={<ShieldAlert size={22} />} /> : null)}>
      {(d) => (<div>
        <div className="relative overflow-hidden rounded-xl border border-line bg-bg/50"><Graph3D data={d} height={460} />
          <div className="pointer-events-none absolute left-3 top-3 text-[11px] text-mute">Drag to orbit · scroll to zoom · hover a node</div></div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-dim">{Object.entries(KIND_ICON).filter(([k]) => d.nodes.some((n) => n.kind === k)).map(([k, I]) => <span key={k} className="flex items-center gap-1.5"><I size={13} className="text-mute" />{k === "ip" ? "Source IP" : k.charAt(0).toUpperCase() + k.slice(1)}</span>)}
          <span className="ml-auto flex items-center gap-3">{(["LOW", "HIGH", "CRITICAL"] as const).map((s) => <span key={s} className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: s === "LOW" ? "#38BDF8" : SEV_HEX[s] }} />{s === "LOW" ? "Normal" : s.charAt(0) + s.slice(1).toLowerCase()}</span>)}</span></div>
      </div>)}
    </Async>
  );
}
