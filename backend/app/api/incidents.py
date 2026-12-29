from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..db import models as M
from ..db.database import get_db
from ..db.models import utcnow
from ..services import ai
from ..services.audit import audit
from ..services.serialize import action_dict, alert_dict, event_dict, incident_dict, iso
from .deps import analyst, viewer

router = APIRouter(prefix="/incidents", tags=["incidents"])


def _get(db: Session, iid: str) -> M.Incident:
    i = db.get(M.Incident, iid.upper())
    if not i:
        raise HTTPException(404, "Incident not found")
    return i


def _events(db, i) -> list[M.Event]:
    return list(db.scalars(select(M.Event).join(M.IncidentEvent, M.IncidentEvent.event_id == M.Event.id).where(M.IncidentEvent.incident_id == i.id).order_by(M.Event.timestamp)))


@router.get("")
def list_incidents(severity: str | None = None, status: str | None = None, category: str | None = None, assigned: str | None = None, q: str | None = None,
                   min_risk: int = 0, limit: int = Query(50, le=200), offset: int = 0, db: Session = Depends(get_db), _=Depends(viewer)):
    st = select(M.Incident).order_by(M.Incident.created_at.desc())
    if severity:
        st = st.where(M.Incident.severity == severity.upper())
    if status:
        st = st.where(M.Incident.status == status.upper())
    if category:
        st = st.where(M.Incident.attack_category == category)
    if min_risk:
        st = st.where(M.Incident.risk_score >= min_risk)
    if assigned == "unassigned":
        st = st.where(M.Incident.assigned_to.is_(None))
    elif assigned:
        st = st.where(M.Incident.assigned_to == assigned)
    if q:
        like = f"%{q}%"
        st = st.where(or_(M.Incident.id.ilike(like), M.Incident.title.ilike(like), M.Incident.entity_label.ilike(like)))
    total = db.scalar(select(func.count()).select_from(st.subquery()))
    cats = [c for c in db.scalars(select(M.Incident.attack_category).distinct()) if c]
    return {"total": total, "categories": cats, "items": [incident_dict(i, db) for i in db.scalars(st.limit(limit).offset(offset))]}


@router.get("/{iid}")
def detail(iid: str, db: Session = Depends(get_db), _=Depends(viewer)):
    i = _get(db, iid)
    alerts = db.scalars(select(M.Alert).where(M.Alert.incident_id == i.id).order_by(M.Alert.created_at)).all()
    acts = db.scalars(select(M.ResponseAction).where(M.ResponseAction.incident_id == i.id).order_by(M.ResponseAction.created_at)).all()
    return {**incident_dict(i, db, full=True), "alerts": [alert_dict(a, db) for a in alerts], "actions": [action_dict(a) for a in acts], "event_count": len(_events(db, i))}


def _title(e: M.Event) -> tuple[str, str]:
    m = e.meta
    t = e.event_type
    if t == "LOGIN":
        return ("Successful login from new device" if m.get("new_device") else f"Successful login from {e.city}"), f"{e.city} · {e.ip_address}"
    if t == "ROLE_CHANGED":
        return f"Role changed {m.get('old_role', '?')} → {m.get('new_role', '?')}", f"Initiated by {m.get('initiator', 'unknown')}"
    if t == "PERMISSION_CHANGED":
        return "Permissions added: " + ", ".join(m.get("permissions_added", [])[:3]), f"Source {e.ip_address}"
    if t == "API_REQUEST":
        return f"Sensitive API accessed at {round(m.get('rate_per_hr', 0))}/hr", e.resource
    if t == "DATA_TRANSFER":
        return f"Anomalous data activity ({m.get('mb', 0) / 1024:.1f} GB synthetic)", e.resource
    if t == "AGENT_ACTION":
        return f"{e.action} {'blocked' if e.result == 'blocked' else 'allowed'}", f"Resource {e.resource or 'n/a'} · policy {m.get('policy', '-')}"
    return t.replace("_", " ").title(), e.resource or e.ip_address


