from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.auth_2 import (
    request_admin_password_reset,
    request_admin_username_reminder,
    reset_admin_password_with_token,
)
from app.db.database import get_db

router = APIRouter(prefix="/api/auth", tags=["admin-auth-recovery"])


class ForgotUsernameRequest(BaseModel):
    email: EmailStr


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(min_length=1, max_length=255)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=512)
    new_password: str = Field(min_length=10, max_length=128)


@router.post("/forgot-username")
def forgot_username(payload: ForgotUsernameRequest, db: Session = Depends(get_db)):
    request_admin_username_reminder(db, payload.email)
    return {"message": "If an account matches that email, a reminder has been sent."}


@router.post("/forgot-password")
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
