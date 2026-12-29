import { AnimatePresence, animate, motion } from "framer-motion";
import { AlertOctagon, ChevronLeft, ChevronRight, Inbox, RefreshCw, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import clsx from "clsx";

/* ---------- Card with cursor spotlight ---------- */
export function Card({ className, spot = true, children, ...rest }: ComponentProps<"div"> & { spot?: boolean }) {
  return (
    <div
      {...rest}
      className={clsx("card", spot && "card-spot", className)}
      onMouseMove={(e) => { if (!spot) return; const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`); e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`); }}
    >{children}</div>
  );
}
export function CardHeader({ title, sub, right, icon }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4">
      <div className="min-w-0"><div className="flex items-center gap-2 h-section">{icon}{title}</div>{sub && <div className="text-xs text-mute mt-0.5">{sub}</div>}</div>
      {right && <div className="shrink-0 flex items-center gap-2">{right}</div>}
    </div>
  );
}
export const PageHeader = ({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
    <div><h1 className="h-page">{title}</h1>{sub && <p className="text-dim mt-1 max-w-2xl">{sub}</p>}</div>
    {right && <div className="flex items-center gap-2 flex-wrap">{right}</div>}
  </div>
);

/* ---------- Count-up number ---------- */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null); const prev = useRef(0);
  useEffect(() => {
    const c = animate(prev.current, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => { if (ref.current) ref.current.textContent = String(Math.round(v)); } });
    prev.current = value; return () => c.stop();
  }, [value]);
  return <span ref={ref} className={className}>{value}</span>;
}

/* ---------- Modal & Drawer ---------- */
function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>("[data-autofocus],button,input,select")?.focus(), 60);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>("button,[href],input,select,textarea,[tabindex]:not([tabindex='-1'])")].filter((x) => !x.hasAttribute("disabled"));
        if (!f.length) return; const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", key); document.body.style.overflow = "hidden";
    return () => { clearTimeout(t); document.removeEventListener("keydown", key); document.body.style.overflow = ""; prev?.focus?.(); };
  }, [open, onClose]);
  return ref;
}
export function Modal({ open, onClose, title, children, footer, tone }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; tone?: "danger" }) {
  const ref = useDialog(open, onClose); const id = useId();
  return (
    <AnimatePresence>{open && (
      <div className="fixed inset-0 z-[80] grid place-items-center p-4">
        <motion.div className="absolute inset-0 bg-black/65 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
        <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} initial={{ opacity: 0, y: 14, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: .98 }} transition={{ duration: .18 }}
          className={clsx("relative w-full max-w-md rounded-2xl border bg-elevated shadow-2xl", tone === "danger" ? "border-danger/40" : "border-line-strong")}>
          <div className="flex items-center justify-between px-5 pt-4"><h2 id={id} className="text-base font-semibold">{title}</h2><button className="btn-ghost !h-8 !px-2" onClick={onClose} aria-label="Close dialog"><X size={16} /></button></div>
          <div className="px-5 py-4 text-dim">{children}</div>
          {footer && <div className="flex justify-end gap-2 px-5 pb-4">{footer}</div>}
        </motion.div>
      </div>)}
    </AnimatePresence>
  );
}
export function Drawer({ open, onClose, title, sub, children, width = "max-w-lg" }: { open: boolean; onClose: () => void; title: ReactNode; sub?: ReactNode; children: ReactNode; width?: string }) {
  const ref = useDialog(open, onClose); const id = useId();
  return (
    <AnimatePresence>{open && (
      <div className="fixed inset-0 z-[70]">
        <motion.div className="absolute inset-0 bg-black/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
        <motion.aside ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 32, stiffness: 320 }}
          className={clsx("absolute right-0 top-0 h-full w-full overflow-y-auto border-l border-line-strong bg-surface shadow-2xl", width)}>
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-surface/95 backdrop-blur px-5 py-4">
            <div className="min-w-0"><h2 id={id} className="text-base font-semibold truncate">{title}</h2>{sub && <div className="text-xs text-mute mt-0.5">{sub}</div>}</div>
            <button className="btn-ghost !h-8 !px-2" onClick={onClose} aria-label="Close panel"><X size={16} /></button>
          </div>
          <div className="p-5">{children}</div>
        </motion.aside>
      </div>)}
    </AnimatePresence>
  );
}

