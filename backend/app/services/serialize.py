from datetime import datetime

from ..db.models import Agent, Alert, AuditLog, Device, Event, Incident, ResponseAction, User
from .catalog import risk_severity


def iso(dt: datetime | None) -> str | None:
    return dt.replace(microsecond=(dt.microsecond // 1000) * 1000).isoformat() + "Z" if dt else None


def user_brief(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "title": u.title, "department": u.department}


def event_dict(e: Event, db=None) -> dict:
    who = None
    if db is not None:
        if e.user_id and (u := db.get(User, e.user_id)):
            who = u.email
        elif e.agent_id and (a := db.get(Agent, e.agent_id)):
            who = a.name
    return {"id": e.id, "event_type": e.event_type, "timestamp": iso(e.timestamp), "user_id": e.user_id, "agent_id": e.agent_id, "device_id": e.device_id,
            "entity": who, "ip_address": e.ip_address, "country": e.country, "city": e.city, "lat": e.lat, "lon": e.lon, "user_agent": e.user_agent,
            "resource": e.resource, "action": e.action, "result": e.result, "severity": e.severity, "risk": e.risk, "metadata": e.meta, "source": e.source, "run_id": e.run_id}


def alert_dict(a: Alert, db) -> dict:
    ent = db.get(User, a.user_id).email if a.user_id and db.get(User, a.user_id) else (db.get(Agent, a.agent_id).name if a.agent_id and db.get(Agent, a.agent_id) else "unknown")
    return {"id": a.id, "event_id": a.event_id, "rule_id": a.rule_id, "title": a.title, "description": a.description, "severity": a.severity, "confidence": a.confidence,
            "risk_score": a.risk_score, "status": a.status, "label": a.label, "incident_id": a.incident_id, "event_count": a.event_count, "entity": ent,
            "entity_type": "agent" if a.agent_id else "user", "entity_id": a.agent_id or a.user_id, "created_at": iso(a.created_at), "updated_at": iso(a.updated_at)}


def incident_dict(i: Incident, db, full: bool = False) -> dict:
    asg = db.get(User, i.assigned_to) if i.assigned_to else None
    d = {"id": i.id, "title": i.title, "summary": i.summary, "severity": i.severity, "risk_score": i.risk_score, "status": i.status, "attack_category": i.attack_category,
         "entity_type": i.entity_type, "entity_id": i.entity_id, "entity_label": i.entity_label, "assigned_to": asg.name if asg else None, "assigned_to_id": i.assigned_to,
         "created_at": iso(i.created_at), "updated_at": iso(i.updated_at), "resolved_at": iso(i.resolved_at)}
    if full:
        d.update({"mitre": i.mitre, "breakdown": i.breakdown, "explanation": i.explanation, "ai_summary": i.ai_summary})
    return d


def device_dict(d: Device, db=None) -> dict:
    owner = db.get(User, d.user_id) if db else None
    return {"id": d.id, "code": d.code, "name": d.name, "platform": d.platform, "browser": d.browser, "ip": d.ip_last_seen, "city": d.city, "country": d.country,
            "trust_score": d.trust_score, "is_trusted": d.is_trusted, "first_seen": iso(d.first_seen_at), "last_seen": iso(d.last_seen_at),
            "user_id": d.user_id, "owner": owner.email if owner else None, "owner_name": owner.name if owner else None}


def agent_dict(a: Agent) -> dict:
    return {"id": a.id, "name": a.name, "owner": a.owner, "description": a.description, "status": a.status, "token_status": a.token_status, "allowed_actions": a.allowed_actions,
            "allowed_resources": a.allowed_resources, "risk_score": a.risk_score, "severity": risk_severity(a.risk_score), "baseline_calls": a.baseline_calls,
            "current_calls": a.current_calls, "blocked_count": a.blocked_count, "policy": a.policy, "last_seen": iso(a.last_seen)}


def action_dict(a: ResponseAction) -> dict:
    return {"id": a.id, "incident_id": a.incident_id, "action_type": a.action_type, "target_type": a.target_type, "target_id": a.target_id, "target": a.target_label,
            "reason": a.reason, "risk": a.risk, "severity": risk_severity(a.risk), "status": a.status, "requested_by": a.requested_by, "approved_by": a.approved_by,
            "created_at": iso(a.created_at), "executed_at": iso(a.executed_at), "result": a.result}


def audit_dict(a: AuditLog) -> dict:
    return {"id": a.id, "timestamp": iso(a.timestamp), "actor": a.actor, "actor_type": a.actor_type, "action": a.action, "target_type": a.target_type,
            "target_id": a.target_id, "ip_address": a.ip_address, "metadata": a.meta}
