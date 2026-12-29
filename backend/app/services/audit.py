from sqlalchemy.orm import Session
from ..db.models import AuditLog, utcnow


def audit(db: Session, actor: str, action: str, target_type: str = "", target_id: str = "", *,
          actor_type: str = "USER", ip: str = "", meta: dict | None = None, ts=None) -> AuditLog:
    row = AuditLog(actor=actor, actor_type=actor_type, action=action, target_type=target_type,
                   target_id=str(target_id), ip_address=ip, meta=meta or {}, timestamp=ts or utcnow())
    db.add(row)
    return row
