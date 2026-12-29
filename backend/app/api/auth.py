from datetime import timedelta

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core import security as sec
from ..core.config import settings
from ..core.ratelimit import login_limiter
from ..db.database import get_db
from ..db.models import RefreshToken, User, utcnow
from ..services.audit import audit
from ..services.catalog import ROLE_RANK
from .deps import client_ip, current_user

router = APIRouter(prefix="/auth", tags=["auth"])
COOKIE = "sx_refresh"
_DUMMY = sec.hash_password("dummy-password-for-timing")


class LoginIn(BaseModel):
    email: str = Field(max_length=255)
    password: str = Field(max_length=200)


class MfaIn(BaseModel):
    mfa_token: str
    code: str = Field(min_length=6, max_length=8)


class CodeIn(BaseModel):
    code: str = Field(min_length=6, max_length=8)


def _profile(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "role": u.role, "title": u.title, "mfa_enabled": u.mfa_enabled,
            "can_respond": ROLE_RANK[u.role] >= ROLE_RANK["SOC_ANALYST"], "is_admin": u.role == "ADMIN"}


def _issue(db: Session, u: User, response: Response) -> dict:
    tok, jti, exp = sec.create_refresh_token(u.id)
    db.add(RefreshToken(jti=jti, user_id=u.id, expires_at=exp))
    response.set_cookie(COOKIE, tok, httponly=True, samesite="strict", secure=settings.cookie_secure, path="/api/v1/auth", max_age=settings.refresh_ttl_days * 86400)
    u.failed_logins, u.last_login_at = 0, utcnow()
    db.commit()
    return {"access_token": sec.create_access_token(u.id, u.role), "token_type": "bearer", "expires_in": settings.access_ttl_min * 60, "user": _profile(u)}


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    email, ip = body.email.strip().lower(), client_ip(request)
    login_limiter.check(f"{ip}:{email}")
    u = db.scalar(select(User).where(User.email == email))
    if u and u.locked_until and u.locked_until > utcnow():
        raise HTTPException(429, "Account temporarily locked. Try again in a few minutes.")
    ok = sec.verify_password(body.password, u.password_hash if u else _DUMMY)
    if not (u and ok and u.is_active):
        if u:
            u.failed_logins += 1
            if u.failed_logins >= 10:
                u.locked_until = utcnow() + timedelta(minutes=5)
        audit(db, email, "Console login failed", "session", "-", ip=ip)
        db.commit()
        raise HTTPException(401, "Invalid email or password")
    if ROLE_RANK[u.role] < ROLE_RANK["SECURITY_VIEWER"]:
        raise HTTPException(403, "This console is for security staff")
    if u.mfa_enabled:
        return {"mfa_required": True, "mfa_token": sec.create_mfa_token(u.id)}
    audit(db, u.name, "Console login", "session", u.id, ip=ip)
    return _issue(db, u, response)


@router.post("/mfa/verify")
def mfa_verify(body: MfaIn, request: Request, response: Response, db: Session = Depends(get_db)):
    ip = client_ip(request)
    login_limiter.check(f"mfa:{ip}")
    data = sec.decode_token(body.mfa_token, "mfa")
    u = db.get(User, data["sub"]) if data else None
    if not u or not sec.verify_totp(u.mfa_secret or "", body.code):
        audit(db, u.email if u else "unknown", "MFA failed", "session", "-", ip=ip)
        db.commit()
        raise HTTPException(401, "Invalid or expired code")
    audit(db, u.name, "Console login (MFA)", "session", u.id, ip=ip)
    return _issue(db, u, response)


@router.post("/refresh")
def refresh(response: Response, sx_refresh: str | None = Cookie(default=None), db: Session = Depends(get_db)):
    data = sec.decode_token(sx_refresh or "", "refresh")
    if not data:
        raise HTTPException(401, "Session expired")
    row = db.get(RefreshToken, data["jti"])
    if not row or row.expires_at < utcnow():
        raise HTTPException(401, "Session expired")
    if row.revoked:
        # A just-rotated token seen again within seconds is a benign race (two tabs). Later reuse => assume theft, revoke all.
        if not row.revoked_at or (utcnow() - row.revoked_at).total_seconds() > 10:
            for t in db.scalars(select(RefreshToken).where(RefreshToken.user_id == row.user_id)):
                t.revoked, t.revoked_at = True, t.revoked_at or utcnow()
            db.commit()
        raise HTTPException(401, "Session expired")
    u = db.get(User, row.user_id)
    if not u or not u.is_active:
        raise HTTPException(401, "Session expired")
    row.revoked, row.revoked_at = True, utcnow()
    return _issue(db, u, response)


@router.post("/logout")
def logout(response: Response, sx_refresh: str | None = Cookie(default=None), db: Session = Depends(get_db)):
    data = sec.decode_token(sx_refresh or "", "refresh")
    if data and (row := db.get(RefreshToken, data["jti"])):
        row.revoked = True
        db.commit()
    response.delete_cookie(COOKIE, path="/api/v1/auth")
    return {"ok": True}


@router.get("/me")
def me(u: User = Depends(current_user)):
    return _profile(u)


@router.post("/mfa/setup")
def mfa_setup(u: User = Depends(current_user), db: Session = Depends(get_db)):
    if u.mfa_enabled:
        raise HTTPException(409, "MFA is already enabled")
    u.mfa_secret = sec.new_totp_secret()
    db.commit()
    return {"secret": u.mfa_secret, "otpauth_uri": sec.totp_uri(u.mfa_secret, u.email)}


@router.post("/mfa/enable")
def mfa_enable(body: CodeIn, u: User = Depends(current_user), db: Session = Depends(get_db)):
    if not u.mfa_secret or not sec.verify_totp(u.mfa_secret, body.code):
        raise HTTPException(422, "Code did not match. Check your authenticator and try again.")
    u.mfa_enabled = True
    audit(db, u.name, "MFA enabled", "user", u.id)
    db.commit()
    return _profile(u)
