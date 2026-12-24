/** Formats an ISO timestamp as a short date, e.g. "24 Dec 2026". */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Formats an ISO timestamp in full, e.g. "Thursday, 24 December 2026 at 14:05". */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    dateStyle: "full",
    timeStyle: "short",
  });
}

const RELATIVE_UNITS: [name: string, plural: string, seconds: number][] = [
  ["year", "years", 365 * 24 * 60 * 60],
  ["month", "months", 30 * 24 * 60 * 60],
  ["day", "days", 24 * 60 * 60],
  ["hour", "hours", 60 * 60],
  ["min", "min", 60],
];

/** Formats an ISO timestamp relative to now, e.g. "2 min ago" or "8 months ago". */
export function formatRelativeTime(iso: string): string {
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  for (const [name, plural, unitSeconds] of RELATIVE_UNITS) {
    const count = Math.floor(seconds / unitSeconds);
    if (count >= 1) return `${count} ${count === 1 ? name : plural} ago`;
  }
  return "just now";
}

/** Whether two ISO timestamps fall on the same day in the user's time zone. */
export function isSameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}
