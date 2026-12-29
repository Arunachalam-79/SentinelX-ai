import { Check, CircleDashed, Loader2, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import clsx from "clsx";
import { StatusPill, SeverityBadge } from "../security";
import { Modal } from "../ui";
import { api } from "../../services/api";
import { useAct } from "../../hooks/queries";
import { useAuth } from "../../stores/auth";
import { useUi } from "../../stores/ui";
import type { ResponseAction } from "../../types";
import { timeAgo } from "../../utils/format";

export const ACTION_META: Record<string, { label: string; impact: "low" | "high"; description: string }> = {
  FORCE_MFA: { label: "Require MFA", impact: "low", description: "Force step-up authentication at next access" },
  SEND_ALERT: { label: "Notify analyst", impact: "low", description: "Page the on-call SOC analyst" },
  REVOKE_SESSION: { label: "Revoke session", impact: "high", description: "Terminate all active sessions for the identity" },
  MARK_DEVICE_UNTRUSTED: { label: "Mark device untrusted", impact: "high", description: "Drop device trust and require re-registration" },
  DISABLE_ACCOUNT: { label: "Temporarily disable account", impact: "high", description: "Block sign-in until an analyst re-enables the account" },
  BLOCK_SIMULATED_IP: { label: "Block source IP (simulated)", impact: "high", description: "Add the source IP to the simulated deny list" },
  REVOKE_AGENT_TOKEN: { label: "Revoke agent token", impact: "high", description: "Invalidate the AI agent's credentials and suspend it" },
};
export const withMeta = (a: ResponseAction): ResponseAction => ({ ...a, ...(ACTION_META[a.action_type] ?? {}), label: a.label ?? ACTION_META[a.action_type]?.label ?? a.action_type });
const REFRESH = ["responses", "incident", "incidents", "audit", "overview", "devices", "identities", "agents", "agent", "identity"];
export function useDecide() {
  const toast = useUi((s) => s.toast);
  const approve = useAct((id: string) => api<ResponseAction>(`/responses/${id}/approve`, { method: "POST", body: {} }), REFRESH);
  const reject = useAct((id: string) => api<ResponseAction>(`/responses/${id}/reject`, { method: "POST", body: {} }), REFRESH);
  return { approve: (a: ResponseAction, done?: () => void) => approve.mutate(a.id, { onSuccess: (r) => { toast({ title: r.status === "FAILED" ? "Blocked by policy" : `${a.label ?? a.action_type} executed`, body: r.result?.message }); done?.(); }, onError: (e) => toast({ title: "Could not complete action", body: e.message }) }),
    reject: (a: ResponseAction, done?: () => void) => reject.mutate(a.id, { onSuccess: () => { toast({ title: "Action rejected", body: a.target }); done?.(); }, onError: (e) => toast({ title: "Could not reject", body: e.message }) }), busy: approve.isPending || reject.isPending };
}

export function ApprovalDialog({ action: raw, mode, onClose }: { action: ResponseAction | null; mode: "approve" | "reject"; onClose: () => void }) {
  const d = useDecide(); const ap = mode === "approve"; const action = raw && withMeta(raw);
  if (!action) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  return (
    <Modal open onClose={onClose} title={ap ? `Approve: ${action.label ?? action.action_type}` : "Reject this action?"} tone={ap && action.impact === "high" ? "danger" : undefined}
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className={ap ? "btn-primary" : "btn-danger"} disabled={d.busy} onClick={() => (ap ? d.approve : d.reject)(action, onClose)}>{d.busy ? <Loader2 size={14} className="animate-spin" /> : ap ? <Check size={14} /> : <X size={14} />}{ap ? "Approve and execute" : "Reject"}</button></>}>
      <div className="space-y-3 text-[13px]">
        <div className="rounded-lg border border-line bg-bg/50 p-3"><div className="label mb-1">Target</div><div className="mono text-ink">{action.target}</div>
          <div className="label mb-1 mt-3">Why</div><div className="text-dim">{action.reason} · risk {action.risk}</div></div>
        {ap ? <p>{action.description}. This is a <b className="text-ink">simulated</b> action inside SentinelX and is written to the audit trail with before and after state.</p> : <p>The recommendation will be closed and recorded in the audit trail. You can request it again later.</p>}
      </div>
    </Modal>
  );
}

export function ActionCard({ a: raw, onDecide, compact }: { a: ResponseAction; onDecide?: (a: ResponseAction, m: "approve" | "reject") => void; compact?: boolean }) {
  const a = withMeta(raw); const can = useAuth((s) => s.user?.can_respond); const pending = a.status === "PENDING_APPROVAL";
  const Icon = pending ? CircleDashed : a.status === "REJECTED" || a.status === "FAILED" ? X : Check;
  return (
    <div className={clsx("rounded-xl border p-3.5 transition-colors", pending ? "border-warn/35 bg-warn/[.04]" : "border-line bg-bg/40")}>
      <div className="flex items-start gap-3">
        <span className={clsx("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border", pending ? "border-warn/40 text-warn" : a.status === "REJECTED" || a.status === "FAILED" ? "border-line-strong text-mute" : "border-ok/40 text-ok")}><Icon size={14} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><span className="text-[13px] font-semibold text-ink">{a.label ?? a.action_type}</span>{a.impact === "high" && <span className="chip !border-warn/30 !text-warn">High impact</span>}<StatusPill status={a.status} /></div>
          <div className="mt-0.5 truncate text-xs text-dim">{a.target}{!compact && <> · requested by {a.requested_by} · {timeAgo(a.created_at)}</>}</div>
          {a.result?.message && !pending && <div className="mt-1 text-xs text-mute">{a.result.message}</div>}
          {pending && (can ? <div className="mt-3 flex gap-2"><button className="btn-primary !h-8 !text-xs" onClick={() => onDecide?.(a, "approve")}><ShieldCheck size={13} />Approve</button><button className="btn-secondary !h-8 !text-xs" onClick={() => onDecide?.(a, "reject")}>Reject</button></div> : <div className="mt-2 text-xs text-mute">Analyst approval required. Your role is read-only.</div>)}
        </div>
        {!compact && <SeverityBadge severity={a.severity} size="sm" plain />}
      </div>
    </div>
  );
}
