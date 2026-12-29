"""Risk engine: six explainable components (0-100) -> weighted score -> corroboration uplift.
Weights: identity 20, device 15, location 15, behavior 25, threat intel 15, data 10."""
import math
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db.models import Agent, Alert, Device, Event, RiskScore, ThreatIndicator, User
from .catalog import SEV_ORDER, risk_severity

WEIGHTS = dict(identity=0.20, device=0.15, location=0.15, behavior=0.25, threat=0.15, data=0.10)
WINDOW = timedelta(hours=6)
FLOOR = {"CRITICAL": 85, "HIGH": 65, "MEDIUM": 40, "LOW": 0}


def _live_alerts(db: Session, col, entity_id: str, since: datetime):
    q = select(Alert).where(col == entity_id, Alert.created_at >= since, Alert.status != "RESOLVED").order_by(Alert.created_at)
    return [a for a in db.scalars(q) if a.label != "FALSE_POSITIVE"]


def compute_user_risk(db: Session, user: User, as_of: datetime) -> dict:
    since = as_of - WINDOW
    alerts = _live_alerts(db, Alert.user_id, user.id, since)
    by_rule = {a.rule_id: a for a in alerts}
    events = list(db.scalars(select(Event).where(Event.user_id == user.id, Event.timestamp >= since, Event.timestamp <= as_of)))
    why: list[dict] = []

    dismissed = db.scalar(select(Alert).where(Alert.user_id == user.id, Alert.rule_id == "BRUTE_FORCE_001", Alert.created_at >= since,
                                              (Alert.status == "RESOLVED") | (Alert.label == "FALSE_POSITIVE"))) is not None
    fails = 0 if dismissed else sum(1 for e in events if e.event_type in ("LOGIN_FAILURE", "MFA_FAILURE"))
    ident = float(user.ambient_risk)
    if fails:
        ident = max(ident, min(80, 20 + 3.5 * fails))
        why.append({"component": "identity", "text": f"{fails} failed authentication attempts in the last 6 hours"})
    if "PRIV_ESC_001" in by_rule:
        ident = min(100, ident + 10)
        why.append({"component": "identity", "text": "Unexpected privilege increase on this identity"})
    if user.ambient_risk >= 45:
        why.append({"component": "identity", "text": user.risk_note or "Elevated standing risk from posture findings"})

    dev = 10.0
    latest_dev = db.get(Device, next((e.device_id for e in reversed(events) if e.device_id), None) or "")
    if latest_dev:
        dev = max(5.0, 100 - latest_dev.trust_score)
    if "NEW_DEVICE_001" in by_rule:
        dev = 90 if by_rule["NEW_DEVICE_001"].severity != "MEDIUM" else 78
        why.append({"component": "device", "text": "Sign-in from a previously unseen device"})

    loc = 5.0
    if "IMPOSSIBLE_TRAVEL_001" in by_rule:
        loc = 95
        why.append({"component": "location", "text": "Impossible-travel velocity between consecutive logins"})
    elif any(e.country and e.country != user.home_country and e.result == "success" and e.event_type == "LOGIN" for e in events):
        loc = 92 if "NEW_DEVICE_001" in by_rule else 55
        why.append({"component": "location", "text": "Successful login from outside the usual country"})

    beh = float(user.ambient_risk) * 0.5
    ml = max([e.meta.get("ml_score", 0) for e in events] or [0])
    if ml:
        beh = max(beh, ml * 0.9)
    if "API_ANOMALY_001" in by_rule:
        ratio = by_rule["API_ANOMALY_001"].event_count and (by_rule["API_ANOMALY_001"].risk_score or 0)
        beh = max(beh, 97)
        why.append({"component": "behavior", "text": "API request rate far above statistical baseline"})
    if "PRIV_ESC_001" in by_rule:
        beh = max(beh, 80)
    if ml >= 70:
        why.append({"component": "behavior", "text": f"Isolation-forest anomaly score {ml}/100 on recent activity"})

    ips = {e.ip_address for e in events if e.ip_address}
    ti = 5.0
    for ind in db.scalars(select(ThreatIndicator).where(ThreatIndicator.value.in_(ips or {""}))):
        ti = max(ti, 100 * ind.confidence * (1 if ind.reputation == "MALICIOUS" else 0.8))
        why.append({"component": "threat", "text": f"Source IP {ind.value} rated {ind.reputation} ({round(ind.confidence * 100)}%)"})

    data = 5.0
    if "DATA_TRANSFER_001" in by_rule:
        data = 92
        why.append({"component": "data", "text": "Data transfer volume far above daily baseline"})
    if "API_ANOMALY_001" in by_rule and any(any(s in (e.resource or "") for s in ("/admin", "/export")) for e in events):
        data = max(data, 88)
        why.append({"component": "data", "text": "Sensitive administrative or export resources accessed"})

    comp = {k: round(v) for k, v in dict(identity=ident, device=dev, location=loc, behavior=beh, threat=ti, data=data).items()}
    total = sum(WEIGHTS[k] * comp[k] for k in WEIGHTS)
    signals = len(by_rule)
    uplift = min(6, round(1.5 * (signals - 1))) if signals >= 2 else 0
    if uplift:
        why.append({"component": "correlation", "text": f"{signals} independent signals corroborate each other (+{uplift})"})
    total = min(100, total + uplift)
    for a in alerts:
        total = max(total, FLOOR[a.severity] + (min(8, uplift) if a.severity != "LOW" else 0))
    total = max(total, user.ambient_risk)
    return {"components": comp, "total": int(min(100, round(total))), "explanation": why}


