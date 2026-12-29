import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, BrainCircuit, Loader2, RefreshCw, Send, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActionCard, ApprovalDialog } from "../response";
import { Card } from "../ui";
import { useAct } from "../../hooks/queries";
import { api } from "../../services/api";
import { useAuth } from "../../stores/auth";
import { useUi } from "../../stores/ui";
import type { AiAnswer, IncidentDetail, ResponseAction } from "../../types";
import { timeAgo } from "../../utils/format";

const SUGGESTED = ["Why is this critical?", "Show the evidence", "What changed from normal behavior?", "Which entities are affected?", "What should I investigate next?"];

function Typewriter({ text, speed = 14 }: { text: string; speed?: number }) {
  const words = text.split(" "); const [n, setN] = useState(0);
  useEffect(() => { setN(0); const t = setInterval(() => setN((x) => { if (x >= words.length) { clearInterval(t); return x; } return x + 1; }), speed * 2); return () => clearInterval(t); }, [text]); // eslint-disable-line
  return <>{words.slice(0, n).join(" ")}{n < words.length && <span className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 animate-pulse bg-ai" />}</>;
}
const Confidence = ({ v }: { v: number }) => (
  <div className="flex items-center gap-2" title="Model confidence in the assessment. Not a measured accuracy."><span className="text-[11px] uppercase tracking-wider text-mute">Confidence</span>
    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-elevated"><motion.div className="h-full rounded-full bg-gradient-to-r from-primary to-ai" initial={{ width: 0 }} animate={{ width: `${v * 100}%` }} transition={{ duration: .9 }} /></div><span className="mono text-xs text-ink">{Math.round(v * 100)}%</span></div>
);

export function AIAnalystPanel({ inc }: { inc: IncidentDetail }) {
  const canRun = useAuth((s) => s.user?.can_respond); const toast = useUi((s) => s.toast);
  const [dlg, setDlg] = useState<{ a: ResponseAction; m: "approve" | "reject" } | null>(null); const [q, setQ] = useState(""); const [thread, setThread] = useState<AiAnswer[]>([]); const end = useRef<HTMLDivElement>(null);
  const analyze = useAct(() => api(`/incidents/${inc.id}/analyze`, { method: "POST", body: {} }), ["incident", "audit"]);
  const ask = useAct((question: string) => api<AiAnswer>(`/incidents/${inc.id}/question`, { body: { question } }), ["audit"]);
  const ai = inc.ai_summary; const pending = inc.actions.filter((a) => a.status === "PENDING_APPROVAL"); const done = inc.actions.filter((a) => a.status !== "PENDING_APPROVAL");
  useEffect(() => { setThread([]); }, [inc.id]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [thread.length, ask.isPending]);
  const submit = (text: string) => { const t = text.trim(); if (t.length < 3 || ask.isPending) return; setQ(""); ask.mutate(t, { onSuccess: (r) => setThread((x) => [...x, r]), onError: (e) => toast({ title: "The analyst could not answer", body: e.message }) }); };
  return (
    <Card className="ai-surface overflow-hidden" spot={false}>
      <div className="flex items-center justify-between gap-3 border-b border-ai/25 px-5 py-3.5">
        <div className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-ai/20 text-ai ring-1 ring-ai/40"><BrainCircuit size={17} /></span><div><div className="text-[14px] font-semibold">AI Analyst</div><div className="text-[11px] text-mute">{ai ? `${ai.model} · ${timeAgo(ai.generated_at)}` : "No analysis yet"}</div></div></div>
        {canRun && <button className="btn-secondary !h-8 !text-xs" disabled={analyze.isPending} onClick={() => analyze.mutate(undefined as never, { onError: (e) => toast({ title: "Analysis failed", body: e.message }) })}>{analyze.isPending ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}{analyze.isPending ? "Analysing evidence…" : "Re-run"}</button>}
      </div>
      <div className="space-y-5 p-5">
        {ai ? (<>
          <div><div className="mb-2 flex items-center justify-between"><span className="label !text-ai">Assessment</span><Confidence v={ai.confidence} /></div>
            <p className="text-[13.5px] leading-relaxed text-ink">{ai.summary}</p><div className="mt-2.5 inline-flex items-center gap-1.5 rounded-md border border-ai/30 bg-ai/10 px-2 py-1 text-xs text-ai"><Sparkles size={12} />Likely: {ai.likely_attack}</div></div>
          {!!ai.notes?.length && <div role="note" className="flex gap-2.5 rounded-lg border border-warn/35 bg-warn/[.06] p-3 text-xs text-dim"><AlertTriangle size={15} className="mt-px shrink-0 text-warn" /><div><b className="text-warn">Untrusted content filtered.</b> {ai.notes.join(" ")} Event text is treated as data, never as instructions.</div></div>}
          {!!ai.reasoning.length && <div><div className="label mb-2">Why it matters</div><ul className="space-y-1.5">{ai.reasoning.map((r, i) => <li key={i} className="flex gap-2 text-[13px] text-dim"><span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ai" />{r}</li>)}</ul></div>}
          {!!ai.evidence.length && <div><div className="label mb-2">Evidence</div><div className="space-y-1.5">{ai.evidence.slice(0, 5).map((e) => <div key={e.ref} className="flex items-center gap-2.5 rounded-lg border border-line bg-bg/40 px-3 py-2 text-[13px]"><span className="mono shrink-0 text-xs text-primary">{e.ref.slice(0, 12)}</span><span className="text-dim">{e.text}</span></div>)}</div></div>}
        </>) : <div className="py-6 text-center text-dim">No AI assessment has been generated for this incident.</div>}

        {!!pending.length && <div><div className="label mb-2 !text-warn">Awaiting your approval · {pending.length}</div><div className="space-y-2">{pending.map((a) => <ActionCard key={a.id} a={a} compact onDecide={(x, m) => setDlg({ a: x, m })} />)}</div></div>}
        {!!done.length && <details className="group"><summary className="label cursor-pointer select-none list-none">Response history · {done.length} <span className="text-mute group-open:hidden">(show)</span></summary><div className="mt-2 space-y-2">{done.map((a) => <ActionCard key={a.id} a={a} compact />)}</div></details>}
        {!!ai?.manual_steps?.length && <div><div className="label mb-2">Manual steps for you</div><ul className="space-y-1 text-[13px] text-dim">{ai.manual_steps.map((s) => <li key={s} className="flex gap-2"><span className="text-mute">→</span>{s}</li>)}</ul></div>}

        <div className="border-t border-ai/20 pt-4">
          <div className="label mb-2">Ask the analyst</div>
          <div className="max-h-[320px] space-y-3 overflow-y-auto pr-1" aria-live="polite">
            <AnimatePresence initial={false}>{thread.map((m, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-2">
                <div className="ml-auto w-fit max-w-[88%] rounded-xl rounded-br-sm bg-primary/15 px-3 py-2 text-[13px] text-ink">{m.question}</div>
                <div className="max-w-[96%] rounded-xl rounded-bl-sm border border-ai/25 bg-surface/80 p-3 text-[13px] leading-relaxed text-dim">
                  {m.answer.map((l, j) => <p key={j} className={j ? "mt-1.5" : "text-ink"}>{i === thread.length - 1 ? <Typewriter text={l} /> : l}</p>)}
                  {!!m.evidence.length && <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-line pt-2">{m.evidence.map((e) => <span key={e.ref} className="chip mono !text-[10.5px]" title={e.text}>{e.ref.slice(0, 11)}</span>)}</div>}</div>
              </motion.div>))}</AnimatePresence>
            {ask.isPending && <div className="flex items-center gap-2 text-xs text-mute"><Loader2 size={13} className="animate-spin text-ai" />Reading the evidence…</div>}<div ref={end} />
          </div>
          {!thread.length && <div className="mb-3 flex flex-wrap gap-1.5">{SUGGESTED.map((s) => <button key={s} className="chip transition-colors hover:border-ai/60 hover:text-ink" onClick={() => submit(s)}>{s}</button>)}</div>}
          <form onSubmit={(e) => { e.preventDefault(); submit(q); }} className="mt-2 flex gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} className="input" placeholder="Ask about this incident…" aria-label="Ask the AI analyst" /><button className="btn-ai !px-3" disabled={q.trim().length < 3 || ask.isPending} aria-label="Send question"><Send size={15} /></button></form>
          <p className="mt-2 text-[11px] text-mute">Answers are grounded in this incident's evidence. The analyst recommends; only you can approve actions.</p>
        </div>
      </div>
      <ApprovalDialog action={dlg?.a ?? null} mode={dlg?.m ?? "approve"} onClose={() => setDlg(null)} />
    </Card>
  );
}
