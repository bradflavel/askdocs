from datetime import datetime

from pydantic import BaseModel, Field


class ConversationOut(BaseModel):
    id: int
    document_id: int
    document_filename: str
    title: str | None
    created_at: datetime
    updated_at: datetime


class CreateConversationRequest(BaseModel):
    document_id: int
    title: str | None = Field(default=None, max_length=200)


class RenameConversationRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class RetrievedChunkOut(BaseModel):
    chunk_id: int
    vector_rank: int | None
    bm25_rank: int | None
    rrf_score: float
    page_start: int | None
    page_end: int | None
    snippet: str


class MessageOut(BaseModel):
    id: int
    role: str
    content: str
    cited_chunk_ids: list[int]
    retrieved_chunks: list[RetrievedChunkOut] | None
    created_at: datetime
