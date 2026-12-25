import time
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.auth import (
    request_admin_password_reset,
    request_admin_username_reminder,
    reset_admin_password_with_token,
)
from app.db.database import get_db

router = APIRouter(prefix="/api/auth", tags=["admin-auth-recovery"])


_HITS: dict = defaultdict(list)


def limit_recovery(request: Request) -> None:
    """Allow 5 recovery emails per client per 15 minutes (per server process)."""
    key = request.client.host if request.client else "unknown"
    now = time.time()
    _HITS[key] = [t for t in _HITS[key] if now - t < 900]
    if len(_HITS[key]) >= 5:
        raise HTTPException(status_code=429, detail="Too many requests. Try again later.")
    _HITS[key].append(now)


class ForgotUsernameRequest(BaseModel):
    email: EmailStr


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(min_length=1, max_length=255)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=512)
    new_password: str = Field(min_length=10, max_length=128)


@router.post("/forgot-username", dependencies=[Depends(limit_recovery)])
def forgot_username(payload: ForgotUsernameRequest, db: Session = Depends(get_db)):
    request_admin_username_reminder(db, payload.email)
    return {"message": "If an account matches that email, a reminder has been sent."}


@router.post("/forgot-password", dependencies=[Depends(limit_recovery)])
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    request_admin_password_reset(db, payload.identifier)
    return {"message": "If an account matches, a password reset link has been sent."}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    ok = reset_admin_password_with_token(db, payload.token, payload.new_password)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token.",
        )
    return {"message": "Password updated. You can now sign in."}

