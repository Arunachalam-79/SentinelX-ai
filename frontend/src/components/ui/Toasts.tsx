import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useUi } from "../../stores/ui";
import { SeverityBadge } from "../security";

export function ToastHost() {
  const { toasts, dismiss } = useUi(); const nav = useNavigate();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[min(92vw,360px)] flex-col gap-2" role="region" aria-label="Notifications" aria-live="polite">
      <AnimatePresence>{toasts.map((t) => (
        <motion.div key={t.id} layout initial={{ opacity: 0, x: 60, scale: .96 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 60 }} transition={{ type: "spring", damping: 26, stiffness: 300 }}
          className="pointer-events-auto relative overflow-hidden rounded-xl border border-line-strong bg-elevated/95 p-3.5 shadow-2xl backdrop-blur">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              {t.severity && <div className="mb-1.5"><SeverityBadge severity={t.severity} size="sm" /></div>}
              <button className="block text-left text-[13px] font-semibold text-ink hover:underline" onClick={() => { if (t.href) nav(t.href); dismiss(t.id); }}>{t.title}</button>
              {t.body && <div className="mt-0.5 truncate text-xs text-dim">{t.body}</div>}
            </div>
            <button className="text-mute hover:text-ink" onClick={() => dismiss(t.id)} aria-label="Dismiss notification"><X size={14} /></button>
          </div>
          <motion.span className="absolute bottom-0 left-0 h-0.5 bg-primary/70" initial={{ width: "100%" }} animate={{ width: 0 }} transition={{ duration: 6.5, ease: "linear" }} />
        </motion.div>))}</AnimatePresence>
    </div>
  );
}
