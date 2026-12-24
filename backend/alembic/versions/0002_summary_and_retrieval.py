"""document summary and per-message retrieval metadata

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-24

"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE documents ADD COLUMN summary TEXT")
    op.execute("ALTER TABLE messages ADD COLUMN retrieved_chunks JSONB")


def downgrade() -> None:
    op.execute("ALTER TABLE messages DROP COLUMN retrieved_chunks")
    op.execute("ALTER TABLE documents DROP COLUMN summary")