@router.get("/{iid}/timeline")
def timeline(iid: str, db: Session = Depends(get_db), _=Depends(viewer)):
    i = _get(db, iid)
    out: list[dict] = []
    for e in _events(db, i):
        if e.event_type in ("LOGIN_FAILURE", "MFA_FAILURE") and out and out[-1]["kind"] == "group" and out[-1]["ip"] == e.ip_address:
            g = out[-1]
            g["count"] += 1
            g["end"] = iso(e.timestamp)
            g["title"] = f"{g['count']} failed login attempts"
            g["children"].append(event_dict(e, db))
            g["severity"] = max([g["severity"], e.severity], key=lambda s: ("LOW", "MEDIUM", "HIGH", "CRITICAL").index(s))
            continue
        if e.event_type == "API_REQUEST" and "rate_per_hr" in e.meta:
            rate = round(e.meta["rate_per_hr"])
            if out and out[-1].get("kind") == "group" and out[-1]["event_type"] == "API_REQUEST" and out[-1]["ip"] == e.resource:
                g = out[-1]
                g["count"] += 1
                g["end"], g["peak"] = iso(e.timestamp), max(g["peak"], rate)
                g["title"] = f"{g['count']} bursts on sensitive API · peak {g['peak']}/hr"
                g["children"].append(event_dict(e, db))
                g["severity"] = max([g["severity"], e.severity], key=lambda s: ("LOW", "MEDIUM", "HIGH", "CRITICAL").index(s))
            else:
                out.append({"kind": "group", "id": e.id, "timestamp": iso(e.timestamp), "end": iso(e.timestamp), "title": f"1 burst on sensitive API · peak {rate}/hr", "detail": e.resource, "severity": e.severity,
                            "event_type": "API_REQUEST", "ip": e.resource, "count": 1, "peak": rate, "source": e.source, "entity": i.entity_label, "children": [event_dict(e, db)], "ml_score": e.meta.get("ml_score")})
            continue
        if e.event_type in ("LOGIN_FAILURE", "MFA_FAILURE"):
            out.append({"kind": "group", "id": e.id, "timestamp": iso(e.timestamp), "end": iso(e.timestamp), "title": "1 failed login attempt", "detail": f"{e.city} · {e.ip_address}", "severity": e.severity,
                        "event_type": e.event_type, "ip": e.ip_address, "count": 1, "source": e.source, "entity": i.entity_label, "children": [event_dict(e, db)]})
            continue
        title, detail = _title(e)
        out.append({"kind": "event", "id": e.id, "timestamp": iso(e.timestamp), "title": title, "detail": detail, "severity": e.severity, "event_type": e.event_type, "ip": e.ip_address, "source": e.source,
                    "entity": i.entity_label, "event": event_dict(e, db), "ml_score": e.meta.get("ml_score")})
    return {"items": out}


@router.get("/{iid}/graph")
def graph(iid: str, db: Session = Depends(get_db), _=Depends(viewer)):
    i = _get(db, iid)
    nodes: dict[str, dict] = {}
    edges: dict[tuple, dict] = {}
    bad = {t.value: t for t in db.scalars(select(M.ThreatIndicator))}

    def node(nid, label, kind, sev="LOW", sub=""):
        nodes.setdefault(nid, {"id": nid, "label": label, "kind": kind, "severity": sev, "sub": sub})
        if ("LOW", "MEDIUM", "HIGH", "CRITICAL").index(sev) > ("LOW", "MEDIUM", "HIGH", "CRITICAL").index(nodes[nid]["severity"]):
            nodes[nid]["severity"] = sev

    def edge(a, b, label, sev):
        k = (a, b)
        edges.setdefault(k, {"from": a, "to": b, "label": label, "severity": sev, "count": 0})["count"] += 1

    ent = f"ent:{i.entity_id}"
    node(ent, i.entity_label, "agent" if i.entity_type == "agent" else "identity", i.severity, f"risk {i.risk_score}")
    for e in _events(db, i):
        prev = None
        if e.ip_address:
            ti = bad.get(e.ip_address)
            node(f"ip:{e.ip_address}", e.ip_address, "ip", ("HIGH" if ti and ti.reputation != "CLEAN" else "LOW"), e.city)
            prev = f"ip:{e.ip_address}"
        if e.device_id and (d := db.get(M.Device, e.device_id)) and (e.meta.get("new_device") or not d.is_trusted):
            node(f"dev:{d.id}", f"{d.code} {d.name}", "device", "HIGH", "unrecognised device")
            if prev:
                edge(prev, f"dev:{d.id}", "sign-in", "HIGH")
            prev = f"dev:{d.id}"
        if e.event_type in ("LOGIN_FAILURE", "LOGIN") and prev:
            edge(prev, ent, "authentication" if e.event_type == "LOGIN" else "failed logins", e.severity if e.event_type == "LOGIN_FAILURE" else "HIGH")
        if e.event_type == "ROLE_CHANGED":
            node(f"role:{e.meta.get('new_role')}", f"Role → {e.meta.get('new_role')}", "privilege", "CRITICAL", "privilege change")
            edge(ent, f"role:{e.meta.get('new_role')}", "escalates", "CRITICAL")
        if e.event_type in ("API_REQUEST", "DATA_TRANSFER", "AGENT_ACTION") and (e.resource and e.risk >= 40 or e.result == "blocked"):
            kind = "data" if e.event_type == "DATA_TRANSFER" else "resource"
            node(f"res:{e.resource or e.action}", e.resource or e.action, kind, "CRITICAL" if e.result == "blocked" else "HIGH", e.event_type.replace("_", " ").lower())
            edge(ent, f"res:{e.resource or e.action}", "blocked" if e.result == "blocked" else "accesses", "CRITICAL" if e.result == "blocked" else "HIGH")
    return {"nodes": list(nodes.values()), "edges": list(edges.values())}


