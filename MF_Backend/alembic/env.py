import sys
from pathlib import Path
from logging.config import fileConfig

from alembic import context

# Ensure MF_Backend is on sys.path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.database import SQLALCHEMY_DATABASE_URL, Base, engine
from app.db import models  # noqa: F401 - ensures all models register with Base.metadata

config = context.config
config.set_main_option("sqlalchemy.url", str(SQLALCHEMY_DATABASE_URL))
if config.config_file_name:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=SQLALCHEMY_DATABASE_URL,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    with engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()