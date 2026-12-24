import logging
from collections.abc import Sequence

from openai import AsyncOpenAI
from sqlalchemy import select, update

from app.config import get_settings
from app.db import session_scope
from app.models import Chunk, Document

log = logging.getLogger(__name__)

# Chunks are at most 500 tokens, so this caps the input at about 6,000.
SUMMARY_CHUNKS = 12
SUMMARY_TEMPERATURE = 0.2
SUMMARY_MAX_TOKENS = 400
SUMMARY_TIMEOUT_SECONDS = 30.0

SUMMARY_INSTRUCTION = (
    "Summarise the document below in 5 to 8 sentences of plain prose. Cover its "
    "topic, its purpose and its main findings or points. Use only what the text "
    "says. The text is the start of the document and may be cut off, so don't "
    "guess at what comes later."
)


async def generate_summary(chunk_texts: Sequence[str]) -> str | None:
    """Summarise a document from its chunks, given in order.

    Returns None on failure. The summary only improves answers, so callers
    carry on without it.
    """
    if not chunk_texts:
        return None
    settings = get_settings()
    try:
        client = AsyncOpenAI(
            api_key=settings.openai_api_key,
            timeout=SUMMARY_TIMEOUT_SECONDS,
            max_retries=1,
        )
        resp = await client.chat.completions.create(
            model=settings.chat_model,
            messages=[
                {"role": "system", "content": SUMMARY_INSTRUCTION},
                {"role": "user", "content": "\n\n".join(chunk_texts[:SUMMARY_CHUNKS])},
            ],
            temperature=SUMMARY_TEMPERATURE,
            max_tokens=SUMMARY_MAX_TOKENS,
        )
        return (resp.choices[0].message.content or "").strip() or None
    except Exception:
        log.exception("summary generation failed")
        return None


async def ensure_summary(document_id: int) -> str | None:
    """Return the document's summary, generating and saving it if it has none."""
    async with session_scope() as session:
        summary = await session.scalar(select(Document.summary).where(Document.id == document_id))
        if summary:
            return summary
        texts = (
            await session.scalars(
                select(Chunk.content)
                .where(Chunk.document_id == document_id)
                .order_by(Chunk.chunk_index)
                .limit(SUMMARY_CHUNKS)
            )
        ).all()

    summary = await generate_summary(texts)
    if summary:
        async with session_scope() as session:
            await session.execute(
                update(Document).where(Document.id == document_id).values(summary=summary)
            )
    return summary
