import type { ContributorStatus } from "./types";

export type ParsedRepo = { url: string; owner: string; name: string };
export type CommitStats = {
  additions: number | null;
  deletions: number | null;
  changedFiles: number | null;
};
export type CommitRecord = {
  githubUsername: string;
  date: string | null;
  stats: CommitStats | null;
};
export type AggregatedContributor = {
  githubUsername: string;
  commitCount: number;
  latestCommitAt: string | null;
  additions: number | null;
  deletions: number | null;
  changedFiles: number | null;
  status: ContributorStatus;
};

type CommitAggregate = {
  githubUsername: string;
  commitCount: number;
  latestCommitAt: string | null;
  additions: number;
  deletions: number;
  changedFiles: number | null;
  hasMissingStats: boolean;
};

export function parseGitHubUrl(value: string): ParsedRepo | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com") return null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const owner = parts[0].trim();
    const name = parts[1].replace(/\.git$/, "").trim();
    if (!owner || !name || owner.includes(" ") || name.includes(" ")) return null;
    return { url: `https://github.com/${owner}/${name}`, owner, name };
  } catch {
    return null;
  }
}

export function normalizeUsername(value: string) {
  return value.trim().replace(/^@/, "").toLowerCase();
}

export function getPreviousWeekRange(now = new Date(), timezone = "Asia/Bangkok") {
  const local = getLocalParts(now, timezone);
  const localDate = new Date(Date.UTC(local.year, local.month - 1, local.day));
  const day = localDate.getUTCDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  localDate.setUTCDate(localDate.getUTCDate() - daysSinceMonday - 7);
  const startLocal = {
    year: localDate.getUTCFullYear(),
    month: localDate.getUTCMonth() + 1,
    day: localDate.getUTCDate(),
    hour: 0,
    minute: 0,
    second: 0,
  };
  localDate.setUTCDate(localDate.getUTCDate() + 6);
  const endLocal = {
    year: localDate.getUTCFullYear(),
    month: localDate.getUTCMonth() + 1,
    day: localDate.getUTCDate(),
    hour: 23,
    minute: 59,
    second: 59,
  };
  return {
    weekStart: zonedToUtc(startLocal, timezone).toISOString(),
    weekEnd: zonedToUtc(endLocal, timezone).toISOString(),
  };
}

export type DateOnlyRange = { startDate: string; endDate: string; since: string; until: string };

