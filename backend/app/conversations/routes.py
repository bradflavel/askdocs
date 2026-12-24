from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.deps import CurrentUser
from app.conversations.schemas import (
    ConversationOut,
    CreateConversationRequest,
    MessageOut,
    RenameConversationRequest,
    RetrievedChunkOut,
)
from app.db import get_session
from app.models import Chunk, Conversation, Document, Message

router = APIRouter(prefix="/conversations", tags=["conversations"])

SNIPPET_LENGTH = 200


async def load_owned_conversation(
    session: AsyncSession, conversation_id: int, user_id: int
) -> Conversation:
    """404 if the conversation doesn't exist or its document isn't owned by user_id."""
    result = await session.execute(
        select(Conversation)
        .join(Document, Conversation.document_id == Document.id)
        .where(Conversation.id == conversation_id, Document.user_id == user_id)
    )
    conv = result.scalar_one_or_none()
    if not conv:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="conversation not found")
    return conv


def _conversation_out(conv: Conversation, document_filename: str) -> ConversationOut:
    return ConversationOut(
        id=conv.id,
        document_id=conv.document_id,
        document_filename=document_filename,
        title=conv.title,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
    )


@router.post("", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def create_conversation(
    body: CreateConversationRequest,
    user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ConversationOut:
    doc = await session.get(Document, body.document_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="document not found")
    title = body.title or doc.filename
    conv = Conversation(document_id=doc.id, title=title)
    session.add(conv)
    await session.commit()
    await session.refresh(conv)
    return _conversation_out(conv, doc.filename)


@router.get("", response_model=list[ConversationOut])
async def list_conversations(
    user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> list[ConversationOut]:
    result = await session.execute(
        select(Conversation, Document.filename)
        .join(Document, Conversation.document_id == Document.id)
        .where(Document.user_id == user.id)
        .order_by(Conversation.updated_at.desc())
    )
    return [_conversation_out(conv, filename) for conv, filename in result]


@router.get("/{conversation_id}/messages", response_model=list[MessageOut])
async def get_messages(
    conversation_id: int,
    user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> list[MessageOut]:
    await load_owned_conversation(session, conversation_id, user.id)
    result = await session.execute(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.asc(), Message.id.asc())
    )
    messages = result.scalars().all()

    # Only ranks and scores are stored with the message, so look up the pages
    # and text of the chunks they refer to.
    chunk_ids = {r["chunk_id"] for m in messages for r in m.retrieved_chunks or []}
    chunks = {}
    if chunk_ids:
        rows = await session.execute(
            select(
                Chunk.id,
                Chunk.page_start,
                Chunk.page_end,
                func.left(Chunk.content, SNIPPET_LENGTH).label("snippet"),
            ).where(Chunk.id.in_(chunk_ids))
        )
        chunks = {row.id: row for row in rows}

    return [
        MessageOut(
            id=m.id,
            role=m.role,
            content=m.content,
            cited_chunk_ids=m.cited_chunk_ids,
            retrieved_chunks=m.retrieved_chunks
            and [
                RetrievedChunkOut(
                    **r,
                    page_start=c.page_start,
                    page_end=c.page_end,
                    snippet=c.snippet,
                )
                for r in m.retrieved_chunks
                if (c := chunks.get(r["chunk_id"]))
            ],
            created_at=m.created_at,
        )
        for m in messages
    ]


@router.patch("/{conversation_id}", response_model=ConversationOut)
async def rename_conversation(
    conversation_id: int,
    body: RenameConversationRequest,
    user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ConversationOut:
    conv = await load_owned_conversation(session, conversation_id, user.id)
    title = body.title.strip()
    if not title:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="title cannot be empty")
    conv.title = title
    conv.updated_at = func.now()
    await session.commit()
    await session.refresh(conv)
    filename = await session.scalar(
        select(Document.filename).where(Document.id == conv.document_id)
    )
    return _conversation_out(conv, filename)


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: int,
    user: CurrentUser,
    session: Annotated[AsyncSession, Depends(get_session)],
) -> None:
    conv = await load_owned_conversation(session, conversation_id, user.id)
    await session.delete(conv)
    await session.commit()
    return None
