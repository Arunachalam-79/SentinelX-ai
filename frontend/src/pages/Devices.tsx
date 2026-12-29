import { Ban, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DeviceTrust, SecuritySignal } from "../components/security";
import { Card, Drawer, ErrorState, PageHeader, Select, TableSkeleton, useDebounced } from "../components/ui";
import { DataTable } from "../components/ui/DataTable";
import { SearchBox } from "../components/ui/SearchBox";
import { useAct, useDevice, useDevices } from "../hooks/queries";
import { api } from "../services/api";
import { useAuth } from "../stores/auth";
import { useUi } from "../stores/ui";
import { describeEvent } from "../utils/events";
import { fmtDateTime, timeAgo } from "../utils/format";
import clsx from "clsx";

export default function Devices() {
  const [sp, setSp] = useSearchParams(); const [q, setQ] = useState(""); const [tr, setTr] = useState(""); const dq = useDebounced(q); const open = sp.get("open");
  const r = useDevices({ q: dq, trusted: tr === "" ? undefined : tr === "yes" }); const d = useDevice(open); const can = useAuth((s) => s.user?.can_respond); const toast = useUi((s) => s.toast);
  const op = useAct((v: { id: string; op: "trust" | "revoke" }) => api(`/devices/${v.id}/${v.op}`, { method: "POST", body: {} }), ["devices", "device", "audit", "identity"]);
  return (
    <>
      <PageHeader title="Devices" sub="Device trust is scored from history, location, browser and MFA signals. Untrusted devices raise identity risk." />
      <Card spot={false}>
        <div className="flex flex-wrap gap-2.5 border-b border-line p-4"><SearchBox value={q} onChange={setQ} placeholder="Search device ID, owner or IP" label="Search devices" className="min-w-[240px] flex-1" />
          <Select label="Trust" value={tr} onChange={setTr} options={[{ value: "", label: "All devices" }, { value: "yes", label: "Trusted" }, { value: "no", label: "Untrusted" }]} /></div>
        {r.isLoading && !r.data ? <TableSkeleton rows={10} /> : r.isError && !r.data ? <ErrorState error={r.error} onRetry={() => r.refetch()} /> : (
          <DataTable label="Devices" rows={r.data!.items} rowKey={(x) => x.id} onRowClick={(x) => setSp({ open: x.id })} minWidth={880}
            cols={[{ key: "c", header: "Device", cell: (x) => <div><div className="font-medium text-ink">{x.name}</div><div className="mono text-[11px] text-mute">{x.code} · {x.platform} · {x.browser}</div></div> },
              { key: "o", header: "Owner", cell: (x) => <span className="text-dim">{x.owner}</span> },
              { key: "t", header: "Trust", cell: (x) => <div className="flex items-center gap-2.5"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-elevated"><div className={clsx("h-full rounded-full", !x.is_trusted || x.trust_score < 40 ? "bg-danger" : x.trust_score < 60 ? "bg-warn" : x.trust_score < 85 ? "bg-primary" : "bg-ok")} style={{ width: `${x.trust_score}%` }} /></div><span className="mono text-ink">{x.trust_score}</span></div> },
              { key: "s", header: "Status", cell: (x) => (x.is_trusted ? <span className="text-ok">Trusted</span> : <span className="font-medium text-danger">Untrusted</span>) },
              { key: "i", header: "Last IP", hideBelow: "md", cell: (x) => <span className="mono text-dim">{x.ip}<span className="text-mute"> · {x.city}</span></span> },
              { key: "l", header: "Last seen", hideBelow: "lg", cell: (x) => <span className="text-mute">{timeAgo(x.last_seen)}</span> }]} />)}
      </Card>
      <Drawer open={!!open} onClose={() => setSp({})} title={d.data?.name ?? "Device"} sub={d.data && <span className="mono">{d.data.code} · {d.data.owner}</span>}>
        {d.data && <div className="space-y-6">
          <DeviceTrust score={d.data.trust_score} trusted={d.data.is_trusted} />
          <div><div className="label mb-3">Trust signals</div><div className="space-y-2.5">{d.data.signals?.map((s) => <SecuritySignal key={s.label} ok={s.ok} label={s.label} />)}</div></div>
          <dl className="divide-y divide-line rounded-xl border border-line text-[13px]">{[["Platform", d.data.platform], ["Browser", d.data.browser], ["Last IP", d.data.ip], ["Location", `${d.data.city}, ${d.data.country}`], ["First seen", fmtDateTime(d.data.first_seen)], ["Last seen", fmtDateTime(d.data.last_seen)]].map(([k, v]) => <div key={k} className="grid grid-cols-[100px_1fr] gap-3 px-3.5 py-2.5"><dt className="text-mute">{k}</dt><dd className="mono text-ink">{v}</dd></div>)}</dl>
          {can && <div className="flex gap-2"><button className="btn-secondary flex-1" onClick={() => op.mutate({ id: d.data!.id, op: "trust" }, { onSuccess: () => toast({ title: "Device trusted" }) })}><ShieldCheck size={15} />Trust device</button><button className="btn-danger flex-1" onClick={() => op.mutate({ id: d.data!.id, op: "revoke" }, { onSuccess: () => toast({ title: "Device revoked", body: "Trust dropped and logged" }) })}><Ban size={15} />Revoke</button></div>}
          <div><div className="label mb-2">Recent events</div><ul className="space-y-1.5">{d.data.events?.slice(0, 8).map((e) => <li key={e.id} className="flex justify-between gap-3 text-[13px]"><span className="text-dim">{describeEvent(e)}</span><span className="mono text-xs text-mute">{timeAgo(e.timestamp)}</span></li>)}</ul></div>
        </div>}
      </Drawer>
    </>
  );
}
