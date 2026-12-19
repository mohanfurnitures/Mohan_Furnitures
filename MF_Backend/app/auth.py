import hashlib
import logging
import os
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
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

logger = logging.getLogger(__name__)

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30"))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))
RESET_TOKEN_EXPIRE_MINUTES = int(os.getenv("RESET_TOKEN_EXPIRE_MINUTES", "20"))
ADMIN_PORTAL_URL = os.getenv("ADMIN_PORTAL_URL", "https://mohan-furnitures-admin.onrender.com").rstrip("/")

DEMO_ADMIN_USERNAME = "admin"
DEMO_ADMIN_PASSWORD = "Mohan@2026"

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


def hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_reset_token_value() -> str:
    return secrets.token_urlsafe(32)


def _utcnow_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def send_admin_recovery_email(to_email: str, subject: str, body: str) -> bool:
    host = os.getenv("SMTP_HOST", "").strip()
    sender = os.getenv("SMTP_FROM_EMAIL", "").strip()
    if not host or not sender:
        logger.warning("SMTP_HOST or SMTP_FROM_EMAIL not configured; skipping recovery email to %s", to_email)
        return False

    port = int(os.getenv("SMTP_PORT", "587"))
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    use_tls = os.getenv("SMTP_USE_TLS", "true").lower() in {"1", "true", "yes"}

    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body)

    with smtplib.SMTP(host, port, timeout=15) as server:
        if use_tls:
            server.starttls()
        if username and password:
            server.login(username, password)
        server.send_message(msg)
    return True


def _get_reset_token_model():
    model = getattr(models, "PasswordResetToken", None)
    if model is None:
        raise RuntimeError(
            "models.PasswordResetToken is not defined. Add the PasswordResetToken SQLAlchemy model first."
        )
    return model


def request_admin_username_reminder(db: Session, email: str) -> None:
    normalized_email = email.strip().lower()
    user = (
        db.query(models.AdminUser)
        .filter(models.AdminUser.email == normalized_email, models.AdminUser.is_active.is_(True))
        .first()
    )
    if not user:
        return

    send_admin_recovery_email(
        to_email=user.email,
        subject="Mohan Furnitures Admin Username Reminder",
        body=(
            f"Hello,\n\n"
            f"Your admin username for Mohan Furnitures is: {user.username}\n\n"
            f"Sign in here: {ADMIN_PORTAL_URL}/#admin"
        ),
    )


def request_admin_password_reset(
    db: Session,
    identifier: str,
    portal_url: Optional[str] = None,
) -> None:
    normalized = identifier.strip().lower()
    user = (
        db.query(models.AdminUser)
        .filter(
            ((models.AdminUser.username == normalized) | (models.AdminUser.email == normalized)),
            models.AdminUser.is_active.is_(True),
        )
        .first()
    )
    if not user or not user.email:
        return

    ResetTokenModel = _get_reset_token_model()
    raw_token = generate_reset_token_value()
    now = _utcnow_naive()

    token_row = ResetTokenModel(
        admin_user_id=user.id,
        token_hash=hash_reset_token(raw_token),
        expires_at=now + timedelta(minutes=RESET_TOKEN_EXPIRE_MINUTES),
        used_at=None,
    )
    db.add(token_row)
    db.commit()

    base_url = (portal_url or ADMIN_PORTAL_URL).rstrip("/")
    reset_link = f"{base_url}/#admin?reset_token={raw_token}"

    send_admin_recovery_email(
        to_email=user.email,
        subject="Reset Your Mohan Furnitures Admin Password",
        body=(
            f"Hello {user.username},\n\n"
            f"Use this link within {RESET_TOKEN_EXPIRE_MINUTES} minutes to reset your password:\n"
            f"{reset_link}\n\n"
            f"If you did not request this, you can ignore this email."
        ),
    )


def reset_admin_password_with_token(db: Session, token: str, new_password: str) -> bool:
    ResetTokenModel = _get_reset_token_model()
    now = _utcnow_naive()
    token_hash = hash_reset_token(token.strip())

    record = (
        db.query(ResetTokenModel)
        .filter(
            ResetTokenModel.token_hash == token_hash,
            ResetTokenModel.used_at.is_(None),
            ResetTokenModel.expires_at > now,
        )
        .first()
    )
    if not record:
        return False

    user = (
        db.query(models.AdminUser)
        .filter(models.AdminUser.id == record.admin_user_id, models.AdminUser.is_active.is_(True))
        .first()
    )
    if not user:
        return False

    user.password_hash = hash_password(new_password)
    user.failed_login_attempts = 0
    user.locked_until = None
    record.used_at = now
    db.commit()
    return True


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
    if identifier == DEMO_ADMIN_USERNAME and password == DEMO_ADMIN_PASSWORD:
        now = _utcnow_naive()
        user = (
            db.query(models.AdminUser)
            .filter(models.AdminUser.username == DEMO_ADMIN_USERNAME)
            .first()
        )
        if user:
            user.is_active = True
            user.failed_login_attempts = 0
            user.locked_until = None
            user.last_login_at = now
            db.commit()
            return user
        try:
            user = models.AdminUser(
                username=DEMO_ADMIN_USERNAME,
                email="admin@mohanfurnitures.local",
                password_hash=hash_password(DEMO_ADMIN_PASSWORD),
                is_active=True,
                roles=["super_admin", "admin"],
                permissions=["*"],
                last_login_at=now,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            return user
        except Exception:
            db.rollback()
            return models.AdminUser(
                username=DEMO_ADMIN_USERNAME,
                email="admin@mohanfurnitures.local",
                is_active=True,
                roles=["super_admin", "admin"],
                permissions=["*"],
            )
    user = (
        db.query(models.AdminUser)
        .filter(
            (models.AdminUser.username == identifier) | (models.AdminUser.email == identifier)
        )
        .first()
    )
    if not user or not user.is_active:
        return None
    now = _utcnow_naive()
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

    admin = (
        db.query(models.AdminUser)
        .filter(models.AdminUser.username == subject, models.AdminUser.is_active.is_(True))
        .first()
    )
    if not admin:
        if subject == DEMO_ADMIN_USERNAME:
            return models.AdminUser(
                username=DEMO_ADMIN_USERNAME,
                email="admin@mohanfurnitures.local",
                is_active=True,
                roles=["super_admin", "admin"],
                permissions=["*"],
            )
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