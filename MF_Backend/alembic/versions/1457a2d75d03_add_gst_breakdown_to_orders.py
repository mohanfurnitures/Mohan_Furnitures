
"""Add GST breakdown fields to orders."""

from alembic import op
import sqlalchemy as sa


revision = "1457a2d75d03"
down_revision = "70f7f729fbef"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "orders",
        sa.Column("subtotal_amount", sa.Numeric(12, 2), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column("gst_rate", sa.Numeric(5, 2), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column("gst_amount", sa.Numeric(12, 2), nullable=True),
    )

    # Preserve historical orders without retroactively charging GST.
    op.execute(
        "UPDATE orders SET subtotal_amount = total_amount "
        "WHERE subtotal_amount IS NULL"
    )
    op.execute(
        "UPDATE orders SET gst_rate = 0 WHERE gst_rate IS NULL"
    )
    op.execute(
        "UPDATE orders SET gst_amount = 0 WHERE gst_amount IS NULL"
    )


def downgrade():
    op.drop_column("orders", "gst_amount")
    op.drop_column("orders", "gst_rate")
    op.drop_column("orders", "subtotal_amount")
