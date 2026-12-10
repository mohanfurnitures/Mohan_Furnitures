"""Add processing_started_at to zoho_outbox_events

Revision ID: 20261124_01
Revises: 20261123_01
Create Date: 2026-11-24 14:15:00
"""

from alembic import op
import sqlalchemy as sa


revision = "20261124_01"
down_revision = "20261123_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("zoho_outbox_events", schema=None) as batch_op:
        batch_op.add_column(sa.Column("processing_started_at", sa.DateTime(), nullable=True))
        batch_op.create_index(
            "ix_zoho_outbox_events_processing_started_at",
            ["processing_started_at"],
            unique=False,
        )


def downgrade() -> None:
    with op.batch_alter_table("zoho_outbox_events", schema=None) as batch_op:
        batch_op.drop_index("ix_zoho_outbox_events_processing_started_at")
        batch_op.drop_column("processing_started_at")
