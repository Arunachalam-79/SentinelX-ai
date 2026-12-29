import hashlib
import re
from collections import Counter, defaultdict
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import models as M
from ..db.database import get_db
from ..db.models import utcnow
from ..services import response as resp
from ..services.audit import audit
from ..services.catalog import CITIES, HQ, RULES, SEV_ORDER, risk_severity
from ..services.pipeline import _correlate
from ..services import risk as riskmod
from ..services.serialize import (action_dict, agent_dict, alert_dict, audit_dict, device_dict, event_dict, incident_dict, iso)
from .deps import admin, analyst, viewer

router = APIRouter()


def latest_scores(db: Session, etype: str) -> dict:
    sub = select(func.max(M.RiskScore.id)).where(M.RiskScore.entity_type == etype).group_by(M.RiskScore.entity_id)
    return {r.entity_id: r for r in db.scalars(select(M.RiskScore).where(M.RiskScore.id.in_(sub)))}


def entity_scores(db: Session):
    us = latest_scores(db, "user")
    users = db.scalars(select(M.User).where(M.User.is_active.is_(True))).all()
    out = []
    for u in users:
        rs = us.get(u.id)
        out.append({"type": "user", "id": u.id, "label": u.email, "name": u.name, "score": rs.total if rs else u.ambient_risk, "note": u.risk_note})
    for a in db.scalars(select(M.Agent)):
        out.append({"type": "agent", "id": a.id, "label": a.name, "name": a.name, "score": a.risk_score, "note": f"{a.blocked_count} blocked actions"})
    return out


@router.get("/overview")
def overview(db: Session = Depends(get_db), _=Depends(viewer)):
    now = utcnow()
    open_alerts = db.scalars(select(M.Alert).where(M.Alert.status != "RESOLVED")).all()
    open_alerts = [a for a in open_alerts if a.label != "FALSE_POSITIVE"]
    last6 = db.scalar(select(func.count()).select_from(M.Alert).where(M.Alert.created_at >= now - timedelta(hours=6))) or 0
    prev6 = db.scalar(select(func.count()).select_from(M.Alert).where(M.Alert.created_at >= now - timedelta(hours=12), M.Alert.created_at < now - timedelta(hours=6))) or 0
    trend = round((last6 - prev6) / prev6 * 100) if prev6 else None
    active = db.scalars(select(M.Incident).where(M.Incident.status.in_(("OPEN", "UNDER_INVESTIGATION")))).all()
    crit = [i for i in active if i.severity == "CRITICAL"]
    pending = {a.incident_id for a in db.scalars(select(M.ResponseAction).where(M.ResponseAction.status == "PENDING_APPROVAL"))}
    ents = entity_scores(db)
    users_hi = [e for e in ents if e["type"] == "user" and e["score"] >= 61]
    hour_rows = db.scalars(select(M.RiskScore).where(M.RiskScore.entity_type == "user", M.RiskScore.total >= 61, M.RiskScore.created_at >= now - timedelta(hours=1))).all()
    older_hi = {r.entity_id for r in db.scalars(select(M.RiskScore).where(M.RiskScore.entity_type == "user", M.RiskScore.total >= 61, M.RiskScore.created_at < now - timedelta(hours=1)))}
    new_hour = len({r.entity_id for r in hour_rows} - older_hi)
    top5 = sorted((e["score"] for e in ents), reverse=True)[:5]
    env = min(100, round(0.5 * (sum(top5) / max(len(top5), 1)) + 5 * len(crit) + 2 * (len(active) - len(crit)) + min(15, len(open_alerts))))
    devs = db.scalars(select(M.Device)).all()
    dist = Counter(risk_severity(e["score"]) for e in ents)
    dist.update(risk_severity(100 - d.trust_score) for d in devs)
    epm = (db.scalar(select(func.count()).select_from(M.Event).where(M.Event.timestamp >= now - timedelta(minutes=10))) or 0) / 10
    auto = db.scalar(select(func.count()).select_from(M.ResponseAction).where(M.ResponseAction.status == "AUTO_EXECUTED", M.ResponseAction.created_at >= now - timedelta(hours=24))) or 0
    top = sorted(ents, key=lambda e: -e["score"])[:6]
    return {
        "kpis": {"active_threats": {"value": len(open_alerts), "trend_pct": trend, "last_6h": last6}, "critical_incidents": {"value": len(crit), "require_action": len([i for i in crit if i.id in pending or not i.assigned_to])},
                 "high_risk_identities": {"value": len(users_hi), "new_this_hour": new_hour}, "environment_risk": {"value": env, "severity": risk_severity(env)}},
        "risk_distribution": {k: dist.get(k, 0) for k in ("CRITICAL", "HIGH", "MEDIUM", "LOW")},
        "top_risky": [{**e, "severity": risk_severity(e["score"])} for e in top],
        "events_per_min": round(epm, 1), "automated_responses_24h": auto, "open_incidents": len(active),
        "pending_approvals": len(pending - {None}), "generated_at": iso(now)}


