
"""P0 security tables, order idempotency, and numeric money fields.

Revision ID: 20261126_01
Revises: 20261124_01
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261126_01"
down_revision: Union[str, Sequence[str], None] = "20261124_01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _inspector():
    return sa.inspect(op.get_bind())


def _ensure_index(table, name, columns, unique=False):
    inspector = _inspector()

    if not inspector.has_table(table):
        raise RuntimeError(f"Required table '{table}' does not exist")

    existing = {
        index["name"]
        for index in inspector.get_indexes(table)
    }

    if name not in existing:
        op.create_index(
            name,
            table,
            columns,
            unique=unique,
        )


def _ensure_column(table, column):
    inspector = _inspector()

    if not inspector.has_table(table):
        raise RuntimeError(f"Required table '{table}' does not exist")

    existing = {
        item["name"]
        for item in inspector.get_columns(table)
    }

    if column.name not in existing:
        op.add_column(table, column)


def upgrade() -> None:
    bind = op.get_bind()
    dialect = bind.dialect.name

    # Create admin_users only when it does not already exist.
    if not _inspector().has_table("admin_users"):
        op.create_table(
            "admin_users",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("username", sa.String(), nullable=False),
            sa.Column("email", sa.String(), nullable=True),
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

    # Ensure admin_users indexes exist.
    _ensure_index("admin_users", "ix_admin_users_id", ["id"])
    _ensure_index("admin_users", "ix_admin_users_username", ["username"], unique=True)
    _ensure_index("admin_users", "ix_admin_users_email", ["email"], unique=True)

    # Create refresh_tokens only when it does not already exist.
    if not _inspector().has_table("refresh_tokens"):
        op.create_table(
            "refresh_tokens",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "admin_user_id",
                sa.Integer(),
                sa.ForeignKey("admin_users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("family_id", sa.String(), nullable=False),
            sa.Column("token_hash", sa.String(), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("revoked_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )

    # Ensure refresh_tokens indexes exist.
    _ensure_index("refresh_tokens", "ix_refresh_tokens_id", ["id"])
    _ensure_index("refresh_tokens", "ix_refresh_tokens_family_id", ["family_id"])
    _ensure_index("refresh_tokens", "ix_refresh_tokens_token_hash", ["token_hash"], unique=True)
    # Add order idempotency only when missing.
    _ensure_column(
        "orders",
        sa.Column("idempotency_key", sa.String(), nullable=True),
    )

    _ensure_index(
        "orders",
        "ix_orders_idempotency_key",
        ["idempotency_key"],
        unique=True,
    )

    # PostgreSQL-only money precision updates.
    if dialect == "postgresql":
        op.execute(
            "ALTER TABLE products ALTER COLUMN price "
            "TYPE NUMERIC(12, 2) USING price::numeric(12, 2)"
        )
        op.execute(
            "ALTER TABLE product_variants ALTER COLUMN price "
            "TYPE NUMERIC(12, 2) USING price::numeric(12, 2)"
        )
        op.execute(
            "ALTER TABLE customers ALTER COLUMN total_purchase_value "
            "TYPE NUMERIC(12, 2) USING total_purchase_value::numeric(12, 2)"
        )
        op.execute(
            "ALTER TABLE orders ALTER COLUMN total_amount "
            "TYPE NUMERIC(12, 2) USING total_amount::numeric(12, 2)"
        )
        op.execute(
            "ALTER TABLE order_items ALTER COLUMN unit_price "
            "TYPE NUMERIC(12, 2) USING unit_price::numeric(12, 2)"
        )
        op.execute(
            "ALTER TABLE payments ALTER COLUMN amount "
            "TYPE NUMERIC(12, 2) USING amount::numeric(12, 2)"
        )
        op.execute(
            "ALTER TABLE purchase_orders ALTER COLUMN total_cost "
            "TYPE NUMERIC(12, 2) USING total_cost::numeric(12, 2)"
        )
        op.execute(
            "ALTER TABLE purchase_order_items ALTER COLUMN unit_cost "
            "TYPE NUMERIC(12, 2) USING unit_cost::numeric(12, 2)"
        )


def downgrade() -> None:
    # Intentionally preserve existing tables, indexes, and application data.
    pass
