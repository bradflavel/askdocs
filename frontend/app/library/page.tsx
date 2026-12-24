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
  type DocumentOut,
  type DocumentStatus,
  UnauthenticatedError,
  createConversation,
  deleteDocument,
  listDocuments,
  uploadDocument,
} from "@/lib/api";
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
  // Bumped after a delete to remount RecentConversations, since deleting a
  // document also deletes its conversations.
  const [conversationsKey, setConversationsKey] = useState(0);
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

  useEffect(() => {
    refresh();
  }, [refresh]);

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

  async function confirmDelete() {
    const doc = pendingDelete;
    setPendingDelete(null);
    if (!doc) return;
    setDeletingId(doc.id);
    try {
      await deleteDocument(doc.id);
      setDocs((prev) => prev.filter((d) => d.id !== doc.id));
      setConversationsKey((k) => k + 1);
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
                className="flex items-center justify-between rounded border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="min-w-0">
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
                <div className="ml-3 flex shrink-0 items-center gap-3">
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
                  <button
                    type="button"
                    onClick={() => setPendingDelete(d)}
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

        {loaded && docs.length > 0 && <RecentConversations key={conversationsKey} />}

        <ConfirmDialog
          open={pendingDelete !== null}
          title="Delete this document?"
          body={`This will permanently remove "${pendingDelete?.filename}" and all its conversations.`}
          confirmLabel="Delete"
          destructive
          onConfirm={() => void confirmDelete()}
          onCancel={() => setPendingDelete(null)}
        />
      </main>
    </div>
  );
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