@router.get("/overview/threat-activity")
def threat_activity(range_: str = Query("24h", alias="range", pattern="^(24h|7d|30d)$"), db: Session = Depends(get_db), _=Depends(viewer)):
    now = utcnow()
    pts = []
    if range_ == "24h":
        step, n = timedelta(minutes=30), 48
        start = now - step * n
        evs = db.scalars(select(M.Event).where(M.Event.timestamp >= start)).all()
        buckets = defaultdict(lambda: [0, 0, 0, 0])
        for e in evs:
            k = min(n - 1, int((e.timestamp - start) / step))
            b = buckets[k]
            b[3] += 1
            if e.risk >= 40:
                b[0] += 1
            b[1] += e.severity == "CRITICAL"
            b[2] += e.severity == "HIGH"
        for k in range(n):
            t = start + step * (k + 1)
            b = buckets[k]
            pts.append({"label": t.strftime("%H:%M"), "ts": iso(t), "threats": b[0], "critical": b[1], "high": b[2], "events": b[3]})
    else:
        days = 7 if range_ == "7d" else 30
        stats = {s.day: s for s in db.scalars(select(M.DailyStat))}
        today = now.date()
        for k in range(days - 1, -1, -1):
            d = today - timedelta(days=k)
            if k == 0:
                evs = db.scalars(select(M.Event).where(M.Event.timestamp >= now - timedelta(hours=24))).all()
                pts.append({"label": d.strftime("%d %b"), "ts": d.isoformat(), "threats": sum(e.risk >= 40 for e in evs), "critical": sum(e.severity == "CRITICAL" for e in evs), "high": sum(e.severity == "HIGH" for e in evs), "events": len(evs)})
            else:
                s = stats.get(d.isoformat())
                pts.append({"label": d.strftime("%d %b"), "ts": d.isoformat(), "threats": s.threats if s else 0, "critical": s.critical if s else 0, "high": s.high if s else 0, "events": s.events if s else 0})
    return {"range": range_, "points": pts}


@router.get("/overview/geo")
def geo(db: Session = Depends(get_db), _=Depends(viewer)):
    since = utcnow() - timedelta(hours=24)
    evs = [e for e in db.scalars(select(M.Event).where(M.Event.timestamp >= since, M.Event.risk >= 40)) if e.lat is not None]
    groups = defaultdict(list)
    for e in evs:
        groups[e.city].append(e)
    alerts_by_event = {a.event_id: a for a in db.scalars(select(M.Alert).where(M.Alert.created_at >= since))}
    out = []
    for city, es in groups.items():
        if city == HQ and all(e.country == "IN" for e in es) and len(es) < 3:
            continue
        top = Counter((alerts_by_event[e.id].title if e.id in alerts_by_event else e.event_type.replace("_", " ").title()) for e in es).most_common(1)[0][0]
        risk = max(e.risk for e in es)
        out.append({"id": city, "city": city, "country": es[0].country, "lat": es[0].lat, "lon": es[0].lon, "events": len(es), "risk": risk, "severity": risk_severity(risk), "top_event": top, "ip": es[0].ip_address})
    h = CITIES[HQ]
    return {"hq": {"city": HQ, "country": h[0], "lat": h[1], "lon": h[2], "name": "SentinelX Edge · Chennai"}, "sources": sorted(out, key=lambda x: -x["risk"])}


