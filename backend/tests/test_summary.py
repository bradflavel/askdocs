from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from app.documents import summary


@pytest.fixture
def openai(monkeypatch):
    """Fake OpenAI chat completion call that returns a summary."""
    create = AsyncMock(
        return_value=SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=" A summary. "))]
        )
    )
    client = Mock()
    client.chat.completions.create = create
    monkeypatch.setattr(summary, "AsyncOpenAI", Mock(return_value=client))
    return create


@pytest.fixture
def session(monkeypatch):
    session = AsyncMock()
    session.scalars.return_value = Mock(all=Mock(return_value=["First chunk."]))

    @asynccontextmanager
    async def fake_scope():
        yield session

    monkeypatch.setattr(summary, "session_scope", fake_scope)
    return session


async def test_input_is_capped_to_the_start_of_the_document(openai):
    texts = [f"chunk-{i}" for i in range(50)]
    assert await summary.generate_summary(texts) == "A summary."
    sent = openai.await_args.kwargs["messages"][-1]["content"]
    assert sent.split() == texts[: summary.SUMMARY_CHUNKS]


async def test_existing_summary_is_reused(openai, session):
    session.scalar.return_value = "Saved summary."
    assert await summary.ensure_summary(1) == "Saved summary."
    openai.assert_not_awaited()


async def test_missing_summary_is_generated_and_saved(openai, session):
    session.scalar.return_value = None
    assert await summary.ensure_summary(1) == "A summary."
    assert session.execute.await_args.args[0].compile().params["summary"] == "A summary."


async def test_failed_summary_is_not_saved(openai, session):
    session.scalar.return_value = None
    openai.side_effect = RuntimeError("OpenAI is down")
    assert await summary.ensure_summary(1) is None
    session.execute.assert_not_awaited()
