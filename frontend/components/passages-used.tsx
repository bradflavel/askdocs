"use client";

import { type RetrievedChunk } from "@/lib/api";

type Props = {
  passages: RetrievedChunk[];
  onSelect: (chunkId: number) => void;
};

/**
 * Collapsed list of the passages the model was given for an answer, best
 * match first, with how each one was found. Clicking one opens it in the
 * source panel.
 */
export function PassagesUsed({ passages, onSelect }: Props) {
  return (
    <details className="mt-3 border-t border-neutral-200 pt-2 dark:border-neutral-800">
      <summary className="cursor-pointer text-xs text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100">
        Passages used ({passages.length})
      </summary>
      <ol className="mt-2 space-y-1">
        {passages.map((p) => (
          <li key={p.chunk_id}>
            <button
              type="button"
              onClick={() => onSelect(p.chunk_id)}
              className="w-full rounded px-2 py-1.5 text-left text-xs hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <div className="text-neutral-500 dark:text-neutral-400">
                {[
                  formatPages(p),
                  `Vector ${formatRank(p.vector_rank)}`,
                  `BM25 ${formatRank(p.bm25_rank)}`,
                  `RRF ${p.rrf_score.toFixed(4)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              <div className="mt-0.5 line-clamp-2 break-words">{p.snippet}</div>
            </button>
          </li>
        ))}
      </ol>
    </details>
  );
}

function formatRank(rank: number | null): string {
  return rank === null ? "–" : `#${rank}`;
}

function formatPages({ page_start, page_end }: RetrievedChunk): string | null {
  if (page_start === null) return null;
  if (page_end === null || page_end === page_start) return `Page ${page_start}`;
  return `Pages ${page_start}–${page_end}`;
}
