"""Add Zoho sync tracking columns and zoho_outbox_events table

Revision ID: 20261123_01
Revises: 91f2c4a8d637
Create Date: 2026-11-23 16:47:00
"""

from alembic import op
import sqlalchemy as sa


revision = "20261123_01"
down_revision = "91f2c4a8d637"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("customers", schema=None) as batch_op:
        batch_op.add_column(sa.Column("zoho_contact_id", sa.String(), nullable=True))
        batch_op.create_index("ix_customers_zoho_contact_id", ["zoho_contact_id"], unique=True)

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.add_column(sa.Column("zoho_invoice_id", sa.String(), nullable=True))
        batch_op.add_column(
            sa.Column(
                "zoho_sync_status",
                sa.String(),
                nullable=False,
                server_default="pending",
            )
        )
        batch_op.add_column(sa.Column("zoho_sync_error", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("zoho_synced_at", sa.DateTime(), nullable=True))
        batch_op.create_index("ix_orders_zoho_invoice_id", ["zoho_invoice_id"], unique=True)
        batch_op.create_index("ix_orders_zoho_sync_status", ["zoho_sync_status"], unique=False)

    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.add_column(sa.Column("zoho_payment_id", sa.String(), nullable=True))
        batch_op.create_index("ix_payments_zoho_payment_id", ["zoho_payment_id"], unique=True)

    with op.batch_alter_table("invoices", schema=None) as batch_op:
        batch_op.add_column(sa.Column("zoho_invoice_id", sa.String(), nullable=True))
        batch_op.create_index("ix_invoices_zoho_invoice_id", ["zoho_invoice_id"], unique=True)

    op.create_table(
        "zoho_outbox_events",
        sa.Column("id", sa.Integer(), primary_key=True, index=True),
        sa.Column("event_type", sa.String(), nullable=False, index=True),
        sa.Column("entity_type", sa.String(), nullable=False, index=True),
        sa.Column("entity_id", sa.Integer(), nullable=False, index=True),
        sa.Column("payload_json", sa.Text(), nullable=False),
        sa.Column("status", sa.String(), nullable=False, server_default="pending", index=True),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="6"),
        sa.Column("next_retry_at", sa.DateTime(), nullable=False, index=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("processed_at", sa.DateTime(), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("zoho_outbox_events")

    with op.batch_alter_table("invoices", schema=None) as batch_op:
        batch_op.drop_index("ix_invoices_zoho_invoice_id")
        batch_op.drop_column("zoho_invoice_id")

    with op.batch_alter_table("payments", schema=None) as batch_op:
        batch_op.drop_index("ix_payments_zoho_payment_id")
        batch_op.drop_column("zoho_payment_id")

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.drop_index("ix_orders_zoho_sync_status")
        batch_op.drop_index("ix_orders_zoho_invoice_id")
        batch_op.drop_column("zoho_synced_at")
        batch_op.drop_column("zoho_sync_error")
        batch_op.drop_column("zoho_sync_status")
        batch_op.drop_column("zoho_invoice_id")

    with op.batch_alter_table("customers", schema=None) as batch_op:
        batch_op.drop_index("ix_customers_zoho_contact_id")
        batch_op.drop_column("zoho_contact_id")
