"""Reconcile existing test database schema.

Revision ID: 70f7f729fbef
Revises: 20261126_01
"""

from alembic import op
import sqlalchemy as sa

revision = "70f7f729fbef"
down_revision = "20261126_01"
branch_labels = None
depends_on = None


def add_column_if_missing(table, column):
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table(table):
        raise RuntimeError(f"Required table is missing: {table}")

    existing = {c["name"] for c in inspector.get_columns(table)}
    if column.name not in existing:
        op.add_column(table, column)


def add_index_if_missing(table, name, columns, unique=False):
    inspector = sa.inspect(op.get_bind())
    existing = {i["name"] for i in inspector.get_indexes(table)}

    if name not in existing:
        op.create_index(name, table, columns, unique=unique)


def upgrade():
    # Orders
    add_column_if_missing(
        "orders", sa.Column("idempotency_key", sa.String(), nullable=True)
    )
    add_column_if_missing(
        "orders", sa.Column("zoho_invoice_id", sa.String(), nullable=True)
    )
    add_column_if_missing(
        "orders",
        sa.Column(
            "zoho_sync_status",
            sa.String(),
            nullable=False,
            server_default="pending",
        ),
    )
    add_column_if_missing(
        "orders", sa.Column("zoho_sync_error", sa.Text(), nullable=True)
    )
    add_column_if_missing(
        "orders", sa.Column("zoho_synced_at", sa.DateTime(), nullable=True)
    )

    add_index_if_missing(
        "orders", "ix_orders_idempotency_key", ["idempotency_key"], unique=True
    )
    add_index_if_missing(
        "orders", "ix_orders_zoho_invoice_id", ["zoho_invoice_id"], unique=True
    )
    add_index_if_missing(
        "orders", "ix_orders_zoho_sync_status", ["zoho_sync_status"]
    )

    # Customers
    add_column_if_missing(
        "customers", sa.Column("zoho_contact_id", sa.String(), nullable=True)
    )
    add_index_if_missing(
        "customers", "ix_customers_zoho_contact_id", ["zoho_contact_id"], unique=True
    )

    # Payments
    add_column_if_missing(
        "payments", sa.Column("zoho_payment_id", sa.String(), nullable=True)
    )
    add_index_if_missing(
        "payments", "ix_payments_zoho_payment_id", ["zoho_payment_id"], unique=True
    )

    # Invoices
    add_column_if_missing(
        "invoices", sa.Column("zoho_invoice_id", sa.String(), nullable=True)
    )
    add_index_if_missing(
        "invoices", "ix_invoices_zoho_invoice_id", ["zoho_invoice_id"], unique=True
    )


def downgrade():
    raise RuntimeError(
        "This reconciliation migration is intentionally irreversible."
    )