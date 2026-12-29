"""Password hashing (Argon2id), JWT helpers and TOTP."""
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pyotp
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError, InvalidHashError

from .config import settings

_ph = PasswordHasher()  # Argon2id by default
ALG = "HS256"


def hash_password(pw: str) -> str:
    return _ph.hash(pw)


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return _ph.verify(hashed, pw)
    except (VerifyMismatchError, InvalidHashError):
        return False


def _now() -> datetime:
    return datetime.now(timezone.utc)


def create_access_token(user_id: str, role: str) -> str:
    exp = _now() + timedelta(minutes=settings.access_ttl_min)
    return jwt.encode({"sub": user_id, "role": role, "type": "access", "exp": exp}, settings.jwt_secret, ALG)


def create_mfa_token(user_id: str) -> str:
    exp = _now() + timedelta(minutes=5)
    return jwt.encode({"sub": user_id, "type": "mfa", "exp": exp}, settings.jwt_secret, ALG)


def create_refresh_token(user_id: str) -> tuple[str, str, datetime]:
    jti = uuid.uuid4().hex
    exp = _now() + timedelta(days=settings.refresh_ttl_days)
    tok = jwt.encode({"sub": user_id, "jti": jti, "type": "refresh", "exp": exp}, settings.jwt_refresh_secret, ALG)
    return tok, jti, exp.replace(tzinfo=None)


def decode_token(token: str, expected: str) -> dict | None:
    secret = settings.jwt_refresh_secret if expected == "refresh" else settings.jwt_secret
    try:
        data = jwt.decode(token, secret, algorithms=[ALG], leeway=5, options={"verify_iat": False})
    except jwt.PyJWTError:
        return None
    return data if data.get("type") == expected else None


def new_totp_secret() -> str:
    return pyotp.random_base32()


def verify_totp(secret: str, code: str) -> bool:
    return bool(secret) and pyotp.TOTP(secret).verify(code.strip(), valid_window=1)


def totp_uri(secret: str, email: str) -> str:
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name="SentinelX AI")
