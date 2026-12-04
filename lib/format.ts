import type { ContributorStatus } from "@/lib/types";

const dateFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const shortDateFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const numberFormatter = new Intl.NumberFormat("en-US");
const compactFormatter = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const relativeFormatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** SQLite CURRENT_TIMESTAMP values have no zone marker; they are UTC. */
export function parseDate(value: string | null | undefined) {
  if (!value) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(" ", "T")}Z` : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | null | undefined) { const date = parseDate(value); return date ? dateFormatter.format(date) : "—"; }
export function formatShortDate(value: string | null | undefined) { const date = parseDate(value); return date ? shortDateFormatter.format(date) : "—"; }
export function formatDateTime(value: string | null | undefined) { const date = parseDate(value); return date ? dateTimeFormatter.format(date) : "—"; }
export function formatNumber(value: number | null | undefined) { return value === null || value === undefined ? "—" : numberFormatter.format(value); }
export function formatCompact(value: number | null | undefined) { return value === null || value === undefined ? "—" : value < 10_000 ? numberFormatter.format(value) : compactFormatter.format(value); }

export function formatRange(start: string | null | undefined, end: string | null | undefined) {
  const a = parseDate(start); const b = parseDate(end);
  if (!a || !b) return "—";
  return a.getFullYear() === b.getFullYear() ? `${shortDateFormatter.format(a)} – ${dateFormatter.format(b)}` : `${dateFormatter.format(a)} – ${dateFormatter.format(b)}`;
}

export function formatRelative(value: string | null | undefined, now = Date.now()) {
  const date = parseDate(value);
  if (!date) return "—";
  const seconds = Math.round((date.getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return "just now";
  if (abs < 3600) return relativeFormatter.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relativeFormatter.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return relativeFormatter.format(Math.round(seconds / 86400), "day");
  return dateFormatter.format(date);
}

export function plural(count: number, one: string, many = `${one}s`) { return `${numberFormatter.format(count)} ${count === 1 ? one : many}`; }

export function initials(username: string) {
  const parts = username.replace(/^@/, "").split(/[-_.\s]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : username.slice(0, 2)).toUpperCase();
}

/** Stable hue per username so avatars are distinguishable without photos. */
export function avatarHue(username: string) {
  let hash = 0;
  for (const char of username.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 360;
}

export const statusMeta: Record<ContributorStatus, { label: string; description: string; tone: "ok" | "warn" | "alert" | "neutral"; rank: number }> = {
  no_commit: { label: "No commits", description: "No commits found in any monitored repository this week.", tone: "alert", rank: 0 },
  shallow: { label: "Below threshold", description: "Committed, but changed fewer lines than the threshold.", tone: "warn", rank: 1 },
  unavailable: { label: "Stats unavailable", description: "GitHub did not return line statistics for these commits.", tone: "neutral", rank: 2 },
  ok: { label: "On track", description: "Met the weekly contribution threshold.", tone: "ok", rank: 3 },
};

export function normalizeUsername(value: string) { return value.trim().replace(/^@/, "").toLowerCase(); }
