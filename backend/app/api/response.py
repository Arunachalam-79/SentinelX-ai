from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..core.bus import manager
from ..db import models as M
from ..db.database import get_db
from ..db.models import utcnow
from ..services import response as engine
from ..services.audit import audit
from ..services.serialize import action_dict, incident_dict
from .deps import analyst, client_ip, viewer

router = APIRouter(prefix="/responses", tags=["response"])


@router.get("")
def list_actions(status: str | None = None, incident_id: str | None = None, db: Session = Depends(get_db), _=Depends(viewer)):
    st = select(M.ResponseAction).order_by(M.ResponseAction.created_at.desc())
    if status:
        st = st.where(M.ResponseAction.status == status.upper())
    if incident_id:
        st = st.where(M.ResponseAction.incident_id == incident_id)
    items = [{**action_dict(a), "label": engine.ACTIONS.get(a.action_type, {}).get("label", a.action_type), "impact": engine.ACTIONS.get(a.action_type, {}).get("impact"),
              "description": engine.ACTIONS.get(a.action_type, {}).get("desc", "")} for a in db.scalars(st.limit(200))]
    return {"items": items, "catalog": {k: {"label": v["label"], "impact": v["impact"], "description": v["desc"]} for k, v in engine.ACTIONS.items()}}


class RequestIn(BaseModel):
    incident_id: str
    action_type: str
    reason: str = Field(default="", max_length=300)


@router.post("/request")
def request_action(body: RequestIn, db: Session = Depends(get_db), u=Depends(analyst)):
    inc = db.get(M.Incident, body.incident_id)
    if not inc or body.action_type not in engine.ACTIONS:
        raise HTTPException(404, "Incident or action not found")
    made = engine.propose(db, inc, [body.action_type], utcnow())
    if not made:
        raise HTTPException(409, "This action is already requested or has no valid target")
    made[0].requested_by = u.name
    if body.reason:
        made[0].reason = body.reason
    db.commit()
    return action_dict(made[0])


async def _decide(aid: str, approve: bool, request: Request, db: Session, u: M.User):
    a = db.get(M.ResponseAction, aid)
    if not a:
        raise HTTPException(404, "Action not found")
    if a.status != "PENDING_APPROVAL":
        raise HTTPException(409, f"Action is already {a.status.lower().replace('_', ' ')}")
    msgs = []
    if approve:
        await run_in_threadpool(engine.execute, db, a, u.name)
    else:
        a.status, a.approved_by = "REJECTED", u.name
        audit(db, u.name, "Response rejected", "response", a.id, ip=client_ip(request), meta={"action": a.action_type, "target": a.target_label})
    inc = db.get(M.Incident, a.incident_id) if a.incident_id else None
    if approve and inc and a.status == "EXECUTED" and a.action_type in ("REVOKE_SESSION", "DISABLE_ACCOUNT", "REVOKE_AGENT_TOKEN") and inc.status in ("OPEN", "UNDER_INVESTIGATION"):
        inc.status, inc.updated_at = "CONTAINED", utcnow()
        audit(db, "Response Engine", "Incident contained", "incident", inc.id, actor_type="SYSTEM", meta={"by_action": a.action_type})
        msgs.append({"type": "incident.updated", "data": incident_dict(inc, db)})
    db.commit()
    msgs.append({"type": "response.update", "data": {"id": a.id, "status": a.status}})
    await manager.broadcast(msgs)
    return action_dict(a)


@router.post("/{aid}/approve")
async def approve(aid: str, request: Request, db: Session = Depends(get_db), u=Depends(analyst)):
    return await _decide(aid, True, request, db, u)


@router.post("/{aid}/reject")
async def reject(aid: str, request: Request, db: Session = Depends(get_db), u=Depends(analyst)):
    return await _decide(aid, False, request, db, u)
