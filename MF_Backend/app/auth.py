import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Callable, List, Optional

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db import models
from app.db.database import get_db

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))

_ph = PasswordHasher()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token")


def get_jwt_secret_key() -> str:
    secret = os.getenv("JWT_SECRET_KEY")
    if secret:
        return secret
    if os.getenv("ENV", "").lower() == "test":
        return "test-only-ephemeral-jwt-secret-key"
    raise RuntimeError("JWT_SECRET_KEY must be set in the environment and must not use a hardcoded fallback.")


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    refresh_token: Optional[str] = None
    mfa_required: bool = False


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return _ph.verify(hashed_password, plain_password)
    except VerifyMismatchError:
        return False


def password_needs_rehash(hashed_password: str) -> bool:
    return _ph.check_needs_rehash(hashed_password)


def hash_refresh_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_refresh_token_value() -> str:
    return secrets.token_urlsafe(48)


def create_access_token(
    subject: str,
    roles: Optional[List[str]] = None,
    permissions: Optional[List[str]] = None,
    expires_delta: Optional[timedelta] = None,
    mfa_verified: bool = True,
) -> str:
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode = {
        "sub": subject,
        "roles": roles or [],
        "permissions": permissions or [],
        "mfa": mfa_verified,
        "iat": int(now.timestamp()),
        "exp": expire,
    }
    return jwt.encode(to_encode, get_jwt_secret_key(), algorithm=ALGORITHM)


def authenticate_admin_user(db: Session, identifier: str, password: str) -> Optional[models.AdminUser]:
    user = (
        db.query(models.AdminUser)
        .filter(
            (models.AdminUser.username == identifier) | (models.AdminUser.email == identifier)
        )
        .first()
    )
    if not user or not user.is_active:
        return None
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if user.locked_until and user.locked_until > now:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Account temporarily locked due to repeated failed login attempts.",
        )
    if not verify_password(password, user.password_hash):
        user.failed_login_attempts = (user.failed_login_attempts or 0) + 1
        if user.failed_login_attempts >= 5:
            user.locked_until = now + timedelta(minutes=15)
        db.commit()
        return None

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now
    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(password)
    db.commit()
    return user


async def get_current_admin(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> models.AdminUser:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired admin authentication credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, get_jwt_secret_key(), algorithms=[ALGORITHM])
        subject: Optional[str] = payload.get("sub")
        mfa_ok: bool = bool(payload.get("mfa", True))
        if not subject or not mfa_ok:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    admin = db.query(models.AdminUser).filter(models.AdminUser.username == subject, models.AdminUser.is_active.is_(True)).first()
    if not admin:
        raise credentials_exception
    return admin


async def require_admin_auth(admin: models.AdminUser = Depends(get_current_admin)) -> str:
    return admin.username


def require_permission(permission: str) -> Callable:
    async def _permission_dependency(
        admin: models.AdminUser = Depends(get_current_admin),
        db: Session = Depends(get_db),
    ) -> models.AdminUser:
        roles = {r.lower() for r in (admin.roles or [])}
        perms = set(admin.permissions or [])

        role_rows = (
            db.query(models.UserRole)
            .filter(models.UserRole.username == admin.username)
            .all()
        )
        for row in role_rows:
            roles.add((row.role or "").lower())
            perms.update(row.permissions or [])

        if {"super_admin", "admin"} & roles or "*" in perms or permission in perms:
            return admin

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Missing required permission: {permission}",
        )

    return _permission_dependency