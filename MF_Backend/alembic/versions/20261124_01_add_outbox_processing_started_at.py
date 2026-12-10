"""Add processing_started_at to zoho_outbox_events safely."""

from alembic import op
import sqlalchemy as sa

revision = "20261124_01"
down_revision = "20261123_01"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())

    if not inspector.has_table("zoho_outbox_events"):
        raise RuntimeError("zoho_outbox_events table does not exist")

    columns = {
        column["name"]
        for column in inspector.get_columns("zoho_outbox_events")
    }

    if "processing_started_at" not in columns:
        op.add_column(
            "zoho_outbox_events",
            sa.Column("processing_started_at", sa.DateTime(), nullable=True),
        )

    indexes = {
        index["name"]
        for index in sa.inspect(op.get_bind()).get_indexes(
            "zoho_outbox_events"
        )
    }

    index_name = "ix_zoho_outbox_events_processing_started_at"

    if index_name not in indexes:
        op.create_index(
            index_name,
            "zoho_outbox_events",
            ["processing_started_at"],
            unique=False,
        )


def downgrade():
    # Preserve pre-existing data and schema objects.
    pass