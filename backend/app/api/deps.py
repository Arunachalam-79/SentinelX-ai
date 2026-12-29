from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from ..core.security import decode_token
from ..db.database import get_db
from ..db.models import User
from ..services.catalog import ROLE_RANK

bearer = HTTPBearer(auto_error=False)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else ""


def current_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> User:
    if not creds:
        raise HTTPException(401, "Authentication required")
    data = decode_token(creds.credentials, "access")
    user = db.get(User, data["sub"]) if data else None
    if not user or not user.is_active:
        raise HTTPException(401, "Invalid or expired session")
    return user


def require(min_role: str):
    """Server-side RBAC: role hierarchy ADMIN > SOC_ANALYST > SECURITY_VIEWER > USER."""
    def dep(user: User = Depends(current_user)) -> User:
        if ROLE_RANK.get(user.role, 0) < ROLE_RANK[min_role]:
            raise HTTPException(403, "You do not have permission to perform this action")
        return user
    return dep


viewer = require("SECURITY_VIEWER")
analyst = require("SOC_ANALYST")
admin = require("ADMIN")