class AskIn(BaseModel):
    question: str = Field(min_length=3, max_length=300)


def _ctx(db, i):
    alerts = db.scalars(select(M.Alert).where(M.Alert.incident_id == i.id)).all()
    return ai.build_context(i, alerts, [event_dict(e) for e in _events(db, i)])


@router.post("/{iid}/analyze")
def analyze(iid: str, db: Session = Depends(get_db), u=Depends(analyst)):
    i = _get(db, iid)
    res, model = ai.analyze(_ctx(db, i))
    i.ai_summary = {**res.model_dump(), "model": model, "prompt_version": ai.PROMPT_VERSION, "generated_at": iso(utcnow())}
    db.add(M.AiAnalysis(incident_id=i.id, model=model, prompt_version=ai.PROMPT_VERSION, result=res.model_dump(), confidence=res.confidence))
    audit(db, "AI Analyst", "Incident analysed", "incident", i.id, actor_type="AI", meta={"model": model, "requested_by": u.name, "confidence": res.confidence})
    db.commit()
    return i.ai_summary


@router.post("/{iid}/question")
def question(iid: str, body: AskIn, db: Session = Depends(get_db), u=Depends(viewer)):
    i = _get(db, iid)
    ctx = _ctx(db, i)
    res = ai.Analysis.model_validate({k: v for k, v in (i.ai_summary or ai._local_analyze(ctx).model_dump()).items() if k in ai.Analysis.model_fields})
    out = ai.answer(ctx, res, body.question)
    audit(db, "AI Analyst", "Question answered", "incident", i.id, actor_type="AI", meta={"asked_by": u.name, "intent": out["intent"]})
    db.commit()
    return out


class AssignIn(BaseModel):
    assignee_id: str | None = None


@router.post("/{iid}/assign")
def assign(iid: str, body: AssignIn, db: Session = Depends(get_db), u=Depends(analyst)):
    i = _get(db, iid)
    tgt = db.get(M.User, body.assignee_id) if body.assignee_id else u
    if not tgt or tgt.role not in ("SOC_ANALYST", "ADMIN"):
        raise HTTPException(422, "Incidents can only be assigned to SOC analysts")
    before = {"assigned_to": i.assigned_to, "status": i.status}
    i.assigned_to = tgt.id
    if i.status == "OPEN":
        i.status = "UNDER_INVESTIGATION"
    i.updated_at = utcnow()
    audit(db, u.name, "Incident assigned", "incident", i.id, meta={"before": before, "after": {"assigned_to": tgt.id, "status": i.status}, "assignee": tgt.name})
    db.commit()
    return incident_dict(i, db)


class StatusIn(BaseModel):
    status: str = Field(pattern="^(OPEN|UNDER_INVESTIGATION|CONTAINED|RESOLVED)$")
    label: str | None = Field(default=None, pattern="^(TRUE_POSITIVE|FALSE_POSITIVE|BENIGN)$")
    note: str = Field(default="", max_length=300)


@router.post("/{iid}/status")
def set_status(iid: str, body: StatusIn, db: Session = Depends(get_db), u=Depends(analyst)):
    i = _get(db, iid)
    before = i.status
    i.status, i.updated_at = body.status, utcnow()
    if body.status == "RESOLVED":
        i.resolved_at = utcnow()
        for a in db.scalars(select(M.Alert).where(M.Alert.incident_id == i.id)):
            a.status, a.label, a.resolved_at = "RESOLVED", body.label or "TRUE_POSITIVE", utcnow()
        for a in db.scalars(select(M.ResponseAction).where(M.ResponseAction.incident_id == i.id, M.ResponseAction.status == "PENDING_APPROVAL")):
            a.status = "REJECTED"
    audit(db, u.name, "Incident status changed", "incident", i.id, meta={"before": {"status": before}, "after": {"status": body.status}, "label": body.label, "note": body.note})
    db.flush()
    if body.status == "RESOLVED":
        from ..services.risk import refresh_entity
        refresh_entity(db, i.entity_type, i.entity_id, utcnow())
    db.commit()
    return incident_dict(i, db)
