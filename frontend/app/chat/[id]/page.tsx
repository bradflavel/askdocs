"use client";

import { useParams, useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";

import { AppHeader } from "@/components/app-header";
import { CitationPill } from "@/components/citation-pill";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { PassagesUsed } from "@/components/passages-used";
import { RelativeTime } from "@/components/relative-time";
import { Skeleton } from "@/components/skeleton";
import { SourcePanel } from "@/components/source-panel";
import { useToast } from "@/components/toast";
import {
  type Conversation,
  type Message,
  type RetrievedChunk,
  UnauthenticatedError,
  deleteConversation,
  getMessages,
  listConversations,
  renameConversation,
  sendChat,
} from "@/lib/api";
import { buttonClass } from "@/lib/button";
import { remarkCitations } from "@/lib/citation-remark";
import { formatDate, isSameDay } from "@/lib/format";
import { streamSSE } from "@/lib/sse";

export default function ChatPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const conversationId = Number(params.id);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [question, setQuestion] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamedAnswer, setStreamedAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selectedChunkId, setSelectedChunkId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);
  // Only used below lg, where the conversation list is behind a toggle.
  const [conversationsOpen, setConversationsOpen] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [hasNewContent, setHasNewContent] = useState(false);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const onCitationClick = useCallback((chunkId: number) => {
    setSelectedChunkId(chunkId);
  }, []);

  async function saveRename(id: number) {
    const next = editingTitle.trim();
    setEditingId(null);
    if (!next) return;
    try {
      await renameConversation(id, next);
      await loadData();
    } catch (err) {
      if (err instanceof UnauthenticatedError) return;
      toast.error(err instanceof Error ? err.message : "Rename failed");
    }
  }

  async function confirmDelete() {
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    if (id === null) return;
    try {
      await deleteConversation(id);
      // Drop from the sidebar immediately so the deleted item doesn't
      // ghost during the navigation transition.
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (id === conversationId) {
        const remaining = conversations.filter((c) => c.id !== id);
        if (remaining.length > 0) {
          router.push(`/chat/${remaining[0].id}`);
        } else {
          router.push("/library");
        }
      } else {
        await loadData();
      }
    } catch (err) {
      if (err instanceof UnauthenticatedError) return;
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  const loadData = useCallback(async () => {
    try {
      const [convs, msgs] = await Promise.all([
        listConversations(),
        getMessages(conversationId),
      ]);
      setConversations(convs);
      setMessages(msgs);
      setLoaded(true);
    } catch (err) {
      // 401s are handled centrally by AuthBouncer; surface anything else.
      if (err instanceof UnauthenticatedError) return;
      toast.error(
        err instanceof Error ? err.message : "Failed to load conversation",
      );
    }
  }, [conversationId, toast]);

  useEffect(() => {
    // Reset transient view state synchronously on conversation switch so
    // the previous conversation's transcript doesn't bleed into the new
    // one during the loadData round-trip.
    setMessages([]);
    setStreamedAnswer("");
    setError(null);
    setSelectedChunkId(null);
    setConversationsOpen(false);
    setLoaded(false);
    setAtBottom(true);
    setHasNewContent(false);
    loadData();
  }, [conversationId, loadData]);

  useEffect(() => {
    const el = transcriptRef.current;
    if (!el) return;
    if (atBottom) {
      el.scrollTop = el.scrollHeight;
      setHasNewContent(false);
    } else {
      setHasNewContent(true);
    }
    // atBottom intentionally omitted from deps — read at render time only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, streamedAnswer]);

  useEffect(() => {
    const el = transcriptRef.current;
    if (!el) return;
    const onScroll = () => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      const isAtBottom = distance <= 80;
      setAtBottom(isAtBottom);
      if (isAtBottom) setHasNewContent(false);
    };
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || streaming) return;
    setQuestion("");
    void ask(q);
  }

  async function ask(q: string) {
    setError(null);
    setStreaming(true);
    setStreamedAnswer("");

    const optimisticUser: Message = {
      id: -1,
      role: "user",
      content: q,
      cited_chunk_ids: [],
      retrieved_chunks: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await sendChat(conversationId, q, controller.signal);
      for await (const frame of streamSSE(res)) {
        const payload = JSON.parse(frame.data);
        if (frame.event === "token") {
          setStreamedAnswer((prev) => prev + payload.text);
        } else if (frame.event === "error") {
          setError(payload.detail ?? "stream error");
          break;
        } else if (frame.event === "done") {
          await loadData();
          setStreamedAnswer("");
          break;
        }
      }
    } catch (err) {
      if (controller.signal.aborted) {
        // User cancelled. Drop the optimistic question and partial
        // answer so the transcript matches what's persisted server-side
        // (nothing — the chat route only persists on stream completion).
        setMessages((prev) => prev.filter((m) => m.id !== -1));
        setStreamedAnswer("");
      } else {
        setError(err instanceof Error ? err.message : "stream error");
      }
    } finally {
      abortControllerRef.current = null;
      setStreaming(false);
    }
  }

  function onStop() {
    abortControllerRef.current?.abort();
  }

  const documentFilename = conversations.find(
    (c) => c.id === conversationId,
  )?.document_filename;

  return (
    <div className="flex h-screen flex-col max-lg:h-dvh">
      <AppHeader />
      <div className="flex items-center gap-3 border-b border-neutral-200 bg-white px-4 py-2 dark:border-neutral-800 dark:bg-neutral-900">
        <button
          type="button"
          aria-expanded={conversationsOpen}
          onClick={() => setConversationsOpen((open) => !open)}
          className={`shrink-0 lg:hidden ${buttonClass("secondary", "sm")}`}
        >
          {conversationsOpen ? "✕ Close" : "☰ Conversations"}
        </button>
        {documentFilename ? (
          <span
            title={documentFilename}
            className="truncate text-sm font-medium text-neutral-700 dark:text-neutral-200"
          >
            {documentFilename}
          </span>
        ) : (
          !loaded && <Skeleton className="h-5 w-40" />
        )}
      </div>
      <main className="flex flex-1 overflow-hidden max-lg:relative">
      <aside
        className={`flex w-72 flex-col border-r border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900 max-lg:absolute max-lg:inset-0 max-lg:z-20 max-lg:w-full max-lg:border-r-0 ${
          conversationsOpen ? "" : "max-lg:hidden"
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-600 dark:text-neutral-400">
            Conversations
          </h2>
          <button
            onClick={() => router.push("/library")}
            className={buttonClass("primary", "sm")}
          >
            New chat
          </button>
        </div>
        <ul className="flex-1 space-y-1 overflow-y-auto">
          {!loaded &&
            Array.from({ length: 3 }).map((_, i) => (
              <li key={`sk-${i}`} className="px-2 py-2">
                <Skeleton className="h-4 w-full" />
              </li>
            ))}
          {loaded &&
            conversations.map((c) => {
            const isActive = c.id === conversationId;
            const isEditing = editingId === c.id;
            return (
              <li key={c.id} className="group relative">
                {isEditing ? (
                  <input
                    autoFocus
                    type="text"
                    value={editingTitle}
                    onChange={(e) => setEditingTitle(e.target.value)}
                    onBlur={() => void saveRename(c.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void saveRename(c.id);
                      else if (e.key === "Escape") setEditingId(null);
                    }}
                    className="w-full rounded border border-neutral-400 bg-white px-2 py-2 text-sm dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100"
                  />
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        setConversationsOpen(false);
                        router.push(`/chat/${c.id}`);
                      }}
                      className={`min-w-0 flex-1 rounded px-2 py-2 text-left text-sm ${
                        isActive
                          ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"
                          : "hover:bg-neutral-100 dark:hover:bg-neutral-800"
                      }`}
                    >
                      <div className="truncate">
                        {c.title ?? `Conversation ${c.id}`}
                      </div>
                      <div className="truncate text-xs opacity-60">
                        {c.document_filename}
                      </div>
                    </button>
                    <div className="flex opacity-0 transition-opacity group-hover:opacity-100 max-lg:opacity-100">
                      <button
                        type="button"
                        title="Rename"
                        onClick={() => {
                          setEditingId(c.id);
                          setEditingTitle(c.title ?? "");
                        }}
                        className="rounded px-1 py-1 text-xs text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => setPendingDeleteId(c.id)}
                        className="rounded px-1 py-1 text-xs text-neutral-500 hover:text-red-600 dark:text-neutral-400 dark:hover:text-red-400"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
          {loaded && conversations.length === 0 && (
            <li>
              <EmptyState title="No conversations yet">
                Click New chat, then pick a document from your library.
              </EmptyState>
            </li>
          )}
        </ul>
      </aside>

      <section className="relative flex min-w-0 flex-1 flex-col">
        <div ref={transcriptRef} className="flex-1 space-y-4 overflow-y-auto p-6 max-lg:p-4">
          {!loaded && (
            <>
              <div className="ml-auto max-w-2xl space-y-2 rounded-lg bg-neutral-200 px-4 py-3 dark:bg-neutral-800">
                <Skeleton className="h-3 w-32 bg-neutral-300 dark:bg-neutral-700" />
                <Skeleton className="h-4 w-64 bg-neutral-300 dark:bg-neutral-700" />
              </div>
              <div className="max-w-2xl space-y-2 rounded-lg border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            </>
          )}
          {loaded &&
            messages.map((m, i) => (
              <Fragment key={`${m.id}-${i}`}>
                {i > 0 && !isSameDay(messages[i - 1].created_at, m.created_at) && (
                  <DateDivider iso={m.created_at} />
                )}
                <MessageBubble
                  role={m.role}
                  content={m.content}
                  createdAt={m.created_at}
                  citedChunkIds={m.cited_chunk_ids}
                  passages={m.retrieved_chunks}
                  onCitationClick={onCitationClick}
                />
              </Fragment>
            ))}
          {streaming && streamedAnswer && (
            <MessageBubble
              role="assistant"
              content={streamedAnswer}
              onCitationClick={onCitationClick}
            />
          )}
          {error && (
            <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
              {error}
            </div>
          )}
          {loaded && messages.length === 0 && !streaming && (
            <div className="rounded-lg border border-neutral-200 bg-white px-6 py-10 text-center dark:border-neutral-800 dark:bg-neutral-900">
              <p className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
                Ready when you are
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Try one of these or write your own:
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {[
                  "What is this document about?",
                  "Summarise the key findings.",
                  "Who are the authors?",
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void ask(q)}
                    className="rounded-full border border-neutral-300 bg-white px-3 py-1 text-xs text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {hasNewContent && !atBottom && (
          <button
            type="button"
            onClick={() => {
              const el = transcriptRef.current;
              if (el) el.scrollTop = el.scrollHeight;
              setAtBottom(true);
              setHasNewContent(false);
            }}
            className="absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full bg-neutral-900 px-3 py-1.5 text-xs text-white shadow-lg hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            ↓ New content
          </button>
        )}
        <form
          onSubmit={onSubmit}
          className="border-t border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
        >
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Ask a question about this document"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={streaming}
              className="h-10 min-w-0 flex-1 rounded border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-500"
            />
            {streaming ? (
              <button
                type="button"
                onClick={onStop}
                className={buttonClass("destructive")}
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!question.trim()}
                className={buttonClass()}
              >
                Ask
              </button>
            )}
          </div>
        </form>
      </section>

      <SourcePanel
        chunkId={selectedChunkId}
        onClose={() => setSelectedChunkId(null)}
      />

      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="Delete this conversation?"
        body="This will permanently remove the conversation and all its messages."
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDeleteId(null)}
      />
      </main>
    </div>
  );
}

function DateDivider({ iso }: { iso: string }) {
  return (
    <div className="flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
      <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
      {formatDate(iso)}
      <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
    </div>
  );
}

function MessageBubble({
  role,
  content,
  createdAt,
  citedChunkIds,
  passages,
  onCitationClick,
}: {
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  citedChunkIds?: number[];
  passages?: RetrievedChunk[] | null;
  onCitationClick?: (chunkId: number) => void;
}) {
  const allowed = citedChunkIds && new Set(citedChunkIds);
  return (
    <div
      className={`max-w-2xl rounded-lg px-4 py-3 ${
        role === "user"
          ? "ml-auto bg-neutral-900 text-white dark:bg-blue-600"
          : "border border-neutral-200 bg-white text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
      }`}
    >
      <div className="mb-1 text-xs opacity-60">
        {role === "user" ? "You" : "AskDocs"}
        {createdAt && (
          <>
            {" · "}
            <RelativeTime iso={createdAt} />
          </>
        )}
      </div>
      {role === "assistant" ? (
        <div className="prose prose-sm max-w-none prose-p:my-2 prose-pre:my-2 prose-ul:my-2 prose-ol:my-2 prose-headings:mt-4 prose-headings:mb-2 dark:prose-invert">
          <ReactMarkdown
            remarkPlugins={[remarkCitations(allowed)]}
            components={{
              a: ({ href, children, ...rest }) => {
                if (href?.startsWith("#chunk-") && onCitationClick) {
                  const id = Number(href.slice("#chunk-".length));
                  return <CitationPill chunkId={id} onSelect={onCitationClick} />;
                }
                return (
                  <a href={href} {...rest}>
                    {children}
                  </a>
                );
              },
            }}
          >
            {content}
          </ReactMarkdown>
        </div>
      ) : (
        <div className="whitespace-pre-wrap">{content}</div>
      )}
      {passages && passages.length > 0 && onCitationClick && (
        <PassagesUsed passages={passages} onSelect={onCitationClick} />
      )}
    </div>
  );
}