/* ---------- Tabs / Segmented / Toggle ---------- */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  const gid = useId();
  return (
    <div role="tablist" className="flex gap-1 border-b border-line overflow-x-auto">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={clsx("relative px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors", value === t.id ? "text-ink" : "text-mute hover:text-dim")}>
          {t.label}{t.count !== undefined && <span className="ml-1.5 text-[11px] text-mute">{t.count}</span>}
          {value === t.id && <motion.span layoutId={`tab-${gid}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-primary" />}
        </button>
      ))}
    </div>
  );
}
export function Segmented<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line-strong bg-bg/60 p-0.5">
      {options.map((o) => (
        <button key={o.id} role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={clsx("px-3 h-7 rounded-md text-xs font-medium transition-colors", value === o.id ? "bg-elevated text-ink shadow-sm" : "text-mute hover:text-dim")}>{o.label}</button>
      ))}
    </div>
  );
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={clsx("relative h-5 w-9 shrink-0 rounded-full border transition-colors disabled:opacity-40", checked ? "bg-primary/90 border-primary" : "bg-elevated border-line-strong")}>
      <span className={clsx("absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-all", checked ? "left-[18px]" : "left-0.5")} />
    </button>
  );
}
export function Select({ value, onChange, options, label, className }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string; className?: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={clsx("input !w-auto pr-8 cursor-pointer", className)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
export function Tooltip({ text, children, side = "right" }: { text: string; children: ReactNode; side?: "right" | "top" }) {
  return (
    <span className="group/tt relative inline-flex">{children}
      <span role="tooltip" className={clsx("pointer-events-none absolute z-50 whitespace-nowrap rounded-md border border-line-strong bg-elevated px-2 py-1 text-xs text-ink opacity-0 shadow-lg transition-opacity group-hover/tt:opacity-100 group-focus-within/tt:opacity-100",
        side === "right" ? "left-full top-1/2 ml-2 -translate-y-1/2" : "bottom-full left-1/2 mb-2 -translate-x-1/2")}>{text}</span>
    </span>
  );
}
export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (p: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center justify-end gap-2 pt-3" aria-label="Pagination">
      <button className="btn-ghost !px-2" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
      <span className="text-xs text-mute">Page {page} of {pages}</span>
      <button className="btn-ghost !px-2" disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
    </nav>
  );
}

/* ---------- Loading / empty / error ---------- */
export const Sk = ({ className }: { className?: string }) => <div className={clsx("skeleton", className)} aria-hidden />;
export const CardSkeleton = ({ lines = 3 }: { lines?: number }) => (<Card spot={false} className="card-pad" aria-busy><Sk className="h-3 w-24 mb-4" /><Sk className="h-9 w-20 mb-3" />{Array.from({ length: lines - 2 }).map((_, i) => <Sk key={i} className="h-3 w-32 mb-2" />)}</Card>);
export const TableSkeleton = ({ rows = 6 }: { rows?: number }) => (<div aria-busy aria-label="Loading" className="space-y-2 p-4">{Array.from({ length: rows }).map((_, i) => <Sk key={i} className="h-10 w-full" />)}</div>);
export const ChartSkeleton = ({ h = 260 }: { h?: number }) => (<div aria-busy style={{ height: h }} className="flex items-end gap-1.5 px-2">{Array.from({ length: 24 }).map((_, i) => <div key={i} className="skeleton flex-1" style={{ height: 30 + ((i * 37) % 70) + "%" }} />)}</div>);
export const TimelineSkeleton = () => (<div aria-busy className="space-y-5 p-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="flex gap-3"><Sk className="h-3 w-3 rounded-full mt-1" /><div className="flex-1 space-y-2"><Sk className="h-3 w-2/5" /><Sk className="h-3 w-3/5" /></div></div>)}</div>);

export function EmptyState({ title, body, action, icon }: { title: string; body: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="grid place-items-center px-6 py-14 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-xl border border-line-strong bg-elevated text-mute">{icon ?? <Inbox size={22} />}</div>
      <div className="font-medium text-ink">{title}</div><p className="mt-1 max-w-sm text-dim">{body}</p>{action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function ErrorState({ title = "Unable to load this data", error, onRetry }: { title?: string; error?: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="grid place-items-center px-6 py-12 text-center">
      <div className="mb-3 grid h-12 w-12 place-items-center rounded-xl border border-danger/40 bg-danger/10 text-danger"><AlertOctagon size={22} /></div>
      <div className="font-medium text-ink">{title}</div>
      <p className="mt-1 max-w-sm text-dim">{(error as Error)?.message || "The security event service is temporarily unavailable."}</p>
      {onRetry && <button className="btn-secondary mt-4" onClick={onRetry}><RefreshCw size={14} /> Retry</button>}
    </div>
  );
}
export function Async<T>({ q, skeleton, children, empty }: { q: { data?: T; isLoading: boolean; isError: boolean; error: unknown; refetch: () => void }; skeleton: ReactNode; children: (d: T) => ReactNode; empty?: (d: T) => ReactNode | null }) {
  if (q.isLoading && !q.data) return <>{skeleton}</>;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return null;
  const e = empty?.(q.data); if (e) return <>{e}</>;
  return <>{children(q.data)}</>;
}
export function useDebounced<T>(v: T, ms = 250) { const [d, setD] = useState(v); useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; }
