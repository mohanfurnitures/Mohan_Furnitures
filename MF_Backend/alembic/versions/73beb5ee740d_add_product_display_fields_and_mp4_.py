"""add product display fields and mp4 videos

Revision ID: 73beb5ee740d
Revises: 1457a2d75d03
Create Date: 2026-12-13 18:20:25.469516

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "73beb5ee740d"
down_revision: Union[str, Sequence[str], None] = "1457a2d75d03"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(inspector, table: str, column_name: str) -> bool:
    return column_name in {col["name"] for col in inspector.get_columns(table)}


def _has_index(inspector, table: str, index_name: str) -> bool:
    return index_name in {idx["name"] for idx in inspector.get_indexes(table)}


def upgrade() -> None:
    """Upgrade schema."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("products"):
        raise RuntimeError("Required table is missing: products")

    new_columns = [
        sa.Column("mrp", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("offer_price", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("dimensions", sa.String(), nullable=True),
        sa.Column("material", sa.String(), nullable=True),
        sa.Column("finishes", sa.JSON(), nullable=True),
        sa.Column("specifications", sa.JSON(), nullable=True),
        sa.Column("delivery_timeline", sa.String(), nullable=True),
        sa.Column("stock_quantity", sa.Integer(), nullable=True),
        sa.Column("videos", sa.JSON(), nullable=True),
    ]

    with op.batch_alter_table("products", schema=None) as batch_op:
        for col in new_columns:
            if not _has_column(inspector, "products", col.name):
                batch_op.add_column(col)

    index_name = op.f("ix_products_zoho_item_id")
    if not _has_index(inspector, "products", index_name):
        with op.batch_alter_table("products", schema=None) as batch_op:
            batch_op.create_index(index_name, ["zoho_item_id"], unique=True)


def downgrade() -> None:
    """Downgrade schema."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("products"):
        return

    index_name = op.f("ix_products_zoho_item_id")
    drop_cols = [
        "videos",
        "stock_quantity",
        "delivery_timeline",
        "specifications",
        "finishes",
        "material",
        "dimensions",
        "offer_price",
        "mrp",
    ]

    with op.batch_alter_table("products", schema=None) as batch_op:
        if _has_index(inspector, "products", index_name):
            batch_op.drop_index(index_name)
        for col_name in drop_cols:
            if _has_column(inspector, "products", col_name):
                batch_op.drop_column(col_name)
