from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from app.chat import routes
from app.chat.prompt import ContextChunk, build_messages

CHUNKS = [ContextChunk(id=7, content="We evaluate on SQuAD.", page_start=4, page_end=4)]


def test_summary_is_in_the_prompt_when_present():
    system = build_messages(CHUNKS, [], "What is this about?", "A paper on BERT.")[0]["content"]
    assert "DOCUMENT OVERVIEW:\nA paper on BERT.\n\n[chunk:7]" in system
    assert routes._parse_citations(system.split("CONTEXT:")[-1], {7}) == [7]


def test_prompt_has_no_overview_without_a_summary():
    system = build_messages(CHUNKS, [], "What is this about?")[0]["content"]
    assert "OVERVIEW" not in system
    assert "[chunk:7]" in system


async def test_chat_uses_the_summary_and_saves_retrieval_metadata(monkeypatch):
    chunks = [SimpleNamespace(id=i, content=f"c{i}", page_start=1, page_end=1) for i in (7, 8, 9)]
    results = [[], chunks]  # history, then the context chunks

    def execute(*args):
        rows = results.pop(0) if results else []
        return Mock(scalars=Mock(return_value=Mock(all=Mock(return_value=rows))))

    session = AsyncMock()
    session.execute.side_effect = execute
    session.add = Mock()

    @asynccontextmanager
    async def fake_scope():
        yield session

    async def answer():
        for text in ("It covers BERT ", "[chunk:8]."):
            yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=text))])

    client = Mock()
    client.chat.completions.create = AsyncMock(return_value=answer())
    conversation = SimpleNamespace(document_id=3)
    monkeypatch.setattr(routes, "load_owned_conversation", AsyncMock(return_value=conversation))
    monkeypatch.setattr(routes, "session_scope", fake_scope)
    monkeypatch.setattr(routes, "embed_all", AsyncMock(return_value=[[0.0]]))
    monkeypatch.setattr(routes, "ensure_summary", AsyncMock(return_value="A paper on BERT."))
    monkeypatch.setattr(routes, "search_vector", AsyncMock(return_value=[7, 8]))
    monkeypatch.setattr(routes, "search_bm25", AsyncMock(return_value=[8, 9]))
    monkeypatch.setattr(routes, "AsyncOpenAI", Mock(return_value=client))

    body = routes.ChatRequest(conversation_id=1, question="What is this about?")
    response = await routes.chat(body, SimpleNamespace(id=1), session)
    frames = [frame async for frame in response.body_iterator]
    assert frames[-1].startswith("event: done")

    sent = client.chat.completions.create.await_args.kwargs["messages"]
    assert "A paper on BERT." in sent[0]["content"]

    question, reply = (call.args[0] for call in session.add.call_args_list)
    assert question.retrieved_chunks is None
    assert reply.cited_chunk_ids == [8]
    assert reply.retrieved_chunks == [
        {"chunk_id": 8, "vector_rank": 2, "bm25_rank": 1, "rrf_score": 1 / 62 + 1 / 61},
        {"chunk_id": 7, "vector_rank": 1, "bm25_rank": None, "rrf_score": 1 / 61},
        {"chunk_id": 9, "vector_rank": None, "bm25_rank": 2, "rrf_score": 1 / 62},
    ]
