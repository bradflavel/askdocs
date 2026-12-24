"use client";

import { useEffect, useState } from "react";

import { formatDateTime, formatRelativeTime } from "@/lib/format";

/** Relative time that keeps itself current, with the full date on hover. */
export function RelativeTime({ iso }: { iso: string }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <time dateTime={iso} title={formatDateTime(iso)}>
      {formatRelativeTime(iso)}
    </time>
  );
}
