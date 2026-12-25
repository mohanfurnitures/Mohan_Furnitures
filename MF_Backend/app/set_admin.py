"""Create or reset the owner account from a secret kept outside the code.

Run on the backend host, inside MF_Backend:  python -m app.set_admin
Reads ADMIN_BOOTSTRAP_JSON, or the SSM parameter named by ADMIN_SSM_PARAM.
"""
import json
import os

from dotenv import load_dotenv

load_dotenv()

from app.db import models  # noqa: E402
from app.db.database import SessionLocal  # noqa: E402


def load_secret() -> dict:
    raw = os.getenv("ADMIN_BOOTSTRAP_JSON")
    if not raw:
        import boto3

        name = os.getenv("ADMIN_SSM_PARAM", "/mohan-furnitures/prod/bootstrap-admin")
        ssm = boto3.client("ssm", region_name=os.getenv("AWS_REGION", "ap-south-1"))
        raw = ssm.get_parameter(Name=name, WithDecryption=True)["Parameter"]["Value"]
    data = json.loads(raw)
    if not data["password_hash"].startswith("$argon2"):
        raise SystemExit("password_hash must be an Argon2 hash.")
    return data


def main():
    data = load_secret()
    username, email = data["username"].lower(), data["email"].lower()
    db = SessionLocal()
    try:
        query = db.query(models.AdminUser)
        user = query.filter(models.AdminUser.username == username).first()
        if not user:
            user = models.AdminUser(username=username)
            db.add(user)
        user.email, user.password_hash = email, data["password_hash"]
        user.roles, user.permissions = ["super_admin", "admin"], ["*"]
        user.is_active, user.failed_login_attempts, user.locked_until = True, 0, None
        if username != "admin":
            old = query.filter(models.AdminUser.username == "admin").first()
            if old:
                old.is_active = False
        db.commit()
        print(f"Owner account ready: {username}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
