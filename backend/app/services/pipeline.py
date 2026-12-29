"""Event -> detectors -> alerts -> risk -> incident correlation -> AI triage -> response proposals."""
import hashlib
import threading
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Literal

from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db.models import Agent, AiAnalysis, Alert, Device, DetectionRule, Event, Incident, IncidentEvent, SimSession, User, hid, utcnow
from ..ml.anomaly import get_model
from . import ai, response, risk as riskmod
from .audit import audit
from .catalog import CITIES, RULES, SEV_ORDER, haversine, risk_severity
from .detection import DETECTORS, Ctx
from .serialize import alert_dict, event_dict, incident_dict

LOCK = threading.RLock()
EventType = Literal["LOGIN", "LOGOUT", "LOGIN_FAILURE", "MFA_FAILURE", "PASSWORD_CHANGE", "DEVICE_REGISTERED", "ROLE_CHANGED", "PERMISSION_CHANGED",
                    "API_REQUEST", "FILE_ACCESS", "DATA_TRANSFER", "CLOUD_API_CALL", "SESSION_CREATED", "SESSION_REVOKED", "AGENT_ACTION"]


class EventIn(BaseModel):
    event_type: EventType
    timestamp: datetime | None = None
    user_email: str | None = Field(default=None, max_length=255)
    agent_name: str | None = Field(default=None, max_length=80)
    ip_address: str | None = Field(default=None, max_length=45)
    city: str | None = Field(default=None, max_length=60)
    user_agent: str = Field(default="", max_length=300)
    resource: str = Field(default="", max_length=160)
    action: str = Field(default="", max_length=80)
    result: str = Field(default="success", max_length=16)
    device_fingerprint: str | None = Field(default=None, max_length=200)
    device_name: str | None = Field(default=None, max_length=80)
    device_platform: str | None = Field(default=None, max_length=40)
    device_browser: str | None = Field(default=None, max_length=40)
    metadata: dict = Field(default_factory=dict)
    source: str = Field(default="api", max_length=40)
    run_id: str | None = None


@dataclass
class Outcome:
    event: Event
    alerts_created: int = 0
    alerts_updated: int = 0
    incident: Incident | None = None
    incident_created: bool = False
    risk: int = 0
    messages: list = field(default_factory=list)


def _next_device_code(db: Session) -> str:
    codes = db.scalars(select(Device.code)).all()
    n = max([int(c.split("-")[1]) for c in codes if c.startswith("DEV-")] or [100]) + 1
    return f"DEV-{n}"


def _resolve_device(db, user, p: EventIn, ts, ip, city, country):
    if not user:
        return None, False
    if p.device_fingerprint:
        fh = hashlib.sha256(p.device_fingerprint.encode()).hexdigest()  # raw fingerprint is never stored
        d = db.scalar(select(Device).where(Device.user_id == user.id, Device.fingerprint_hash == fh))
        if d:
            d.last_seen_at, d.ip_last_seen = ts, ip or d.ip_last_seen
            return d, False
        d = Device(code=_next_device_code(db), user_id=user.id, fingerprint_hash=fh, name=p.device_name or "Unrecognised device", platform=p.device_platform or "Unknown",
                   browser=p.device_browser or "Unknown", ip_last_seen=ip, city=city, country=country, trust_score=22, is_trusted=False, first_seen_at=ts, last_seen_at=ts)
        db.add(d)
        db.flush()
        return d, True
    if p.event_type in ("LOGIN", "API_REQUEST", "ROLE_CHANGED", "PERMISSION_CHANGED", "DATA_TRANSFER", "FILE_ACCESS", "CLOUD_API_CALL"):
        d = db.scalars(select(Device).where(Device.user_id == user.id).order_by(Device.last_seen_at.desc())).first()
        return d, False
    return None, False


