"""Response engine. Every action: policy check -> authorization -> audit. High-impact actions are
approval-gated. All actions are SIMULATED state changes inside this application only."""
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db.models import Agent, Device, Event, IncidentEvent, ResponseAction, SimSession, User, utcnow
from .audit import audit
from .catalog import risk_severity

ACTIONS = {
    "FORCE_MFA": {"label": "Require MFA", "impact": "low", "auto": True, "desc": "Force step-up authentication at next access"},
    "SEND_ALERT": {"label": "Notify analyst", "impact": "low", "auto": True, "desc": "Page the on-call SOC analyst"},
    "REVOKE_SESSION": {"label": "Revoke session", "impact": "high", "auto": False, "desc": "Terminate all active sessions for the identity"},
    "MARK_DEVICE_UNTRUSTED": {"label": "Mark device untrusted", "impact": "high", "auto": False, "desc": "Drop device trust and require re-registration"},
    "DISABLE_ACCOUNT": {"label": "Temporarily disable account", "impact": "high", "auto": False, "desc": "Block sign-in until an analyst re-enables the account"},
    "BLOCK_SIMULATED_IP": {"label": "Block source IP (simulated)", "impact": "high", "auto": False, "desc": "Add the source IP to the simulated deny list"},
    "REVOKE_AGENT_TOKEN": {"label": "Revoke agent token", "impact": "high", "auto": False, "desc": "Invalidate the AI agent's credentials and suspend it"},
}


def _target(db: Session, incident, action_type: str):
    if incident.entity_type == "agent":
        return ("agent", incident.entity_id, incident.entity_label) if action_type in ("REVOKE_AGENT_TOKEN", "SEND_ALERT") else None
    user = db.get(User, incident.entity_id)
    if action_type == "MARK_DEVICE_UNTRUSTED":
        ids = [r[0] for r in db.execute(select(Event.device_id).join(IncidentEvent, IncidentEvent.event_id == Event.id).where(IncidentEvent.incident_id == incident.id, Event.device_id.is_not(None)).distinct())]
        devs = [d for d in (db.get(Device, i) for i in ids) if d and d.is_trusted is False or (d and d.trust_score < 50)]
        return ("device", devs[0].id, f"{devs[0].code} {devs[0].name}") if devs else None
    if action_type == "BLOCK_SIMULATED_IP":
        return None
    return ("user", user.id, user.email) if user else None


def propose(db: Session, incident, recommended: list[str], now: datetime) -> list[ResponseAction]:
    created = []
    for at in recommended:
        meta = ACTIONS.get(at)
        tgt = _target(db, incident, at)
        if not meta or not tgt:
            continue
        dup = db.scalars(select(ResponseAction).where(ResponseAction.incident_id == incident.id, ResponseAction.action_type == at, ResponseAction.target_id == tgt[1],
                                                        ResponseAction.status.in_(("PENDING_APPROVAL", "EXECUTED", "AUTO_EXECUTED")))).first()
        if dup:
            dup.risk = incident.risk_score
            continue
        a = ResponseAction(incident_id=incident.id, action_type=at, target_type=tgt[0], target_id=tgt[1], target_label=tgt[2],
                           reason=f"{incident.title}", risk=incident.risk_score, status="PENDING_APPROVAL", requested_by="AI Analyst", created_at=now)
        db.add(a)
        db.flush()
        audit(db, "AI Analyst", "Response requested", "response", a.id, actor_type="AI", ts=now, meta={"action": at, "target": tgt[2], "incident": incident.id})
        if meta["auto"]:
            execute(db, a, actor="Policy Engine", actor_type="SYSTEM", auto=True, now=now)
        created.append(a)
    return created


def execute(db: Session, a: ResponseAction, actor: str, actor_type: str = "USER", auto: bool = False, now: datetime | None = None) -> ResponseAction:
    now = now or utcnow()
    before, after, result = {}, {}, {}
    if a.action_type == "FORCE_MFA":
        u = db.get(User, a.target_id)
        before, after = {"mfa_required": u.mfa_required}, {"mfa_required": True}
        u.mfa_required = True
        result = {"message": f"Step-up MFA enforced for {u.email}"}
    elif a.action_type == "REVOKE_SESSION":
        sess = list(db.scalars(select(SimSession).where(SimSession.user_id == a.target_id, SimSession.active.is_(True))))
        before = {"active_sessions": len(sess)}
        for s in sess:
            s.active, s.revoked_at = False, now
        after = {"active_sessions": 0}
        result = {"message": f"{len(sess)} session(s) revoked", "sessions_revoked": len(sess)}
    elif a.action_type == "MARK_DEVICE_UNTRUSTED":
        d = db.get(Device, a.target_id)
        before, after = {"trusted": d.is_trusted, "trust": d.trust_score}, {"trusted": False, "trust": min(d.trust_score, 12)}
        d.is_trusted, d.trust_score = False, min(d.trust_score, 12)
        result = {"message": f"Device {d.code} marked untrusted"}
    elif a.action_type == "DISABLE_ACCOUNT":
        u = db.get(User, a.target_id)
        if u.role != "USER":
            a.status, a.result = "FAILED", {"message": "Policy: privileged operator accounts cannot be disabled by automation"}
            audit(db, actor, "Response blocked by policy", "response", a.id, actor_type=actor_type, ts=now, meta=a.result)
            return a
        before, after = {"is_active": u.is_active}, {"is_active": False}
        u.is_active = False
        result = {"message": f"Account {u.email} disabled"}
    elif a.action_type == "REVOKE_AGENT_TOKEN":
        ag = db.get(Agent, a.target_id)
        before, after = {"token": ag.token_status, "status": ag.status}, {"token": "REVOKED", "status": "SUSPENDED"}
        ag.token_status, ag.status = "REVOKED", "SUSPENDED"
        result = {"message": f"Token revoked and {ag.name} suspended"}
    elif a.action_type == "SEND_ALERT":
        result = {"message": "On-call analyst notified"}
    else:
        result = {"message": "Simulated"}
    a.status = "AUTO_EXECUTED" if auto else "EXECUTED"
    a.executed_at, a.result = now, {**result, "before": before, "after": after, "simulated": True}
    if not auto:
        a.approved_by = actor
    audit(db, actor, f"{ACTIONS[a.action_type]['label']} executed", "response", a.id, actor_type=actor_type, ts=now,
          meta={"target": a.target_label, "before": before, "after": after, "incident": a.incident_id, "mode": "auto" if auto else "approved"})
    return a
