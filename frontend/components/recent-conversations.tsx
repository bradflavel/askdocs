"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import {
  type Conversation,
  UnauthenticatedError,
  deleteConversation,
} from "@/lib/api";
import { buttonClass } from "@/lib/button";
import { formatDate } from "@/lib/format";

const RECENT_LIMIT = 5;

type Props = {
  // Null while loading, or if loading failed.
  conversations: Conversation[] | null;
  loaded: boolean;
  onDeleted: (conversationId: number) => void;
};

/**
 * "Recent conversations" card list shown on the library page below the
 * documents list. Takes the user's conversations (already sorted by
 * updated_at desc on the server) and renders the top few with a quick
 * jump-to-chat affordance and a delete button. Fills the empty space the
 * library page used to leave below the documents.
 */
export function RecentConversations({ conversations, loaded, onDeleted }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  async function confirmDelete() {
    const conv = pendingDelete;
    setPendingDelete(null);
    if (!conv) return;
    setDeletingId(conv.id);
    try {
      await deleteConversation(conv.id);
      onDeleted(conv.id);
    } catch (err) {
      if (err instanceof UnauthenticatedError) return;
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingId(null);
    }
  }

  if (loaded && !conversations) {
    return null;
  }

  const top = conversations?.slice(0, RECENT_LIMIT) ?? [];

  return (
    <section className="mt-10">
      <h2 className="mb-3 text-sm font-semibold text-neutral-600 dark:text-neutral-400">
        Recent conversations
      </h2>
      {!loaded ? (
        <ul className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <li
              key={i}
              className="flex items-center justify-between rounded-lg border border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-64" />
                <Skeleton className="h-3 w-32" />
              </div>
            </li>
          ))}
        </ul>
      ) : top.length === 0 ? (
        <EmptyState title="No conversations yet">
          When a document is ready, click Chat to ask your first question.
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {top.map((c) => (
            <li
              key={c.id}
              className="flex items-center rounded-lg border border-neutral-200 bg-white transition-colors hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-neutral-700"
            >
              <button
                onClick={() => router.push(`/chat/${c.id}`)}
                className="flex min-w-0 flex-1 items-center justify-between px-4 py-3 text-left"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {c.title ?? `Conversation ${c.id}`}
                  </div>
                  <div className="flex text-xs text-neutral-500 dark:text-neutral-400">
                    <span className="truncate">{c.document_filename}</span>
                    <span className="shrink-0 whitespace-pre">
                      {" · "}updated {formatDate(c.updated_at)}
                    </span>
                  </div>
                </div>
                <span className="ml-3 text-neutral-400 dark:text-neutral-500">
                  →
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPendingDelete(c)}
                disabled={deletingId !== null}
                aria-label={`Delete conversation ${c.title ?? `Conversation ${c.id}`}`}
                className={`mr-4 shrink-0 ${buttonClass("destructiveOutline", "sm")}`}
              >
                {deletingId === c.id ? "..." : "Delete"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this conversation?"
        body="This will permanently remove the conversation and all its messages."
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  );
}