def _features(db, ev, user, agent, new_device, home) -> list[float]:
    t = ev.timestamp
    fails = db.scalar(select(func.count()).select_from(Event).where(Event.user_id == (user.id if user else "-"), Event.event_type.in_(("LOGIN_FAILURE", "MFA_FAILURE")), Event.timestamp >= t - timedelta(minutes=15))) or 0
    base = user.api_baseline_mean if user else (agent.baseline_calls if agent else 40)
    ratio = float(ev.meta.get("rate_per_hr", base)) / max(base, 1)
    ips = db.scalar(select(func.count(func.distinct(Event.ip_address))).where(Event.user_id == (user.id if user else "-"), Event.timestamp >= t - timedelta(hours=1))) or 1
    dr = float(ev.meta.get("mb", 0)) / max(user.data_baseline_mb, 1) if user and ev.meta.get("mb") else 1.0
    km = haversine(home[1], home[2], ev.lat, ev.lon) if ev.lat is not None and home else 0
    return [t.hour + t.minute / 60, fails + (1 if ev.event_type == "LOGIN_FAILURE" else 0), ratio, max(ips, 1), dr, 1.0 if ev.event_type in ("ROLE_CHANGED", "PERMISSION_CHANGED") else 0.0, 1.0 if new_device else 0.0, km / 1000]


def _classify(rules: set[str], entity_type: str):
    if entity_type == "agent":
        return "AI Agent Policy Violation", "Agent Misuse"
    if "PRIV_ESC_001" in rules and ({"BRUTE_FORCE_001", "NEW_DEVICE_001"} & rules):
        return "Potential Account Takeover", "Credential Compromise"
    if {"BRUTE_FORCE_001", "NEW_DEVICE_001"} <= rules:
        return "Suspected Account Compromise", "Credential Compromise"
    if "PRIV_ESC_001" in rules:
        return "Privileged Account Abuse", "Privilege Abuse"
    if "DATA_TRANSFER_001" in rules:
        return "Suspected Data Exfiltration", "Exfiltration"
    if "IMPOSSIBLE_TRAVEL_001" in rules:
        return "Anomalous Sign-in Pattern", "Initial Access"
    return "Suspicious Account Activity", "Anomalous Behavior"


def _is_notable(e: Event, alert_event_ids: set) -> bool:
    return (e.id in alert_event_ids or e.event_type in ("LOGIN_FAILURE", "MFA_FAILURE", "ROLE_CHANGED", "PERMISSION_CHANGED", "DATA_TRANSFER") or e.result == "blocked"
            or "rate_per_hr" in e.meta and e.risk >= 40 or e.meta.get("new_device") or (e.event_type == "LOGIN" and e.risk >= 40))


def triage(db: Session, inc: Incident, alerts: list[Alert], now: datetime):
    from .serialize import event_dict as ed
    evs = db.scalars(select(Event).join(IncidentEvent, IncidentEvent.event_id == Event.id).where(IncidentEvent.incident_id == inc.id).order_by(Event.timestamp)).all()
    ctx = ai.build_context(inc, alerts, [ed(e) for e in evs])
    res = ai._local_analyze(ctx)
    inc.ai_summary = {**res.model_dump(), "model": "sentinelx-local-analyst", "prompt_version": ai.PROMPT_VERSION, "generated_at": now.isoformat() + "Z"}
    inc.summary = res.summary
    return res


