import { Crosshair, Globe2, RotateCw } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { ThreatGlobe } from "../three/ThreatGlobe";
import { SeverityBadge } from "../security";
import { Card, CardHeader, Segmented, Sk } from "../ui";
import type { Geo, Severity } from "../../types";
import { SEV_CLASS, SEV_HEX } from "../../utils/severity";

export function ThreatMap({ geo, loading }: { geo?: Geo; loading: boolean }) {
  const [filter, setFilter] = useState<"ALL" | Severity>("ALL"); const [sel, setSel] = useState<string | null>(null);
  const view = useMemo(() => geo && { ...geo, sources: filter === "ALL" ? geo.sources : geo.sources.filter((s) => s.severity === filter) }, [geo, filter]);
  const picked = view?.sources.find((s) => s.id === sel) ?? null; const total = geo?.sources.reduce((a, s) => a + s.events, 0) ?? 0;
  return (
    <Card className="overflow-hidden" spot={false}>
      <div className="card-pad pb-0"><CardHeader icon={<Globe2 size={16} className="text-primary" />} title="Global threat map" sub={`${total} suspicious events from ${geo?.sources.length ?? 0} locations in 24 h · drag to rotate, scroll to zoom, click a source`}
        right={<Segmented label="Severity filter" value={filter} onChange={(v) => { setFilter(v); setSel(null); }} options={[{ id: "ALL", label: "All" }, { id: "CRITICAL", label: "Critical" }, { id: "HIGH", label: "High" }, { id: "MEDIUM", label: "Medium" }]} />} /></div>
      <div className="relative">
        {loading && !geo ? <Sk className="mx-4 mb-4 h-[480px]" /> : <ThreatGlobe geo={view} selectedId={sel} onSelect={setSel} height={480} />}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgb(var(--surface))_100%)]" />
        <div className="absolute bottom-3 left-4 hidden gap-3 text-[11px] text-dim sm:flex">{(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as Severity[]).map((s) => <span key={s} className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: SEV_HEX[s] }} />{s.charAt(0) + s.slice(1).toLowerCase()}</span>)}<span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-primary" />Chennai edge</span></div>
        {picked && (
          <div className="absolute right-3 top-2 w-60 rounded-xl border border-line-strong bg-elevated/95 p-3.5 shadow-xl backdrop-blur">
            <div className="flex items-start justify-between gap-2"><div><div className="font-semibold text-ink">{picked.city}</div><div className="text-xs text-mute">{picked.country} · <span className="mono">{picked.ip}</span></div></div><SeverityBadge severity={picked.severity} size="sm" /></div>
            <div className="mt-2.5 text-[13px] text-dim">{picked.events} suspicious events · peak risk <b className={SEV_CLASS[picked.severity].text}>{picked.risk}</b></div><div className="text-xs text-mute">Most common: {picked.top_event}</div>
            <div className="mt-3 flex gap-2"><Link to={`/events?q=${picked.ip}`} className="btn-secondary !h-8 flex-1 !text-xs">View events</Link><button className="btn-ghost !h-8 !px-2" onClick={() => setSel(null)} aria-label="Reset view"><RotateCw size={14} /></button></div>
          </div>)}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3" role="list" aria-label="Threat sources">
        {(view?.sources ?? []).slice(0, 8).map((s) => (
          <button key={s.id} role="listitem" onClick={() => setSel(s.id === sel ? null : s.id)} aria-pressed={s.id === sel} className={clsx("chip transition-colors hover:text-ink", s.id === sel && "border-primary text-ink")}>
            <i className="h-2 w-2 rounded-full" style={{ background: SEV_HEX[s.severity] }} />{s.city}<span className="mono text-mute">{s.events}</span>{s.id === sel && <Crosshair size={11} className="text-primary" />}</button>))}
        {view && !view.sources.length && <span className="text-sm text-mute">No sources match this filter.</span>}
      </div>
    </Card>
  );
}
