
"""Add Zoho sync tracking fields and outbox table safely."""

from alembic import op
import sqlalchemy as sa

revision = "20261123_01"
down_revision = "91f2c4a8d637"
branch_labels = None
depends_on = None


def _inspector():
    return sa.inspect(op.get_bind())


def _add_column(table, column):
    inspector = _inspector()
    if not inspector.has_table(table):
        raise RuntimeError(f"Required table missing: {table}")

    existing = {c["name"] for c in inspector.get_columns(table)}
    if column.name not in existing:
        op.add_column(table, column)


def _add_index(table, name, columns, unique=False):
    existing = {i["name"] for i in _inspector().get_indexes(table)}
    if name not in existing:
        op.create_index(name, table, columns, unique=unique)


def upgrade():
    # Customers
    _add_column(
        "customers",
        sa.Column("zoho_contact_id", sa.String(), nullable=True),
    )
    _add_index(
        "customers",
        "ix_customers_zoho_contact_id",
        ["zoho_contact_id"],
        unique=True,
    )

    # Orders
    _add_column(
        "orders",
        sa.Column("zoho_invoice_id", sa.String(), nullable=True),
    )
    _add_column(
        "orders",
        sa.Column(
            "zoho_sync_status",
            sa.String(),
            nullable=False,
            server_default="pending",
        ),
    )
    _add_column(
        "orders",
        sa.Column("zoho_sync_error", sa.Text(), nullable=True),
    )
    _add_column(
        "orders",
        sa.Column("zoho_synced_at", sa.DateTime(), nullable=True),
    )

    _add_index(
        "orders", "ix_orders_zoho_invoice_id",
        ["zoho_invoice_id"], unique=True,
    )
    _add_index(
        "orders", "ix_orders_zoho_sync_status",
        ["zoho_sync_status"],
    )

    # Payments
    _add_column(
        "payments",
        sa.Column("zoho_payment_id", sa.String(), nullable=True),
    )
    _add_index(
        "payments", "ix_payments_zoho_payment_id",
        ["zoho_payment_id"], unique=True,
    )

    # Invoices
    _add_column(
        "invoices",
        sa.Column("zoho_invoice_id", sa.String(), nullable=True),
    )
    _add_index(
        "invoices", "ix_invoices_zoho_invoice_id",
        ["zoho_invoice_id"], unique=True,
    )

    # Zoho outbox: create only if it does not already exist.
    if not _inspector().has_table("zoho_outbox_events"):
        op.create_table(
            "zoho_outbox_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("event_type", sa.String(), nullable=False),
            sa.Column("entity_type", sa.String(), nullable=False),
            sa.Column("entity_id", sa.Integer(), nullable=False),
            sa.Column("payload_json", sa.Text(), nullable=False),
            sa.Column(
                "status", sa.String(),
                nullable=False, server_default="pending",
            ),
            sa.Column(
                "attempts", sa.Integer(),
                nullable=False, server_default="0",
            ),
            sa.Column(
                "max_attempts", sa.Integer(),
                nullable=False, server_default="6",
            ),
            sa.Column("next_retry_at", sa.DateTime(), nullable=False),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("processed_at", sa.DateTime(), nullable=True),
        )

    # Ensure expected outbox indexes exist.
    for column in [
        "id",
        "event_type",
        "entity_type",
        "entity_id",
        "status",
        "next_retry_at",
    ]:
        _add_index(
            "zoho_outbox_events",
            f"ix_zoho_outbox_events_{column}",
            [column],
        )


def downgrade():
    # Deliberately preserve existing data and objects.
    # This migration may have encountered objects created before Alembic.
    pass