@router.get("/search")
def search(q: str = Query(min_length=2, max_length=80), db: Session = Depends(get_db), _=Depends(viewer)):
    like = f"%{q.strip()}%"
    us = db.scalars(select(M.User).where(or_(M.User.email.ilike(like), M.User.name.ilike(like))).limit(5)).all()
    inc = db.scalars(select(M.Incident).where(or_(M.Incident.id.ilike(like), M.Incident.title.ilike(like), M.Incident.entity_label.ilike(like))).limit(5)).all()
    dv = db.scalars(select(M.Device).where(or_(M.Device.code.ilike(like), M.Device.name.ilike(like), M.Device.ip_last_seen.ilike(like))).limit(5)).all()
    ev = db.scalars(select(M.Event).where(or_(M.Event.id.ilike(like), M.Event.ip_address.ilike(like))).order_by(M.Event.timestamp.desc()).limit(5)).all()
    ag = db.scalars(select(M.Agent).where(M.Agent.name.ilike(like)).limit(5)).all()
    al = db.scalars(select(M.Alert).where(or_(M.Alert.title.ilike(like), M.Alert.rule_id.ilike(like))).order_by(M.Alert.created_at.desc()).limit(4)).all()
    return {"identities": [{"id": u.id, "title": u.email, "sub": u.name, "href": f"/identities/{u.id}"} for u in us],
            "incidents": [{"id": i.id, "title": f"{i.id} {i.title}", "sub": i.entity_label, "severity": i.severity, "href": f"/incidents/{i.id}"} for i in inc],
            "devices": [{"id": d.id, "title": f"{d.code} {d.name}", "sub": d.ip_last_seen, "href": f"/devices?open={d.id}"} for d in dv],
            "events": [{"id": e.id, "title": e.id, "sub": f"{e.event_type} · {e.ip_address}", "href": f"/events?q={e.id}"} for e in ev],
            "agents": [{"id": a.id, "title": a.name, "sub": a.owner, "href": f"/agents/{a.id}"} for a in ag],
            "alerts": [{"id": a.id, "title": a.title, "sub": a.rule_id, "severity": a.severity, "href": f"/alerts?q={a.rule_id}"} for a in al]}


@router.get("/events")
def events(limit: int = Query(50, le=200), offset: int = 0, severity: str | None = None, event_type: str | None = None, q: str | None = None, db: Session = Depends(get_db), _=Depends(viewer)):
    st = select(M.Event).order_by(M.Event.timestamp.desc())
    if severity:
        st = st.where(M.Event.severity == severity.upper())
    if event_type:
        st = st.where(M.Event.event_type == event_type.upper())
    if q:
        like = f"%{q}%"
        ids = [u for u in db.scalars(select(M.User.id).where(M.User.email.ilike(like)))] + [a for a in db.scalars(select(M.Agent.id).where(M.Agent.name.ilike(like)))]
        st = st.where(or_(M.Event.id.ilike(like), M.Event.ip_address.ilike(like), M.Event.user_id.in_(ids or [""]), M.Event.agent_id.in_(ids or [""])))
    total = db.scalar(select(func.count()).select_from(st.subquery()))
    return {"total": total, "items": [event_dict(e, db) for e in db.scalars(st.limit(limit).offset(offset))]}


@router.get("/events/{eid}")
def event_one(eid: str, db: Session = Depends(get_db), _=Depends(viewer)):
    e = db.get(M.Event, eid)
    if not e:
        raise HTTPException(404, "Event not found")
    inc = db.scalars(select(M.IncidentEvent.incident_id).where(M.IncidentEvent.event_id == eid)).all()
    return {**event_dict(e, db), "incident_ids": inc}


# ---- alerts ----
@router.get("/alerts")
def alerts(status: str | None = None, severity: str | None = None, q: str | None = None, limit: int = Query(100, le=300), db: Session = Depends(get_db), _=Depends(viewer)):
    st = select(M.Alert).order_by(M.Alert.created_at.desc())
    if status:
        st = st.where(M.Alert.status == status.upper())
    if severity:
        st = st.where(M.Alert.severity == severity.upper())
    if q:
        st = st.where(or_(M.Alert.title.ilike(f"%{q}%"), M.Alert.rule_id.ilike(f"%{q}%")))
    return {"items": [alert_dict(a, db) for a in db.scalars(st.limit(limit))]}


