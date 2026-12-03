"""p0 security tables, order idempotency, and numeric money fields

Revision ID: 20261126_01
Revises: 20261124_01
Create Date: 2026-11-26 18:00:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "20261126_01"
down_revision: Union[str, Sequence[str], None] = "20261124_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

MONEY = sa.Numeric(12, 2)


def upgrade() -> None:
    bind = op.get_bind()
    dialect = bind.dialect.name if bind else ""

    op.create_table(
        "admin_users",
        sa.Column("id", sa.Integer(), primary_key=True, index=True),
        sa.Column("username", sa.String(), unique=True, index=True, nullable=False),
        sa.Column("email", sa.String(), unique=True, index=True, nullable=True),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("roles", sa.JSON(), nullable=True),
        sa.Column("permissions", sa.JSON(), nullable=True),
        sa.Column("mfa_enabled", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("totp_secret", sa.String(), nullable=True),
        sa.Column("failed_login_attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("locked_until", sa.DateTime(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("last_login_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )

    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.Integer(), primary_key=True, index=True),
        sa.Column("admin_user_id", sa.Integer(), sa.ForeignKey("admin_users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("family_id", sa.String(), index=True, nullable=False),
        sa.Column("token_hash", sa.String(), unique=True, index=True, nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )

    with op.batch_alter_table("orders") as batch_op:
        batch_op.add_column(sa.Column("idempotency_key", sa.String(), nullable=True))
        batch_op.create_index("ix_orders_idempotency_key", ["idempotency_key"], unique=True)

    if dialect == "postgresql":
        op.execute("ALTER TABLE products ALTER COLUMN price TYPE NUMERIC(12, 2) USING price::numeric(12, 2)")
        op.execute("ALTER TABLE product_variants ALTER COLUMN price TYPE NUMERIC(12, 2) USING price::numeric(12, 2)")
        op.execute("ALTER TABLE customers ALTER COLUMN total_purchase_value TYPE NUMERIC(12, 2) USING total_purchase_value::numeric(12, 2)")
        op.execute("ALTER TABLE orders ALTER COLUMN total_amount TYPE NUMERIC(12, 2) USING total_amount::numeric(12, 2)")
        op.execute("ALTER TABLE order_items ALTER COLUMN unit_price TYPE NUMERIC(12, 2) USING unit_price::numeric(12, 2)")
        op.execute("ALTER TABLE payments ALTER COLUMN amount TYPE NUMERIC(12, 2) USING amount::numeric(12, 2)")
        op.execute("ALTER TABLE purchase_orders ALTER COLUMN total_cost TYPE NUMERIC(12, 2) USING total_cost::numeric(12, 2)")
        op.execute("ALTER TABLE purchase_order_items ALTER COLUMN unit_cost TYPE NUMERIC(12, 2) USING unit_cost::numeric(12, 2)")


def downgrade() -> None:
    with op.batch_alter_table("orders") as batch_op:
        batch_op.drop_index("ix_orders_idempotency_key")
        batch_op.drop_column("idempotency_key")

    op.drop_table("refresh_tokens")
    op.drop_table("admin_users")
