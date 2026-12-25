from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.auth import get_current_admin, hash_password
from app.db import models
from app.db.database import get_db

router = APIRouter(prefix="/api/admin", tags=["admin-users"])

ROLE_PERMISSIONS = {
    "super_admin": ["*"],
    "admin": ["products:write"],
    "catalog_manager": ["products:write"],
}


def require_super_admin(admin: models.AdminUser = Depends(get_current_admin)):
    if "super_admin" not in (admin.roles or []):
        raise HTTPException(status_code=403, detail="Only a super admin can manage users.")
    return admin


class NewUser(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[A-Za-z0-9._-]+$")
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    role: str = "catalog_manager"


class UserStatus(BaseModel):
    is_active: bool


def _public(u):
    return {"id": u.id, "username": u.username, "email": u.email,
            "roles": u.roles or [], "is_active": u.is_active}


@router.get("/me")
def me(admin: models.AdminUser = Depends(get_current_admin)):
    return _public(admin)


@router.get("/users")
def list_users(db: Session = Depends(get_db), _=Depends(require_super_admin)):
    return [_public(u) for u in db.query(models.AdminUser).order_by(models.AdminUser.id)]


@router.post("/users", status_code=201)
def create_user(body: NewUser, db: Session = Depends(get_db), _=Depends(require_super_admin)):
    if body.role not in ROLE_PERMISSIONS:
        raise HTTPException(status_code=422, detail="Unknown role.")
    username, email = body.username.lower(), body.email.lower()
    clash = db.query(models.AdminUser).filter(
        (models.AdminUser.username == username) | (models.AdminUser.email == email)).first()
    if clash:
        raise HTTPException(status_code=409, detail="Username or email already exists.")
    user = models.AdminUser(username=username, email=email,
                            password_hash=hash_password(body.password), is_active=True,
                            roles=[body.role], permissions=ROLE_PERMISSIONS[body.role])
    db.add(user)
    db.commit()
    db.refresh(user)
    return _public(user)


@router.patch("/users/{user_id}")
def set_status(user_id: int, body: UserStatus, db: Session = Depends(get_db),
               admin=Depends(require_super_admin)):
    user = db.get(models.AdminUser, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.username == admin.username:
        raise HTTPException(status_code=400, detail="You cannot disable your own account.")
    user.is_active = body.is_active
    db.commit()
    return _public(user)
