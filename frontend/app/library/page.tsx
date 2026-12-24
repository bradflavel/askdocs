"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { AppHeader } from "@/components/app-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RecentConversations } from "@/components/recent-conversations";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { UploadZone } from "@/components/upload-zone";
import {
  type Conversation,
  type DocumentOut,
  type DocumentStatus,
  UnauthenticatedError,
  createConversation,
  deleteDocument,
  listConversations,
  listDocuments,
  uploadDocument,
} from "@/lib/api";
import { downloadDocument, openDocument } from "@/lib/document-file";
import { formatDate } from "@/lib/format";

export default function LibraryPage() {
  const router = useRouter();
  const toast = useToast();
  const [docs, setDocs] = useState<DocumentOut[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [creatingChatId, setCreatingChatId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DocumentOut | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [fetchingFile, setFetchingFile] = useState<{
    id: number;
    action: "open" | "download";
  } | null>(null);
  // Null until loaded, and stays null if loading fails.
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const noChangeCountRef = useRef(0);
  const prevTerminalIdsRef = useRef<Set<number>>(new Set());

  const refresh = useCallback(async () => {
    try {
      const list = await listDocuments();
      const terminalNow = new Set(
        list
          .filter((d) => d.status === "ready" || d.status === "failed")
          .map((d) => d.id),
      );
      const transitioned = [...terminalNow].some(
        (id) => !prevTerminalIdsRef.current.has(id),
      );
      noChangeCountRef.current = transitioned ? 0 : noChangeCountRef.current + 1;
      prevTerminalIdsRef.current = terminalNow;
      setDocs(list);
      setLoaded(true);
    } catch (err) {
      // 401s are handled centrally by AuthBouncer; surface anything else.
      if (err instanceof UnauthenticatedError) return;
      toast.error(
        err instanceof Error ? err.message : "Failed to load documents",
      );
    }
  }, [toast]);

  const loadConversations = useCallback(async () => {
    try {
      setConversations(await listConversations());
    } catch {
      // Auth failures are handled centrally by AuthBouncer; nothing
      // useful to do here besides leaving the section as it is.
    } finally {
      setConversationsLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    void loadConversations();
  }, [refresh, loadConversations]);

  useEffect(() => {
    const hasNonTerminal = docs.some(
      (d) => d.status === "pending" || d.status === "processing",
    );
    if (!hasNonTerminal) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const intervalMs = () => {
      const c = noChangeCountRef.current;
      if (c >= 6) return 10000;
      if (c >= 3) return 5000;
      return 2000;
    };

    const schedule = () => {
      if (cancelled) return;
      if (document.visibilityState === "hidden") {
        timer = null;
        return;
      }
      timer = setTimeout(() => {
        timer = null;
        if (cancelled) return;
        void refresh();
      }, intervalMs());
    };

    const onVisibilityChange = () => {
      if (cancelled) return;
      if (document.visibilityState === "visible") {
        noChangeCountRef.current = 0;
        if (timer === null) void refresh();
      } else if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [docs, refresh]);

  async function onChat(documentId: number) {
    setCreatingChatId(documentId);
    try {
      const conv = await createConversation(documentId);
      router.push(`/chat/${conv.id}`);
    } catch (err) {
      setCreatingChatId(null);
      if (err instanceof UnauthenticatedError) return;
      toast.error(err instanceof Error ? err.message : "Failed to start chat");
    }
  }

  async function onFile(doc: DocumentOut, action: "open" | "download") {
    setFetchingFile({ id: doc.id, action });
    try {
      if (action === "open") await openDocument(doc.id);
      else await downloadDocument(doc.id, doc.filename);
    } catch (err) {
      if (err instanceof UnauthenticatedError) return;
      toast.error(err instanceof Error ? err.message : `Failed to ${action} file`);
    } finally {
      setFetchingFile(null);
    }
  }

  function onDelete(doc: DocumentOut) {
    setPendingDelete(doc);
    // The dialog says how many conversations go too, so pick up any that
    // were started in another tab.
    void loadConversations();
  }

  async function confirmDelete() {
    const doc = pendingDelete;
    setPendingDelete(null);
    if (!doc) return;
    setDeletingId(doc.id);
    try {
      await deleteDocument(doc.id);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      setConversations(
        (prev) => prev && prev.filter((c) => c.document_id !== doc.id),
      );
    } catch (err) {
      if (err instanceof UnauthenticatedError) return;
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleFile(file: File) {
    setUploading(true);
    setProgress(0);
    try {
      await uploadDocument(file, (loaded, total) => {
        setProgress(Math.round((loaded / total) * 100));
      });
      await refresh();
    } catch (err) {
      if (err instanceof UnauthenticatedError) return;
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      setProgress(null);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />

      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <h1 className="mb-6 text-2xl font-semibold">Library</h1>

        <div className="mb-8">
          <UploadZone
            onFile={handleFile}
            progress={uploading ? progress : null}
            busy={uploading}
          />
        </div>

        {!loaded ? (
          <ul className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <li
                key={i}
                className="flex items-center justify-between rounded border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-32" />
                </div>
                <Skeleton className="h-5 w-16" />
              </li>
            ))}
          </ul>
        ) : docs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-neutral-300 bg-white px-6 py-16 text-center dark:border-neutral-700 dark:bg-neutral-900">
            <p className="text-base font-medium text-neutral-800 dark:text-neutral-100">
              Welcome — upload your first document to get started.
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-neutral-600 dark:text-neutral-400">
              Drop a PDF or DOCX above. AskDocs will parse it, embed the
              chunks, and let you chat with grounded, cited answers.
            </p>
            <p className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
              ↑ the upload area is right above this card
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {docs.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between gap-3 rounded border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900 max-sm:flex-col max-sm:items-start"
              >
                <div className="min-w-0 max-w-full">
                  <div className="break-words font-medium">{d.filename}</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {d.page_count !== null && `${d.page_count} pages · `}
                    uploaded {formatDate(d.uploaded_at)}
                  </div>
                  {d.error && (
                    <div className="text-xs text-red-600 dark:text-red-400">
                      {d.error}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <StatusBadge status={d.status} />
                  {d.status === "ready" && (
                    <button
                      onClick={() => onChat(d.id)}
                      disabled={creatingChatId === d.id}
                      className="rounded bg-neutral-900 px-3 py-1 text-xs text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
                    >
                      {creatingChatId === d.id ? "..." : "Chat"}
                    </button>
                  )}
                  {d.status === "ready" &&
                    (["open", "download"] as const)
                      // Browsers can't display a DOCX, only download it.
                      .filter((a) => a === "download" || isPdf(d.filename))
                      .map((action) => (
                        <button
                          key={action}
                          type="button"
                          onClick={() => void onFile(d, action)}
                          disabled={fetchingFile !== null}
                          aria-label={`${FILE_ACTIONS[action]} ${d.filename}`}
                          className="text-xs text-neutral-500 hover:text-neutral-900 disabled:opacity-50 dark:text-neutral-400 dark:hover:text-neutral-100"
                        >
                          {fetchingFile?.id === d.id &&
                          fetchingFile.action === action
                            ? "..."
                            : FILE_ACTIONS[action]}
                        </button>
                      ))}
                  <button
                    type="button"
                    onClick={() => onDelete(d)}
                    disabled={deletingId !== null}
                    aria-label={`Delete ${d.filename}`}
                    className="text-xs text-neutral-500 hover:text-red-600 disabled:opacity-50 dark:text-neutral-400 dark:hover:text-red-400"
                  >
                    {deletingId === d.id ? "..." : "Delete"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {loaded && docs.length > 0 && (
          <RecentConversations
            conversations={conversations ?? []}
            loaded={conversationsLoaded}
            onDeleted={(id) =>
              setConversations((prev) => prev && prev.filter((c) => c.id !== id))
            }
          />
        )}

        <ConfirmDialog
          open={pendingDelete !== null}
          title="Delete this document?"
          body={
            pendingDelete ? deleteDocumentBody(pendingDelete, conversations) : ""
          }
          confirmLabel="Delete"
          destructive
          onConfirm={() => void confirmDelete()}
          onCancel={() => setPendingDelete(null)}
        />
      </main>
    </div>
  );
}

const FILE_ACTIONS = { open: "Open", download: "Download" };

function isPdf(filename: string): boolean {
  return filename.toLowerCase().endsWith(".pdf");
}

function deleteDocumentBody(
  doc: DocumentOut,
  conversations: Conversation[] | null,
): string {
  const remove = `This will permanently remove "${doc.filename}"`;
  // The count is unknown if the conversations failed to load.
  if (!conversations) return `${remove} and all its conversations.`;
  const count = conversations.filter((c) => c.document_id === doc.id).length;
  if (count === 0) return `${remove}.`;
  return `${remove}. This will also delete ${count} ${
    count === 1 ? "conversation" : "conversations"
  }.`;
}

function StatusBadge({ status }: { status: DocumentStatus }) {
  const classes: Record<DocumentStatus, string> = {
    pending:
      "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
    processing:
      "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    ready: "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300",
    failed: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
  };
  return (
    <span className={`rounded px-2 py-1 text-xs font-medium ${classes[status]}`}>
      {status}
    </span>
  );
}
