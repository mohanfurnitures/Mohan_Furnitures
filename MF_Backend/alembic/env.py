import os
import sys
from pathlib import Path
from alembic import context

# Ensure MF_Backend is on sys.path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.database import SQLALCHEMY_DATABASE_URL, Base
from app.db import models  # noqa: F401 - ensures all models register with Base.metadata

# Access Alembic config via context
config = context.config
config.set_main_option("sqlalchemy.url", str(SQLALCHEMY_DATABASE_URL))

target_metadata = Base.metadata

# Rest of your run_migrations_offline / run_migrations_online functions...