class LabelIn(BaseModel):
    label: str = Field(pattern="^(TRUE_POSITIVE|FALSE_POSITIVE|BENIGN|UNDER_INVESTIGATION)$")
    reason: str = Field(default="", max_length=300)


def _alert(db, aid):
    a = db.get(M.Alert, aid)
    if not a:
        raise HTTPException(404, "Alert not found")
    return a


@router.post("/alerts/{aid}/acknowledge")
def ack(aid: str, db: Session = Depends(get_db), u=Depends(analyst)):
    a = _alert(db, aid)
    a.status, a.updated_at = "ACKNOWLEDGED", utcnow()
    audit(db, u.name, "Alert acknowledged", "alert", a.id, meta={"rule": a.rule_id})
    db.commit()
    return alert_dict(a, db)


@router.post("/alerts/{aid}/resolve")
def resolve_alert(aid: str, body: LabelIn, db: Session = Depends(get_db), u=Depends(analyst)):
    a = _alert(db, aid)
    a.status, a.label, a.resolved_at, a.updated_at = "RESOLVED", body.label, utcnow(), utcnow()
    audit(db, u.name, "Alert resolved", "alert", a.id, meta={"label": body.label, "reason": body.reason, "feedback": "stored for offline model review"})
    db.flush()
    riskmod.refresh_entity(db, "agent" if a.agent_id else "user", a.agent_id or a.user_id, utcnow())
    db.commit()
    return alert_dict(a, db)


@router.post("/alerts/{aid}/incident")
def alert_to_incident(aid: str, db: Session = Depends(get_db), u=Depends(analyst)):
    a = _alert(db, aid)
    if a.incident_id:
        return {"incident_id": a.incident_id}
    ev = db.get(M.Event, a.event_id)
    user = db.get(M.User, a.user_id) if a.user_id else None
    agent = db.get(M.Agent, a.agent_id) if a.agent_id else None
    res = riskmod.compute_agent_risk(db, agent, utcnow()) if agent else riskmod.compute_user_risk(db, user, utcnow())
    out, _ = _correlate(db, ev, user, agent, res, utcnow(), [a], force=True)
    inc = out[0]
    audit(db, u.name, "Incident created from alert", "incident", inc.id, meta={"alert": a.id})
    db.commit()
    return {"incident_id": inc.id}


# ---- identities ----
@router.get("/identities")
def identities(q: str | None = None, severity: str | None = None, db: Session = Depends(get_db), _=Depends(viewer)):
    sc = latest_scores(db, "user")
    users = db.scalars(select(M.User)).all()
    dcount = Counter(d.user_id for d in db.scalars(select(M.Device)))
    acount = Counter(a.user_id for a in db.scalars(select(M.Alert).where(M.Alert.status != "RESOLVED")))
    icount = Counter(i.entity_id for i in db.scalars(select(M.Incident).where(M.Incident.status.in_(("OPEN", "UNDER_INVESTIGATION")))))
    out = []
    for u in users:
        s = sc[u.id].total if u.id in sc else u.ambient_risk
        row = {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "department": u.department, "title": u.title, "risk": s, "severity": risk_severity(s), "is_active": u.is_active,
               "last_activity": iso(u.last_activity_at), "devices": dcount[u.id], "alerts": acount[u.id], "incidents": icount[u.id], "note": u.risk_note}
        if (not q or q.lower() in u.email.lower() or q.lower() in u.name.lower()) and (not severity or row["severity"] == severity.upper()):
            out.append(row)
    return {"items": sorted(out, key=lambda r: -r["risk"])}


