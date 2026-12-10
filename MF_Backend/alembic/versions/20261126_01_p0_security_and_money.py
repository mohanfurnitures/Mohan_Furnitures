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


def _ensure_money_precision(table: str, column: str) -> None:
    """Set a money column to NUMERIC(12, 2), if the table/column exists."""
    inspector = _inspector()

    if not inspector.has_table(table):
        return

    columns = {
        item["name"]: item
        for item in inspector.get_columns(table)
    }

    if column not in columns:
        return

    existing_type = columns[column]["type"]

    if (
        isinstance(existing_type, sa.Numeric)
        and existing_type.precision == 12
        and existing_type.scale == 2
    ):
        return

    op.alter_column(
        table,
        column,
        existing_type=existing_type,
        type_=sa.Numeric(12, 2),
        postgresql_using=f'"{column}"::numeric(12, 2)',
    )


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
        _ensure_money_precision("products", "price")
        _ensure_money_precision("product_variants", "price")
        _ensure_money_precision("customers", "total_purchase_value")
        _ensure_money_precision("orders", "total_amount")
        _ensure_money_precision("order_items", "unit_price")
        _ensure_money_precision("payments", "amount")
        _ensure_money_precision("purchase_orders", "total_cost")
        _ensure_money_precision("purchase_order_items", "unit_cost")


def downgrade() -> None:
    # Intentionally preserve existing tables, indexes, and application data.
    pass
