# AskDocs

Ask grounded questions about your PDFs. Streamed answers with inline citations linking back to the exact source passage.

**Live demo:** [askdocs-sooty.vercel.app](https://askdocs-sooty.vercel.app)

![AskDocs answering questions about the BERT paper, with the cited PDF page open in the source panel](frontend/public/screenshot.png)


https://github.com/user-attachments/assets/0d247dfb-efeb-4b2e-a92f-059e64ba93ff

---

## What it does

Upload a PDF or DOCX, then chat with it. Every answer:

- **Stays grounded.** The model is told to use only the retrieved chunks and a generated summary of the document, so it can answer broad questions as well as specific ones. If neither contains the answer, it says it doesn't know instead of guessing.
- **Cites sources inline.** Specific claims carry a `[chunk:N]` citation rendered as a clickable pill that opens the source passage in a side panel. Claims that rest only on the summary aren't cited, because the summary isn't a passage you can open.
- **Streams.** Tokens appear in real time over Server-Sent Events.

The retrieval combines vector similarity (semantic) with BM25 (exact-term) using Reciprocal Rank Fusion, measured against an evaluation harness that scores recall@5, MRR, and answer faithfulness with numbers.

---

## Highlights

- **Hybrid retrieval, measured.** Adding BM25 + RRF on top of vector search lifted MRR from 0.65 → 0.72 (about +10%) on the [BERT-paper benchmark](eval/results/milestones/2026-04-24-baseline.md). Recall@5 was 0.92 in both modes, and faithfulness dipped from 0.84 to 0.80. That's 25 questions in a single run, so the faithfulness drop is one answer. Per-question results are in the linked file.
- **Broad questions.** Retrieval only finds passages that match the question, so "What is this about?" used to get "I don't know". Each document now gets a short summary at ingestion, written from its first 12 chunks, and it goes into every prompt alongside the retrieved passages.
- **Passages used.** Each answer has a collapsed list of the passages the model was given, with the vector rank, BM25 rank and fused RRF score of each. Clicking one opens it in the source panel.
- **Validated citations.** Models occasionally hallucinate `[chunk:999]` IDs that don't exist; the server filters every citation against the actual retrieved set before persisting it, so clickable pills only ever link to real chunks.
- **Single Postgres backing store.** `pgvector` for embeddings and `tsvector` (`GIN` index) for BM25, both in the same database. No separate vector store.
- **AST-level citation pills.** A small remark plugin rewrites `[chunk:N]` tokens into MDAST link nodes *before* react-markdown renders, so a citation-shaped string inside a code fence stays as code.
- **Repeatable eval harness.** `eval/run.py` ingests a fixture PDF, runs both vector-only and hybrid retrieval, scores with recall@5, MRR, and an LLM-as-judge faithfulness metric, and writes a markdown comparison table.

---

## Architecture

```mermaid
flowchart LR
    Web["Next.js 15 frontend<br/>Vercel"]
    API["FastAPI backend<br/>Railway"]
    DB[("Postgres + pgvector<br/>Railway")]
    OAI["OpenAI API"]

    Web -- "HTTPS" --> API
    API -- "SSE" --> Web
    API <--> DB
    API <--> OAI
```

Two services, one database. The backend handles auth, ingestion (parse → chunk → embed → summarise → insert), retrieval (vector + BM25 → RRF), and streaming generation. The frontend is a three-panel chat UI: conversations sidebar, transcript with streamed assistant bubbles, source panel for clicked citations.

---

## Tech stack

| Layer | What |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind 3 |
| Backend | FastAPI, async SQLAlchemy 2, Alembic |
| Database | Postgres 16 with `pgvector` + `tsvector` |
| Models | OpenAI `text-embedding-3-small` (retrieval), `gpt-4o-mini` (answers, document summaries, LLM judge) |
| Parsing | `pypdf` for PDFs, `python-docx` for DOCX. `unstructured` is a fallback for when `pypdf` finds no text, or more than 30% of pages are empty and there's little text overall. It isn't installed in the prod image |
| Auth | JWT bearer tokens, bcrypt passwords |
| Deploy | Vercel (frontend), Railway (backend + Postgres) |
| CI | GitHub Actions. Backend: ruff check + format, migrations against Postgres, full pytest suite. Frontend: tsc + next build |

---

## Local development

Requires Docker Desktop and an OpenAI API key.

```bash
# 1. Create .env at the repo root
cat > .env <<EOF
OPENAI_API_KEY=sk-...your-key...
JWT_SECRET=$(openssl rand -base64 48)
EOF

# 2. Start the stack
docker compose up --build

# 3. Open the app
#    Frontend: http://localhost:3000
#    API docs: http://localhost:8000/docs
```

First build takes ~5 minutes (the dev image installs `unstructured` and its transitive dep tree). Subsequent starts are seconds.

### Run the eval harness

```bash
docker compose exec api python /eval/run.py --mode both --label baseline
```

Writes `eval/results/milestones/{date}-baseline.md` comparing vector vs hybrid retrieval against the BERT-paper fixture. Costs about $0.03 per full run in OpenAI fees.

### Run the test suite

The `api` image doesn't include pytest, so run the tests from a virtualenv (Python 3.11+):

```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
pytest
```

The unit tests need neither a database nor an OpenAI key. The integration smoke test (`tests/test_smoke.py`) needs both, and skips when `OPENAI_API_KEY` isn't set in the environment. To include it (it makes real OpenAI calls):

```bash
docker compose up -d postgres
alembic upgrade head
OPENAI_API_KEY=sk-...your-key... pytest
```

---

## Deployment

### Frontend (Vercel)

1. Import the repo into Vercel.
2. Set the project root to `frontend/`.
3. Add env var: `NEXT_PUBLIC_API_URL=https://your-railway-api.up.railway.app`.
4. Deploy.

### Backend + Postgres (Railway)

1. Create a Railway project.
2. Add a Postgres service. Railway's image already supports `CREATE EXTENSION vector;` which the initial migration runs on first startup.
3. Add a service from the repo, pointed at `backend/Dockerfile`, with **build target `prod`**. The prod stage skips the `unstructured` install (saves ~400MB). Without it, the app keeps whatever text `pypdf` found, and a PDF with no text at all fails with a clear error message.
4. Attach a persistent volume mounted at `/storage` so uploaded files survive redeploys. Without this, files are lost on every deploy.
5. Set env vars on the API service:
   - `DATABASE_URL`: paste the connection string from the Postgres service (use the `postgresql+asyncpg://` form)
   - `JWT_SECRET`: `openssl rand -base64 48`
   - `OPENAI_API_KEY`
   - `STORAGE_DIR=/storage`
   - `CORS_ORIGINS=["https://your-vercel-app.vercel.app"]`

### CI

Two workflows under `.github/workflows/`, one for changes in `backend/` and one for `frontend/`. The backend integration job needs an `OPENAI_API_KEY` repository secret to run the smoke test; without it the test self-skips and the workflow still passes (so fork PRs aren't blocked by missing secrets).

---

## Repo structure

```text
askdocs/
├── backend/                 FastAPI app
│   ├── app/
│   │   ├── auth/            register, login, JWT
│   │   ├── documents/       upload, parse, chunk, summarise, ingest pipeline
│   │   ├── retrieval/       embed, vector search, BM25, RRF fusion
│   │   ├── chunks/          single-chunk fetch for the citation panel
│   │   ├── conversations/   CRUD
│   │   ├── chat/            SSE chat endpoint, prompt builder
│   │   └── models.py        SQLAlchemy schema
│   ├── alembic/             migrations
│   ├── tests/               unit tests (parsing, ingestion, summaries, chat) + integration smoke test
│   └── Dockerfile           multi-stage (dev + prod targets)
├── frontend/                Next.js app
│   ├── app/                 routes (App Router)
│   ├── components/          CitationPill, PassagesUsed, SourcePanel, UploadZone, ...
│   └── lib/                 API client, SSE parser, citation remark plugin
├── eval/                    evaluation harness
│   ├── run.py               vector vs hybrid comparison runner
│   ├── dataset.yaml         25 BERT-paper question/gold-evidence pairs
│   ├── fixtures/paper.pdf   committed fixture for reproducibility
│   └── results/milestones/  committed eval runs
├── docs/                    plan, decisions log, architecture, API and pipeline notes
├── docker-compose.yml       dev stack: postgres + api + web
└── .github/workflows/       backend + frontend CI
```

---

## Notable decisions

- **Hybrid over vector-only.** Vector retrieval misses on exact-term queries — numbers, codes, named entities — and BM25 catches them. RRF combines the two without needing to calibrate score scales. Vector cosine distances and BM25 `ts_rank` values aren't directly comparable, so blended-weight scoring would be fragile.
- **Citation rewrite at the AST level.** Using a `components.text` override in react-markdown would also match citation-shaped strings inside code fences; a remark plugin walking text nodes via `mdast-util-find-and-replace` skips `code` and `inlineCode` by default.
- **One Postgres, no Redis.** `pgvector` + `tsvector` handle both vector and keyword retrieval; FastAPI's `BackgroundTasks` handle ingestion. Queue/Redis decisions deferred until ingestion depth proves them necessary.
- **LLM-as-judge for faithfulness.** Approximate but repeatable, scalable, and cheap (~$0.03 per full eval run). Real human-annotated benchmarks are the next upgrade if the metric ever needs to defend a release decision.
- **Bearer JWT in localStorage.** Sidesteps CSRF and keeps CORS trivial; the trade-off is XSS exposure for the token. Moving to httpOnly cookies + CSRF protection is a later decision if the app needs hardening.
- **Single multi-stage Dockerfile.** `dev` target installs the `[fallback-parser]` extras (`unstructured` + ~400MB of deps) for local convenience; `prod` target skips them and depends on `pypdf` for everything. The `unstructured` import is function-local, so if it's missing the app logs a warning and keeps the `pypdf` text.

---

## How I built this

I used Claude Code to write most of the code. I planned the work, made the design calls, and reviewed and tested each change before it went in.

- **Planned in phases.** [`docs/PLAN.md`](docs/PLAN.md) splits the build into four phases, each with a success gate I had to hit before moving on.
- **Measured, not guessed.** Phase 3's gate was a before/after number for hybrid search, which is why the eval harness exists.
- **Decisions written down.** [`docs/DECISIONS.md`](docs/DECISIONS.md) records the choices that had a real alternative, including ones I later reversed.
- **Audited.** After deploying, I had GPT-5 Codex review the app. It raised 32 findings, and I chose which to fix and which to leave (Phase 5 in the decisions log).
- **A mistake I learned from.** One of those audit fixes changed how PDFs are parsed. I merged it while backend CI was red, and short PDFs stopped working in production. I've since fixed it, added tests for it, and made CI run the full test suite.

I can explain any part of the code, and the gaps listed under "Not in scope" are deliberate.

---

## Not in scope

These are deferred decisions, not oversights:

- **OCR for scanned PDFs.** Detection works; uploaded scanned PDFs fail with `"This PDF has no text layer. OCR support is on the roadmap."` Would re-add when >10% of attempted uploads hit this.
- **Cross-document chat.** Each conversation is bound to exactly one document.
- **Cross-encoder reranking.** Eval would need to show recall@5 dropping below ~0.8 to justify the latency.
- **S3 / object storage.** Local-disk on a Railway persistent volume until disk usage exceeds the plan's volume.
- **Frontend and browser tests.** CI only typechecks and builds the frontend; there are no component or end-to-end browser tests. On the backend, the chunking and the vector and BM25 queries have no unit tests, so only the smoke test runs them.

---

## License

MIT