@router.get("/identities/{uid}")
def identity(uid: str, db: Session = Depends(get_db), _=Depends(viewer)):
    u = db.get(M.User, uid)
    if not u:
        raise HTTPException(404, "Identity not found")
    rs = riskmod.latest_risk(db, "user", u.id)
    evs = db.scalars(select(M.Event).where(M.Event.user_id == u.id).order_by(M.Event.timestamp.desc()).limit(60)).all()
    locs = Counter((e.city, e.country) for e in evs if e.city)
    hist = db.scalars(select(M.RiskScore).where(M.RiskScore.entity_type == "user", M.RiskScore.entity_id == u.id).order_by(M.RiskScore.id.desc()).limit(40)).all()
    inc = db.scalars(select(M.Incident).where(M.Incident.entity_id == u.id).order_by(M.Incident.created_at.desc())).all()
    al = db.scalars(select(M.Alert).where(M.Alert.user_id == u.id).order_by(M.Alert.created_at.desc()).limit(30)).all()
    score = rs.total if rs else u.ambient_risk
    return {"profile": {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "title": u.title, "department": u.department, "is_active": u.is_active, "mfa_enabled": u.mfa_enabled,
                        "mfa_required": u.mfa_required, "home_city": u.home_city, "last_login": iso(u.last_login_at), "sessions": db.scalar(select(func.count()).select_from(M.SimSession).where(M.SimSession.user_id == u.id, M.SimSession.active.is_(True)))},
            "risk": {"score": score, "severity": risk_severity(score), "components": rs.components if rs else {}, "explanation": rs.explanation if rs else []},
            "devices": [device_dict(d, db) for d in db.scalars(select(M.Device).where(M.Device.user_id == u.id))],
            "locations": [{"city": c, "country": k, "events": n} for (c, k), n in locs.most_common()],
            "alerts": [alert_dict(a, db) for a in al], "incidents": [incident_dict(i, db) for i in inc],
            "activity": [event_dict(e, db) for e in evs[:30]],
            "risk_history": [{"ts": iso(h.created_at), "score": h.total} for h in reversed(hist)]}


@router.post("/identities/{uid}/enable")
def enable_identity(uid: str, db: Session = Depends(get_db), u=Depends(admin)):
    t = db.get(M.User, uid)
    if not t:
        raise HTTPException(404, "Identity not found")
    audit(db, u.name, "Account re-enabled", "user", t.id, meta={"before": {"is_active": t.is_active}, "after": {"is_active": True}})
    t.is_active, t.mfa_required = True, False
    db.commit()
    return {"ok": True}


# ---- devices ----
def _signals(d: M.Device, db) -> list[dict]:
    owner = db.get(M.User, d.user_id)
    siblings = db.scalars(select(M.Device).where(M.Device.user_id == d.user_id, M.Device.id != d.id)).all()
    home_ip = CITIES.get(owner.home_city, ("", 0, 0, ""))[3]
    odd = d.last_seen_at.hour < 3 or d.last_seen_at.hour > 22
    return [{"label": "Known user", "ok": True}, {"label": "Known browser", "ok": d.trust_score >= 50 or any(s.browser == d.browser for s in siblings)},
            {"label": "Usual IP range" if d.ip_last_seen == home_ip else "New IP", "ok": d.ip_last_seen == home_ip},
            {"label": "Unusual login time" if odd else "Normal login time", "ok": not odd}, {"label": "MFA verified" if owner.mfa_enabled else "MFA not enrolled", "ok": owner.mfa_enabled},
            {"label": "Trusted by policy" if d.is_trusted else "Marked untrusted", "ok": d.is_trusted}]


@router.get("/devices")
def devices(q: str | None = None, trusted: bool | None = None, db: Session = Depends(get_db), _=Depends(viewer)):
    st = select(M.Device).order_by(M.Device.trust_score)
    if trusted is not None:
        st = st.where(M.Device.is_trusted.is_(trusted))
    out = [device_dict(d, db) for d in db.scalars(st)]
    if q:
        ql = q.lower()
        out = [d for d in out if ql in d["code"].lower() or ql in (d["owner"] or "").lower() or ql in d["ip"] or ql in d["name"].lower()]
    return {"items": out}


@router.get("/devices/{did}")
def device(did: str, db: Session = Depends(get_db), _=Depends(viewer)):
    d = db.get(M.Device, did)
    if not d:
        raise HTTPException(404, "Device not found")
    evs = db.scalars(select(M.Event).where(M.Event.device_id == d.id).order_by(M.Event.timestamp.desc()).limit(15)).all()
    return {**device_dict(d, db), "signals": _signals(d, db), "events": [event_dict(e, db) for e in evs]}