def _correlate(db, ev, user, agent, risk_res, now, touched: list[Alert], force: bool = False):
    etype, eid = ("agent", agent.id) if agent else ("user", user.id)
    label = agent.name if agent else user.email
    col = Alert.agent_id if agent else Alert.user_id
    win = [a for a in db.scalars(select(Alert).where(col == eid, Alert.updated_at >= now - timedelta(minutes=30), Alert.status != "RESOLVED")) if a.label != "FALSE_POSITIVE"]
    rules = {a.rule_id for a in win}
    active = db.scalars(select(Incident).where(Incident.entity_id == eid, Incident.status.in_(("OPEN", "UNDER_INVESTIGATION")), Incident.updated_at >= now - timedelta(minutes=45)).order_by(Incident.updated_at.desc())).first()
    created = False
    if not active:
        trig = force or len(rules) >= 2 or any(a.severity == "CRITICAL" for a in touched) or risk_res["total"] >= 81
        if not trig or not win:
            return None, False
        seq = (db.scalar(select(func.max(Incident.seq))) or 192) + 1
        active = Incident(id=f"INC-{seq:04d}", seq=seq, title="", severity="LOW", entity_type=etype, entity_id=eid, entity_label=label, created_at=now, updated_at=now, status="OPEN")
        db.add(active)
        db.flush()
        created = True
    for a in win:
        a.incident_id = active.id
    aev = {a.event_id for a in win}
    have = set(db.scalars(select(IncidentEvent.event_id).where(IncidentEvent.incident_id == active.id)))
    ecol = Event.agent_id if agent else Event.user_id
    for e in db.scalars(select(Event).where(ecol == eid, Event.timestamp >= now - timedelta(minutes=60), Event.timestamp <= now)):
        if e.id not in have and _is_notable(e, aev):
            db.add(IncidentEvent(incident_id=active.id, event_id=e.id))
    db.flush()
    title, cat = _classify(rules, etype)
    active.title, active.attack_category = title, cat
    active.mitre = sorted({RULES[r]["mitre"] for r in rules if r in RULES})
    active.risk_score, active.severity = risk_res["total"], risk_severity(risk_res["total"])
    active.breakdown, active.explanation, active.updated_at = risk_res["components"], risk_res["explanation"], now
    res = triage(db, active, win, now)
    db.add(AiAnalysis(incident_id=active.id, model="sentinelx-local-analyst", prompt_version=ai.PROMPT_VERSION, result=res.model_dump(), confidence=res.confidence, created_at=now))
    props = response.propose(db, active, res.recommended_actions, now)
    return (active, created, props), created


