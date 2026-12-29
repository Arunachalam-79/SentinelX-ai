import { BrainCircuit } from "lucide-react";
import { useEffect, useState } from "react";
import { AIAnalystPanel } from "../components/ai/AIAnalystPanel";
import { EntityAvatar, RiskScore, SeverityBadge } from "../components/security";
import { Card, EmptyState, PageHeader, Sk } from "../components/ui";
import { useIncident, useIncidents } from "../hooks/queries";
import { clsx } from "clsx";
import { Link } from "react-router-dom";

export default function AIAnalyst() {
  const list = useIncidents({ limit: 30 }); const [sel, setSel] = useState<string>(""); const items = list.data?.items.filter((i) => i.status !== "RESOLVED") ?? [];
  useEffect(() => { if (!sel && items[0]) setSel(items[0].id); }, [items, sel]);
  const inc = useIncident(sel);
  return (
    <>
      <PageHeader title="AI Analyst" sub="An evidence-grounded analyst that explains incidents, answers questions and recommends actions. It never executes anything on its own." />
      {list.data && !items.length ? <Card><EmptyState icon={<BrainCircuit size={22} />} title="No active incidents to analyse" body="Run a scenario in the Synthetic Lab and the analyst will triage it automatically." action={<Link to="/lab" className="btn-primary">Open Synthetic Lab</Link>} /></Card> : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4"><div className="label px-1">Active incidents</div>
            {!list.data ? [0, 1, 2].map((i) => <Sk key={i} className="h-20" />) : items.map((i) => (
              <button key={i.id} onClick={() => setSel(i.id)} className={clsx("block w-full rounded-xl border p-3.5 text-left transition-colors", sel === i.id ? "border-ai/60 bg-ai/10" : "border-line bg-surface hover:border-line-strong")} aria-pressed={sel === i.id}>
                <div className="flex items-center gap-2"><span className="mono text-xs text-primary">{i.id}</span><SeverityBadge severity={i.severity} size="sm" plain /><span className="ml-auto"><RiskScore score={i.risk_score} size="sm" label={false} /></span></div>
                <div className="mt-1.5 text-[13.5px] font-medium text-ink">{i.title}</div><div className="mt-1.5 flex items-center gap-2 text-xs text-mute"><EntityAvatar name={i.entity_label} type={i.entity_type} size={20} />{i.entity_label}</div></button>))}</div>
          <div className="lg:col-span-8">{inc.data && sel ? <AIAnalystPanel inc={inc.data} /> : <Sk className="h-[560px]" />}</div>
        </div>)}
    </>
  );
}