@router.post("/devices/{did}/{op}")
def device_op(did: str, op: str, db: Session = Depends(get_db), u=Depends(analyst)):
    if op not in ("trust", "revoke"):
        raise HTTPException(404, "Unknown operation")
    d = db.get(M.Device, did)
    if not d:
        raise HTTPException(404, "Device not found")
    before = {"trusted": d.is_trusted, "trust": d.trust_score}
    d.is_trusted = op == "trust"
    d.trust_score = max(d.trust_score, 70) if op == "trust" else min(d.trust_score, 12)
    audit(db, u.name, "Device trusted" if op == "trust" else "Device revoked", "device", d.code, meta={"before": before, "after": {"trusted": d.is_trusted, "trust": d.trust_score}})
    db.commit()
    return device_dict(d, db)


# ---- agents ----
@router.get("/agents")
def agents(db: Session = Depends(get_db), _=Depends(viewer)):
    items = [agent_dict(a) for a in db.scalars(select(M.Agent).order_by(M.Agent.risk_score.desc()))]
    return {"summary": {"active": sum(a["status"] == "ACTIVE" for a in items), "high_risk": sum(a["risk_score"] >= 61 for a in items), "blocked_actions": sum(a["blocked_count"] for a in items), "total": len(items)}, "items": items}


