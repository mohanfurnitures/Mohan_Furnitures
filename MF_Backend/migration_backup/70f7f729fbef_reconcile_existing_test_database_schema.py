"""reconcile existing test database schema

Revision ID: 70f7f729fbef
Revises: 20261126_01
Create Date: 2026-12-08 17:31:14.306921

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '70f7f729fbef'
down_revision: Union[str, Sequence[str], None] = '20261126_01'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
