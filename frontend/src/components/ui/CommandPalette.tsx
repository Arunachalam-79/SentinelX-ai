import { AnimatePresence, motion } from "framer-motion";
import { Bot, Fingerprint, Radar, Search, Siren, Activity, Bell } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/api";
import { useUi } from "../../stores/ui";
import { SeverityBadge } from "../security";
import { useDebounced } from ".";

const GROUPS = [["incidents", "Incidents", Siren], ["identities", "Identities", Fingerprint], ["devices", "Devices", Radar], ["agents", "AI agents", Bot], ["alerts", "Alerts", Bell], ["events", "Events", Activity]] as const;

export function CommandPalette() {
  const { searchOpen, setSearch } = useUi(); const nav = useNavigate(); const [q, setQ] = useState(""); const [idx, setIdx] = useState(0); const dq = useDebounced(q, 200); const ref = useRef<HTMLInputElement>(null);
  const { data, isFetching } = useQuery({ queryKey: ["search", dq], queryFn: () => api<Record<string, any[]>>("/search", { query: { q: dq } }), enabled: searchOpen && dq.trim().length >= 2 });
  const flat = useMemo(() => GROUPS.flatMap(([k, label, Icon]) => (data?.[k] ?? []).map((r) => ({ ...r, group: label, Icon }))), [data]);
  useEffect(() => { if (searchOpen) { setQ(""); setIdx(0); setTimeout(() => ref.current?.focus(), 40); } }, [searchOpen]);
  useEffect(() => setIdx(0), [dq]);
  const go = (href: string) => { setSearch(false); nav(href); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setSearch(false);
    if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(flat.length - 1, i + 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    if (e.key === "Enter" && flat[idx]) go(flat[idx].href);
  };
  let last = "";
  return (
    <AnimatePresence>{searchOpen && (
      <div className="fixed inset-0 z-[95] grid place-items-start justify-center px-4 pt-[12vh]" onKeyDown={onKey}>
        <motion.div className="absolute inset-0 bg-black/65 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSearch(false)} />
        <motion.div role="dialog" aria-modal="true" aria-label="Search" initial={{ opacity: 0, y: -12, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: .16 }}
          className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-line-strong bg-elevated shadow-2xl">
          <div className="flex items-center gap-3 border-b border-line px-4"><Search size={17} className="text-mute" />
            <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search identities, incidents, devices, IPs, events" aria-label="Search" className="h-14 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-mute" />
            {isFetching && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line-strong border-t-primary" aria-hidden />}</div>
          <div className="max-h-[52vh] overflow-y-auto p-2" role="listbox">
            {dq.trim().length < 2 && <div className="px-3 py-8 text-center text-sm text-mute">Type at least two characters. Try <button className="text-primary" onClick={() => setQ("arun")}>arun</button>, <button className="text-primary" onClick={() => setQ("INC-")}>INC-</button> or <button className="text-primary" onClick={() => setQ("203.0.113")}>203.0.113</button></div>}
            {dq.trim().length >= 2 && !isFetching && !flat.length && <div className="px-3 py-8 text-center text-sm text-mute">No results for “{dq}”</div>}
            {flat.map((r, i) => { const head = r.group !== last; last = r.group; return (
              <div key={r.group + r.id}>{head && <div className="label px-3 pb-1 pt-3">{r.group}</div>}
                <button role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={() => go(r.href)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${i === idx ? "bg-primary/10" : ""}`}>
                  <r.Icon size={16} className="shrink-0 text-mute" /><div className="min-w-0 flex-1"><div className="truncate text-[13px] text-ink">{r.title}</div><div className="truncate text-xs text-mute">{r.sub}</div></div>{r.severity && <SeverityBadge severity={r.severity} size="sm" plain />}
                </button></div>); })}
          </div>
        </motion.div>
      </div>)}</AnimatePresence>
  );
}
