"""Hash the owner password locally and store it in AWS SSM as a SecureString."""
import getpass
import json
import os
import subprocess
import tempfile

from argon2 import PasswordHasher

username = input("Owner username: ").strip().lower()
email = input("Owner recovery email: ").strip().lower()
password = getpass.getpass("New password (12+ characters): ")
if len(password) < 12 or password != getpass.getpass("Repeat password: "):
    raise SystemExit("Passwords must match and be at least 12 characters.")
value = json.dumps({"username": username, "email": email,
                    "password_hash": PasswordHasher().hash(password)})
fd, path = tempfile.mkstemp()  # readable only by you
try:
    with os.fdopen(fd, "w") as f:
        f.write(value)
    subprocess.run(["aws", "ssm", "put-parameter", "--region", "ap-south-1",
                    "--name", "/mohan-furnitures/prod/bootstrap-admin",
                    "--type", "SecureString", "--overwrite",
                    "--value", f"file://{path}"], check=True)
finally:
    os.remove(path)