def compute_agent_risk(db: Session, agent: Agent, as_of: datetime) -> dict:
    since = as_of - WINDOW
    alerts = _live_alerts(db, Alert.agent_id, agent.id, since)
    by_rule = {a.rule_id: a for a in alerts}
    blocked = db.scalars(select(Event).where(Event.agent_id == agent.id, Event.result == "blocked", Event.timestamp >= since)).all()
    ratio = agent.current_calls / max(agent.baseline_calls, 1)
    why = []
    ident = min(100, len(blocked) * 24)
    if blocked:
        why.append({"component": "identity", "text": f"{len(blocked)} actions blocked by allow-list policy"})
    beh = min(100, 20 + max(0, ratio - 1) * 4)
    if ratio > 3:
        why.append({"component": "behavior", "text": f"Request rate {round(agent.current_calls)}/hr vs baseline {round(agent.baseline_calls)}/hr"})
    data = 88 if any("EXPORT" in (e.action or "") or "ADMIN" in (e.action or "") for e in blocked) else 5
    if data > 5:
        why.append({"component": "data", "text": "Attempted export or administrative access outside allow-list"})
    comp = dict(identity=round(ident), device=10, location=5, behavior=round(beh), threat=5, data=data)
    total = sum(WEIGHTS[k] * comp[k] for k in WEIGHTS)
    if len(by_rule) >= 2:
        total += min(10, 2 * (len(by_rule) - 1))
    for a in alerts:
        total = max(total, FLOOR[a.severity])
    return {"components": comp, "total": int(min(100, round(max(total, 6)))), "explanation": why}


def persist_if_changed(db: Session, etype: str, eid: str, res: dict, as_of: datetime) -> tuple[bool, int | None]:
    last = db.scalars(select(RiskScore).where(RiskScore.entity_type == etype, RiskScore.entity_id == eid).order_by(RiskScore.id.desc())).first()
    prev = last.total if last else None
    if last and last.total == res["total"]:
        return False, prev
    db.add(RiskScore(entity_type=etype, entity_id=eid, components=res["components"], total=res["total"], explanation=res["explanation"], created_at=as_of))
    return True, prev


def latest_risk(db: Session, etype: str, eid: str) -> RiskScore | None:
    return db.scalars(select(RiskScore).where(RiskScore.entity_type == etype, RiskScore.entity_id == eid).order_by(RiskScore.id.desc())).first()


def refresh_entity(db: Session, etype: str, eid: str, as_of: datetime) -> int | None:
    """Recompute and persist an entity's risk (used after analysts resolve alerts or incidents)."""
    if etype == "agent":
        a = db.get(Agent, eid)
        if not a:
            return None
        res = compute_agent_risk(db, a, as_of)
        a.risk_score = res["total"]
    else:
        u = db.get(User, eid)
        if not u:
            return None
        res = compute_user_risk(db, u, as_of)
    persist_if_changed(db, etype, eid, res, as_of)
    return res["total"]
