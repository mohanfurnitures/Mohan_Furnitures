"""Add product storefront visibility.

Revision ID: 91f2c4a8d637
Revises: adde6cddc4ab
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "91f2c4a8d637"
down_revision: Union[str, Sequence[str], None] = "adde6cddc4ab"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("products") and "hidden" not in {
        column["name"] for column in inspector.get_columns("products")
    }:
        op.add_column(
            "products",
            sa.Column("hidden", sa.Boolean(), server_default=sa.false(), nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("products") and "hidden" in {
        column["name"] for column in inspector.get_columns("products")
    }:
        op.drop_column("products", "hidden")