export function isDateOnly(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function getDateOnlyRange(startDate: string, endDate: string, timezone = "Asia/Bangkok"): DateOnlyRange {
  if (!isDateOnly(startDate) || !isDateOnly(endDate) || startDate > endDate) {
    throw new Error("Choose a valid date range.");
  }
  return {
    startDate,
    endDate,
    since: zonedToUtc({ ...dateOnlyParts(startDate), hour: 0, minute: 0, second: 0 }, timezone).toISOString(),
    until: zonedToUtc({ ...dateOnlyParts(endDate), hour: 23, minute: 59, second: 59 }, timezone).toISOString(),
  };
}

export function getCurrentConsistencyRange(now = new Date(), timezone = "Asia/Bangkok") {
  const local = getLocalParts(now, timezone);
  return getDateOnlyRange(`${local.year}-08-01`, `${local.year}-12-31`, timezone);
}

/** The last `weeks` calendar weeks (Monday start) up to today, in the given timezone. */
export function getRecentWeeksRange(weeks: number, now = new Date(), timezone = "Asia/Bangkok") {
  const today = getLocalParts(now, timezone);
  const todayUtc = new Date(Date.UTC(today.year, today.month - 1, today.day));
  const start = new Date(todayUtc);
  start.setUTCDate(todayUtc.getUTCDate() - ((todayUtc.getUTCDay() + 6) % 7) - (weeks - 1) * 7);
  const startDate = formatDateOnly({ year: start.getUTCFullYear(), month: start.getUTCMonth() + 1, day: start.getUTCDate() });
  return getDateOnlyRange(startDate, formatDateOnly(today), timezone);
}

export function getWeeklyConsistency(
  commits: Array<{ date: string | null }>,
  startDate: string,
  endDate: string,
  timezone = "Asia/Bangkok",
) {
  if (!isDateOnly(startDate) || !isDateOnly(endDate) || startDate > endDate) {
    throw new Error("Choose a valid date range.");
  }
  const buckets: Array<{ startDate: string; endDate: string; commitCount: number }> = [];
  let cursor = dateOnlyParts(startDate);
  const end = dateOnlyParts(endDate);
  while (compareDateParts(cursor, end) <= 0) {
    const day = new Date(Date.UTC(cursor.year, cursor.month - 1, cursor.day)).getUTCDay();
    const daysUntilSunday = day === 0 ? 0 : 7 - day;
    const bucketEnd = addDateParts(cursor, Math.min(daysUntilSunday, daysBetween(cursor, end)));
    buckets.push({ startDate: formatDateOnly(cursor), endDate: formatDateOnly(bucketEnd), commitCount: 0 });
    cursor = addDateParts(bucketEnd, 1);
  }
  for (const commit of commits) {
    if (!commit.date) continue;
    const localDate = getLocalDateOnly(new Date(commit.date), timezone);
    const bucket = buckets.find((item) => item.startDate <= localDate && localDate <= item.endDate);
    if (bucket) bucket.commitCount += 1;
  }
  return buckets;
}

function dateOnlyParts(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return { year, month, day };
}

function formatDateOnly(value: { year: number; month: number; day: number }) {
  return `${String(value.year).padStart(4, "0")}-${String(value.month).padStart(2, "0")}-${String(value.day).padStart(2, "0")}`;
}

function compareDateParts(left: { year: number; month: number; day: number }, right: { year: number; month: number; day: number }) {
  return Date.UTC(left.year, left.month - 1, left.day) - Date.UTC(right.year, right.month - 1, right.day);
}

function addDateParts(value: { year: number; month: number; day: number }, days: number) {
  const date = new Date(Date.UTC(value.year, value.month - 1, value.day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function daysBetween(left: { year: number; month: number; day: number }, right: { year: number; month: number; day: number }) {
  return Math.round((Date.UTC(right.year, right.month - 1, right.day) - Date.UTC(left.year, left.month - 1, left.day)) / 86_400_000);
}

function getLocalDateOnly(date: Date, timezone: string) {
  const local = getLocalParts(date, timezone);
  return `${String(local.year).padStart(4, "0")}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")}`;
}

function getLocalParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

export function zonedToUtc(
  value: { year: number; month: number; day: number; hour: number; minute: number; second: number },
  timezone: string,
) {
  const guess = new Date(Date.UTC(value.year, value.month - 1, value.day, value.hour, value.minute, value.second));
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(guess);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour") % 24,
    get("minute"),
    get("second"),
  );
  return new Date(guess.getTime() - (asUtc - guess.getTime()));
}

export function classifyContribution(
  commitCount: number,
  additions: number | null,
  deletions: number | null,
  threshold: number,
  hasMissingStats: boolean,
): ContributorStatus {
  if (commitCount === 0) return "no_commit";
  if (hasMissingStats || additions === null || deletions === null) return "unavailable";
  return additions + deletions < threshold ? "shallow" : "ok";
}

export function aggregateCommits(
  commits: CommitRecord[],
  rosterUsernames: string[],
  threshold: number,
): AggregatedContributor[] {
  const aggregates = new Map<string, CommitAggregate>();
  const create = (githubUsername: string): CommitAggregate => ({
    githubUsername,
    commitCount: 0,
    latestCommitAt: null,
    additions: 0,
    deletions: 0,
    changedFiles: 0,
    hasMissingStats: false,
  });

  for (const username of rosterUsernames) {
    aggregates.set(normalizeUsername(username), create(username));
  }

  for (const commit of commits) {
    const key = normalizeUsername(commit.githubUsername);
    const current = aggregates.get(key) ?? create(commit.githubUsername);
    current.commitCount += 1;
    if (commit.date && (!current.latestCommitAt || commit.date > current.latestCommitAt)) {
      current.latestCommitAt = commit.date;
    }
    if (commit.stats?.additions !== null && commit.stats?.additions !== undefined &&
        commit.stats?.deletions !== null && commit.stats?.deletions !== undefined) {
      current.additions += commit.stats.additions;
      current.deletions += commit.stats.deletions;
    } else {
      current.hasMissingStats = true;
    }
    if (commit.stats?.changedFiles === null || commit.stats?.changedFiles === undefined) {
      current.changedFiles = null;
    } else if (current.changedFiles !== null) {
      current.changedFiles += commit.stats.changedFiles;
    }
    aggregates.set(key, current);
  }

  return [...aggregates.values()].map((item) => {
    const additions = item.commitCount ? item.additions : null;
    const deletions = item.commitCount ? item.deletions : null;
    return {
      githubUsername: item.githubUsername,
      commitCount: item.commitCount,
      latestCommitAt: item.latestCommitAt,
      additions,
      deletions,
      changedFiles: item.commitCount ? item.changedFiles : null,
      status: classifyContribution(
        item.commitCount,
        additions,
        deletions,
        threshold,
        item.hasMissingStats,
      ),
    };
  });
}
