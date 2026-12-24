from dataclasses import dataclass

SYSTEM_INSTRUCTION = (
    "You are a research assistant. Answer the user's question using ONLY "
    "the information in the CONTEXT below. Cite sources inline using the "
    "format [chunk:ID] after each claim, where ID is one of the chunk ids "
    "shown. If the context does not contain the answer, reply exactly:\n"
    '"I don\'t know based on the provided documents."\n'
    "Do not invent facts, page numbers, or citations."
)

# Added only when the document has a summary.
OVERVIEW_INSTRUCTION = (
    "The CONTEXT starts with a DOCUMENT OVERVIEW, which is a generated summary "
    "of the start of the document. Use it to answer broad questions, such as "
    "what the document is about, its purpose or its main findings. For specific "
    "facts, rely on the chunks. The overview has no chunk id, so never cite it: "
    "leave a claim that rests only on the overview uncited, and add [chunk:ID] "
    "only where that chunk supports the claim. Say you don't know only if "
    "neither the overview nor the chunks answer the question."
)


@dataclass
class ContextChunk:
    id: int
    content: str
    page_start: int
    page_end: int


def format_context(chunks: list[ContextChunk]) -> str:
    lines: list[str] = []
    for c in chunks:
        lines.append(f"[chunk:{c.id}] (pages {c.page_start}-{c.page_end})")
        lines.append(c.content)
        lines.append("")
    return "\n".join(lines).rstrip()


def build_messages(
    chunks: list[ContextChunk],
    history: list[dict],
    question: str,
    summary: str | None = None,
) -> list[dict]:
    """Build the OpenAI chat.completions messages list.

    System message carries both the instruction and the context block so the
    model treats retrieved passages as grounding, not prior turns. History is
    passed as real user/assistant turns; the new question is the final user turn.
    """
    instruction = SYSTEM_INSTRUCTION
    context_block = format_context(chunks)
    if summary:
        instruction = f"{instruction}\n{OVERVIEW_INSTRUCTION}"
        context_block = f"DOCUMENT OVERVIEW:\n{summary}\n\n{context_block}"
    return [
        {
            "role": "system",
            "content": f"{instruction}\n\nCONTEXT:\n{context_block}",
        },
        *history,
        {"role": "user", "content": question},
    ]
