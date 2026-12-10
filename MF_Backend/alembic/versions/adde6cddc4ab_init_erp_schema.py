"""init_erp_schema

Revision ID: adde6cddc4ab
Revises: 
Create Date: 2026-11-18 14:32:31.039363

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'adde6cddc4ab'
down_revision: Union[str, Sequence[str], None] = 'acbd6e71ac56'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
