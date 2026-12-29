export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type Role = "ADMIN" | "SOC_ANALYST" | "SECURITY_VIEWER" | "USER";
export interface Me { id: string; email: string; name: string; role: Role; title: string; mfa_enabled: boolean; can_respond: boolean; is_admin: boolean }
export interface Kpis {
  active_threats: { value: number; trend_pct: number | null; last_6h: number };
  critical_incidents: { value: number; require_action: number };
  high_risk_identities: { value: number; new_this_hour: number };
  environment_risk: { value: number; severity: Severity };
}
export interface RiskEntity { type: "user" | "agent"; id: string; label: string; name: string; score: number; severity: Severity; note: string }
export interface Overview { kpis: Kpis; risk_distribution: Record<Severity, number>; top_risky: RiskEntity[]; events_per_min: number; automated_responses_24h: number; open_incidents: number; pending_approvals: number }
export interface ThreatPoint { label: string; ts: string; threats: number; critical: number; high: number; events: number }
export interface GeoSource { id: string; city: string; country: string; lat: number; lon: number; events: number; risk: number; severity: Severity; top_event: string; ip: string }
export interface Geo { hq: { city: string; country: string; lat: number; lon: number; name: string }; sources: GeoSource[] }
export interface SecEvent { id: string; event_type: string; timestamp: string; entity: string | null; user_id: string | null; agent_id: string | null; ip_address: string; city: string; country: string; resource: string; action: string; result: string; severity: Severity; risk: number; user_agent: string; metadata: Record<string, any>; source: string; run_id: string | null }
export interface Alert { id: string; event_id: string; rule_id: string; title: string; description: string; severity: Severity; confidence: number; risk_score: number; status: string; label: string | null; incident_id: string | null; event_count: number; entity: string; entity_type: "user" | "agent"; entity_id: string; created_at: string; updated_at: string }
export interface Incident { id: string; title: string; summary: string; severity: Severity; risk_score: number; status: string; attack_category: string; entity_type: "user" | "agent"; entity_id: string; entity_label: string; assigned_to: string | null; assigned_to_id: string | null; created_at: string; updated_at: string; resolved_at: string | null }
export interface Evidence { ref: string; text: string }
export interface AiSummary { summary: string; likely_attack: string; confidence: number; reasoning: string[]; evidence: Evidence[]; recommended_actions: string[]; manual_steps: string[]; notes: string[]; model: string; generated_at: string }
export interface RiskComponents { identity: number; device: number; location: number; behavior: number; threat: number; data: number }
export interface IncidentDetail extends Incident { mitre: string[]; breakdown: RiskComponents; explanation: { component: string; text: string }[]; ai_summary: AiSummary | null; alerts: Alert[]; actions: ResponseAction[]; event_count: number }
export interface TimelineItem { kind: "event" | "group"; id: string; timestamp: string; end?: string; title: string; detail: string; severity: Severity; event_type: string; ip: string; source: string; entity: string; count?: number; children?: SecEvent[]; event?: SecEvent; ml_score?: number }
export interface GraphData { nodes: { id: string; label: string; kind: string; severity: Severity; sub: string }[]; edges: { from: string; to: string; label: string; severity: Severity; count: number }[] }
export interface AiAnswer { question: string; intent: string; answer: string[]; evidence: Evidence[]; confidence: number; notes: string[] }
export interface ResponseAction { id: string; incident_id: string | null; action_type: string; label?: string; impact?: string; description?: string; target_type: string; target_id: string; target: string; reason: string; risk: number; severity: Severity; status: string; requested_by: string; approved_by: string | null; created_at: string; executed_at: string | null; result: any }
export interface Identity { id: string; email: string; name: string; role: string; department: string; title: string; risk: number; severity: Severity; is_active: boolean; last_activity: string | null; devices: number; alerts: number; incidents: number; note: string }
export interface Device { id: string; code: string; name: string; platform: string; browser: string; ip: string; city: string; country: string; trust_score: number; is_trusted: boolean; first_seen: string; last_seen: string; owner: string | null; owner_name: string | null; signals?: { label: string; ok: boolean }[]; events?: SecEvent[] }
export interface Agent { id: string; name: string; owner: string; description: string; status: string; token_status: string; allowed_actions: string[]; allowed_resources: string[]; risk_score: number; severity: Severity; baseline_calls: number; current_calls: number; blocked_count: number; policy: string; last_seen: string }
export interface Rule { id: string; title: string; description: string; severity: Severity; enabled: boolean; config: Record<string, number>; mitre: string; last_triggered: string | null; trigger_count: number; history: Alert[] }
export interface AuditEntry { id: number; timestamp: string; actor: string; actor_type: string; action: string; target_type: string; target_id: string; ip_address: string; metadata: Record<string, any> }
export interface WsMessage { type: string; data: any }