@router.get("/agents/{aid}")
def agent(aid: str, db: Session = Depends(get_db), _=Depends(viewer)):
    a = db.get(M.Agent, aid)
    if not a:
        raise HTTPException(404, "Agent not found")
    now = utcnow()
    evs = db.scalars(select(M.Event).where(M.Event.agent_id == a.id, M.Event.timestamp >= now - timedelta(hours=24)).order_by(M.Event.timestamp.desc())).all()
    blocked = [e for e in evs if e.result == "blocked"]
    buckets = Counter(int((now - e.timestamp).total_seconds() // 3600) for e in evs)
    series = [{"label": (now - timedelta(hours=h)).strftime("%H:00"), "calls": buckets.get(h, 0) * 6 + (round(a.baseline_calls * 0.8) if h else 0), "baseline": round(a.baseline_calls)} for h in range(11, -1, -1)]
    series[-1]["calls"] = round(a.current_calls)
    rs = riskmod.latest_risk(db, "agent", a.id)
    inc = db.scalars(select(M.Incident).where(M.Incident.entity_id == a.id).order_by(M.Incident.created_at.desc())).all()
    return {**agent_dict(a), "behavior": series, "blocked": [event_dict(e, db) for e in blocked[:15]], "activity": [event_dict(e, db) for e in evs[:25]],
            "risk": {"components": rs.components if rs else {}, "explanation": rs.explanation if rs else []}, "incidents": [incident_dict(i, db) for i in inc]}


@router.post("/agents/{aid}/restore")
def agent_restore(aid: str, db: Session = Depends(get_db), u=Depends(admin)):
    a = db.get(M.Agent, aid)
    if not a:
        raise HTTPException(404, "Agent not found")
    audit(db, u.name, "Agent restored", "agent", a.name, meta={"before": {"token": a.token_status, "status": a.status}, "after": {"token": "VALID", "status": "ACTIVE"}})
    a.token_status, a.status = "VALID", "ACTIVE"
    db.commit()
    return agent_dict(a)


# ---- detection rules ----
class RulePatch(BaseModel):
    enabled: bool | None = None
    config: dict[str, float] | None = None


@router.get("/rules")
def rules(db: Session = Depends(get_db), _=Depends(viewer)):
    out = []
    for r in db.scalars(select(M.DetectionRule).order_by(M.DetectionRule.id)):
        recent = db.scalars(select(M.Alert).where(M.Alert.rule_id == r.id).order_by(M.Alert.created_at.desc()).limit(5)).all()
        out.append({"id": r.id, "title": r.title, "description": r.description, "severity": r.severity, "enabled": r.enabled, "config": r.config, "mitre": r.mitre,
                    "last_triggered": iso(r.last_triggered), "trigger_count": r.trigger_count, "history": [alert_dict(a, db) for a in recent]})
    return {"items": out}


@router.patch("/rules/{rid}")
def patch_rule(rid: str, body: RulePatch, db: Session = Depends(get_db), u=Depends(admin)):
    r = db.get(M.DetectionRule, rid)
    if not r:
        raise HTTPException(404, "Rule not found")
    before = {"enabled": r.enabled, "config": dict(r.config)}
    if body.enabled is not None:
        r.enabled = body.enabled
    if body.config:
        bad = [k for k in body.config if k not in r.config]
        if bad:
            raise HTTPException(422, f"Unknown setting: {bad[0]}")
        if any(v <= 0 or v > 100000 for v in body.config.values()):
            raise HTTPException(422, "Thresholds must be between 0 and 100000")
        r.config = {**r.config, **{k: (int(v) if float(v).is_integer() else v) for k, v in body.config.items()}}
    audit(db, u.name, "Detection rule updated", "rule", r.id, meta={"before": before, "after": {"enabled": r.enabled, "config": r.config}})
    db.commit()
    return {"id": r.id, "enabled": r.enabled, "config": r.config}


# ---- threat intel (synthetic provider; no external lookups) ----
def _kind(v: str) -> str:
    if re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}", v):
        return "IP"
    if re.fullmatch(r"[a-fA-F0-9]{32}|[a-fA-F0-9]{40}|[a-fA-F0-9]{64}", v):
        return "HASH"
    if re.fullmatch(r"([a-z0-9-]+\.)+[a-z]{2,}", v, re.I):
        return "DOMAIN"
    return "UNKNOWN"


@router.get("/intel/lookup")
def intel(q: str = Query(min_length=3, max_length=160), db: Session = Depends(get_db), u=Depends(viewer)):
    v = q.strip()
    kind = _kind(v)
    if kind == "UNKNOWN":
        raise HTTPException(422, "Enter an IP address, domain or file hash")
    ind = db.scalar(select(M.ThreatIndicator).where(M.ThreatIndicator.value == v))
    seen = db.scalar(select(func.count()).select_from(M.Event).where(M.Event.ip_address == v)) if kind == "IP" else 0
    if ind:
        res = {"indicator": v, "type": ind.type, "reputation": ind.reputation, "confidence": ind.confidence, "sources": ind.sources, "tags": ind.tags, "first_seen": iso(ind.first_seen), "last_seen": iso(ind.last_seen), "known": True}
    else:
        h = int(hashlib.sha256(v.encode()).hexdigest()[:6], 16)
        res = {"indicator": v, "type": kind, "reputation": "CLEAN" if h % 5 else "UNKNOWN", "confidence": round(0.5 + (h % 40) / 100, 2), "sources": ["Synthetic provider"], "tags": [], "first_seen": None, "last_seen": None, "known": False}
    res["seen_in_environment"] = seen
    res["note"] = "Synthetic intelligence feed. No external lookups are performed and no API keys are used in the browser."
    audit(db, u.name, "Threat intel lookup", "indicator", v[:64])
    db.commit()
    return res


@router.get("/intel/recent")
def intel_recent(db: Session = Depends(get_db), _=Depends(viewer)):
    rows = db.scalars(select(M.ThreatIndicator).order_by(M.ThreatIndicator.confidence.desc())).all()
    return {"items": [{"indicator": r.value, "type": r.type, "reputation": r.reputation, "confidence": r.confidence, "tags": r.tags} for r in rows]}


# ---- audit ----
@router.get("/audit")
def audit_list(q: str | None = None, actor_type: str | None = None, limit: int = Query(100, le=300), offset: int = 0, db: Session = Depends(get_db), _=Depends(viewer)):
    st = select(M.AuditLog).order_by(M.AuditLog.timestamp.desc(), M.AuditLog.id.desc())
    if actor_type:
        st = st.where(M.AuditLog.actor_type == actor_type.upper())
    if q:
        like = f"%{q}%"
        st = st.where(or_(M.AuditLog.actor.ilike(like), M.AuditLog.action.ilike(like), M.AuditLog.target_id.ilike(like)))
    total = db.scalar(select(func.count()).select_from(st.subquery()))
    return {"total": total, "items": [audit_dict(a) for a in db.scalars(st.limit(limit).offset(offset))]}
