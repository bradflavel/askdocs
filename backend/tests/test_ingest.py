from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from app.documents import ingest, summary


@pytest.fixture
def pipeline(monkeypatch):
    """Ingestion of a 250-chunk (three-batch) document, with no DB or OpenAI."""
    session = AsyncMock()
    session.add_all = Mock(side_effect=lambda chunks: session.added.extend(chunks))
    session.added = []

    @asynccontextmanager
    async def fake_scope():
        yield session

    pieces = [
        SimpleNamespace(content=str(i), page_start=1, page_end=1, char_start=0, char_end=1)
        for i in range(250)
    ]
    mocks = SimpleNamespace(
        session=session,
        exists=AsyncMock(return_value=True),
        embed=AsyncMock(side_effect=lambda texts: [[float(t)] for t in texts]),
        set_failed=AsyncMock(),
        parse=Mock(return_value=[(1, "text")]),
        summary=AsyncMock(return_value="A summary."),
    )
    monkeypatch.setattr(ingest, "session_scope", fake_scope)
    monkeypatch.setattr(ingest, "parse_document", mocks.parse)
    monkeypatch.setattr(ingest, "token_aware_split", lambda *args: pieces)
    monkeypatch.setattr(ingest, "_document_exists", mocks.exists)
    monkeypatch.setattr(ingest, "embed_all", mocks.embed)
    monkeypatch.setattr(ingest, "_set_failed", mocks.set_failed)
    monkeypatch.setattr(ingest, "generate_summary", mocks.summary)
    return mocks


def final_values(pipeline) -> dict:
    """Column values set by the last UPDATE of the document."""
    return pipeline.session.execute.await_args.args[0].compile().params


async def test_all_batches_are_embedded_in_order(pipeline):
    await ingest.process_document(1, "doc.pdf")
    assert pipeline.embed.await_count == 3
    assert [c.embedding for c in pipeline.session.added] == [[float(i)] for i in range(250)]
    pipeline.set_failed.assert_not_awaited()


async def test_deleted_before_embedding_makes_no_calls(pipeline):
    pipeline.exists.return_value = False
    await ingest.process_document(1, "doc.pdf")
    pipeline.embed.assert_not_awaited()
    pipeline.set_failed.assert_not_awaited()


async def test_deleted_between_batches_stops_embedding(pipeline):
    pipeline.exists.side_effect = [True, False]
    await ingest.process_document(1, "doc.pdf")
    assert pipeline.embed.await_count == 1
    assert pipeline.session.added == []


async def test_real_failure_is_still_recorded(pipeline):
    pipeline.parse.side_effect = RuntimeError("boom")
    await ingest.process_document(1, "doc.pdf")
    pipeline.set_failed.assert_awaited_once()


async def test_summary_is_saved(pipeline):
    await ingest.process_document(1, "doc.pdf")
    assert final_values(pipeline)["status"] == "ready"
    assert final_values(pipeline)["summary"] == "A summary."


async def test_ingestion_succeeds_when_summary_fails(pipeline, monkeypatch):
    client = Mock()
    client.chat.completions.create = AsyncMock(side_effect=RuntimeError("OpenAI is down"))
    monkeypatch.setattr(summary, "AsyncOpenAI", Mock(return_value=client))
    monkeypatch.setattr(ingest, "generate_summary", summary.generate_summary)

    await ingest.process_document(1, "doc.pdf")

    client.chat.completions.create.assert_awaited_once()
    assert len(pipeline.session.added) == 250
    assert final_values(pipeline)["status"] == "ready"
    assert final_values(pipeline)["summary"] is None
    pipeline.set_failed.assert_not_awaited()


async def test_deleted_after_embedding_skips_the_summary(pipeline):
    pipeline.exists.side_effect = [True, True, True, False]
    await ingest.process_document(1, "doc.pdf")
    pipeline.summary.assert_not_awaited()
    assert pipeline.session.added == []
