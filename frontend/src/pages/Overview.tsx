import { Bell, ShieldAlert, Siren, Users } from "lucide-react";
import { useGeo, useEvents, useOverview } from "../hooks/queries";
import { LiveEventFeed, MetricCard, RiskDistribution, ThreatChart, TopRisky, Trend } from "../components/dashboard";
import { ThreatMap } from "../components/dashboard/ThreatMap";
import { SeverityBadge } from "../components/security";
import { CardSkeleton, ErrorState, PageHeader } from "../components/ui";
import { useAuth } from "../stores/auth";

export default function Overview() {
  const ov = useOverview(); const geo = useGeo(); const evs = useEvents({ limit: 30 }); const user = useAuth((s) => s.user)!; const k = ov.data?.kpis;
  return (
    <>
      <PageHeader title="Security overview" sub={`Welcome back, ${user.name.split(" ")[0]}. Here is what needs attention in your environment.`}
        right={ov.data && <span className="chip"><i className="h-1.5 w-1.5 rounded-full bg-ok" />{ov.data.automated_responses_24h} automated responses in 24 h</span>} />
      {ov.isError && !ov.data ? <ErrorState error={ov.error} onRetry={() => ov.refetch()} /> : (
        <div className="space-y-4 md:space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {!k ? [0, 1, 2, 3].map((i) => <CardSkeleton key={i} />) : (<>
              <MetricCard label="Active threats" value={k.active_threats.value} icon={<Bell size={16} />} tone={k.active_threats.value > 8 ? "HIGH" : "primary"} foot={<Trend pct={k.active_threats.trend_pct} last={k.active_threats.last_6h} />} />
              <MetricCard label="Critical incidents" value={k.critical_incidents.value} icon={<Siren size={16} />} tone={k.critical_incidents.value ? "CRITICAL" : "LOW"} delay={.06} foot={k.critical_incidents.require_action ? `${k.critical_incidents.require_action} require action` : "None need action"} />
              <MetricCard label="High-risk identities" value={k.high_risk_identities.value} icon={<Users size={16} />} tone="HIGH" delay={.12} foot={k.high_risk_identities.new_this_hour ? `+${k.high_risk_identities.new_this_hour} this hour` : "No new this hour"} />
              <MetricCard label="Environment risk" value={k.environment_risk.value} icon={<ShieldAlert size={16} />} tone={k.environment_risk.severity} delay={.18} foot={`${k.environment_risk.severity.charAt(0) + k.environment_risk.severity.slice(1).toLowerCase()} · ${ov.data!.open_incidents} open incidents`}><span className="mb-1 ml-auto"><SeverityBadge severity={k.environment_risk.severity} size="sm" plain /></span></MetricCard>
            </>)}
          </div>
          <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12"><div className="xl:col-span-8"><ThreatChart eventsPerMin={ov.data?.events_per_min} /></div><div className="xl:col-span-4"><RiskDistribution dist={ov.data?.risk_distribution} /></div></div>
          <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12"><div className="xl:col-span-7"><ThreatMap geo={geo.data} loading={geo.isLoading} /></div><div className="xl:col-span-5"><TopRisky items={ov.data?.top_risky} /></div></div>
          <LiveEventFeed initial={evs.data?.items} />
        </div>)}
    </>
  );
}