def process_event(db: Session, p: EventIn, actor: str = "Ingestion API") -> Outcome:
    with LOCK:
        ts = p.timestamp.replace(tzinfo=None) if p.timestamp else utcnow()
        user = agent = None
        if p.user_email:
            user = db.scalar(select(User).where(User.email == p.user_email.lower()))
            if not user:
                raise LookupError("Unknown identity")
        if p.agent_name:
            agent = db.scalar(select(Agent).where(Agent.name == p.agent_name))
            if not agent:
                raise LookupError("Unknown agent")
        if not user and not agent:
            raise LookupError("Event must reference an identity or agent")
        city = p.city or (user.home_city if user else "Chennai")
        country, lat, lon, cip = CITIES.get(city, ("", None, None, ""))
        ip = p.ip_address or cip
        device, new_device = _resolve_device(db, user, p, ts, ip, city, country)
        ev = Event(event_type=p.event_type, timestamp=ts, user_id=user.id if user else None, agent_id=agent.id if agent else None, device_id=device.id if device else None,
                   source=p.source, ip_address=ip, country=country, city=city, lat=lat, lon=lon, user_agent=p.user_agent, resource=p.resource, action=p.action,
                   result=p.result, meta=dict(p.metadata), run_id=p.run_id)
        if new_device:
            ev.meta["new_device"] = True
        if agent and p.event_type == "AGENT_ACTION":
            ok = p.action in agent.allowed_actions and (not p.resource or p.resource in agent.allowed_resources)
            ev.result = "success" if ok else "blocked"
            ev.meta["policy"] = "ALLOW" if ok else agent.policy
            if not ok:
                agent.blocked_count += 1
        if agent:
            agent.last_seen = ts
            if "rate_per_hr" in ev.meta:
                agent.current_calls = float(ev.meta["rate_per_hr"])
        if user:
            user.last_activity_at = ts
        home = CITIES.get(user.home_city) if user else None
        ev.meta["ml_score"] = get_model().score(_features(db, ev, user, agent, new_device, (None, *home[1:3]) if home else None))
        db.add(ev)
        db.flush()

        out = Outcome(event=ev)
        cfgs = {r.id: r for r in db.scalars(select(DetectionRule)) if r.enabled}
        ctx = Ctx(db, ev, user, agent, device, new_device, {k: v.config for k, v in cfgs.items()})
        touched: list[Alert] = []
        created_ids: set[str] = set()
        for det in DETECTORS:
            if det.rule_id not in cfgs:
                continue
            d = det.detect(ctx)
            if not d:
                continue
            col = Alert.agent_id if agent else Alert.user_id
            ent = agent.id if agent else user.id
            ex = db.scalars(select(Alert).where(col == ent, Alert.rule_id == d.rule_id, Alert.status != "RESOLVED", Alert.updated_at >= ts - timedelta(minutes=15)).order_by(Alert.updated_at.desc())).first()
            if ex:
                ex.description, ex.confidence, ex.updated_at = d.description, max(ex.confidence, d.confidence), ts
                ex.event_count = max(d.count, ex.event_count + (1 if d.count == 1 else 0))
                if SEV_ORDER[d.severity] > SEV_ORDER[ex.severity]:
                    ex.severity = d.severity
                out.alerts_updated += 1
                alert = ex
            else:
                alert = Alert(event_id=ev.id, user_id=user.id if user else None, agent_id=agent.id if agent else None, rule_id=d.rule_id, title=d.title, description=d.description,
                              severity=d.severity, confidence=d.confidence, event_count=d.count, created_at=ts, updated_at=ts)
                db.add(alert)
                created_ids.add(alert.id)
                out.alerts_created += 1
                audit(db, "Detection Engine", "Alert created", "alert", d.rule_id, actor_type="SYSTEM", ts=ts, meta={"event": ev.id, "entity": user.email if user else agent.name, "severity": d.severity})
            r = cfgs[d.rule_id]
            r.last_triggered, r.trigger_count = ts, r.trigger_count + 1
            touched.append(alert)
        db.flush()

        if user and p.event_type == "LOGIN" and p.result == "success":
            user.last_login_at = ts
            db.add(SimSession(user_id=user.id, device_id=device.id if device else None, ip=ip, created_at=ts))
        if agent:
            res = riskmod.compute_agent_risk(db, agent, ts)
            agent.risk_score = res["total"]
            etype, eid = "agent", agent.id
        else:
            res = riskmod.compute_user_risk(db, user, ts)
            etype, eid = "user", user.id
        for a in touched:
            a.risk_score = res["total"]
        changed, prev = riskmod.persist_if_changed(db, etype, eid, res, ts)
        ev.risk = res["total"] if touched or ev.meta["ml_score"] >= 70 else max(round(ev.meta["ml_score"] * 0.4), (user.ambient_risk // 4 if user else 3))
        ev.severity = risk_severity(ev.risk)
        out.risk = res["total"]
        if changed and prev is not None and (risk_severity(prev) != risk_severity(res["total"]) or abs(prev - res["total"]) >= 10):
            audit(db, "AI Engine", "Risk calculated", etype, user.email if user else agent.name, actor_type="AI", ts=ts, meta={"from": prev, "to": res["total"], "components": res["components"]})
        db.flush()

        corr, _ = _correlate(db, ev, user, agent, res, ts, touched) if (touched or res["total"] >= 81) else (None, False)
        m = out.messages
        m.append({"type": "event.new", "data": event_dict(ev, db)})
        for a in touched:
            m.append({"type": "alert.new" if a.id in created_ids else "alert.updated", "data": alert_dict(a, db)})
        if corr:
            inc, created, props = corr
            out.incident, out.incident_created = inc, created
            m.append({"type": "incident.new" if created else "incident.updated", "data": incident_dict(inc, db)})
            if created:
                audit(db, "Correlation Engine", "Incident created", "incident", inc.id, actor_type="SYSTEM", ts=ts, meta={"title": inc.title, "risk": inc.risk_score})
            for pr in props:
                m.append({"type": "response.update", "data": {"id": pr.id, "status": pr.status}})
        if changed:
            m.append({"type": "risk.update", "data": {"entity_type": etype, "entity_id": eid, "label": user.email if user else agent.name, "score": res["total"], "severity": risk_severity(res["total"])}})
        db.commit()
        return out
