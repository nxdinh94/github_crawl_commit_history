import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  commitDetailsCache,
  contributorSummaries,
  crawlRuns,
  repositories,
  repositoryRuns,
  rosterMembers,
  preferences,
  settings,
} from "@/db/schema";
import { createGitHubClient, type FullCommitDetails } from "@/lib/github";
import { aggregateCommits, getPreviousWeekRange, isDateOnly, normalizeUsername } from "@/lib/monitor";
import type { ActivityRangePreference, ContributorRepositorySummary, CrawlStatus, Repository, RepositoryResult, Settings, WeeklyReport } from "@/lib/types";

export const DEFAULT_SETTINGS: Settings = {
  timezone: "Asia/Bangkok",
  shallowThreshold: 20,
  alertEmail: "",
  notificationsEnabled: true,
};

export function logError(context: string, error: unknown, details: Record<string, unknown> = {}) {
  const loggedError = error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : error;
  console.error(`[Commit Watch] ${context}`, { ...details, error: loggedError });
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : typeof error === "string" ? error : "Unexpected server error";
}

export function jsonError(error: unknown, status = 500, context = "API request failed") {
  logError(context, error);
  return Response.json({ error: errorMessage(error) }, { status });
}

export async function readSettings(): Promise<Settings> {
  const [row] = await getDb().select().from(settings).where(eq(settings.id, 1)).limit(1);
  return row ? {
    timezone: row.timezone,
    shallowThreshold: row.shallowThreshold,
    alertEmail: row.alertEmail,
    notificationsEnabled: row.notificationsEnabled,
  } : DEFAULT_SETTINGS;
}

const ACTIVITY_RANGE_KEY = "repository_activity_range";
export const ACTIVITY_RANGE_PRESETS = [4, 8, 12, 26] as const;

export function parseActivityRange(value: unknown): ActivityRangePreference | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (item.kind === "preset" && ACTIVITY_RANGE_PRESETS.includes(item.weeks as never)) return { kind: "preset", weeks: item.weeks as number };
  if (item.kind === "custom" && isDateOnly(item.start as string) && isDateOnly(item.end as string) && (item.start as string) <= (item.end as string)) {
    return { kind: "custom", start: item.start as string, end: item.end as string };
  }
  return null;
}

/** Saved date range for repository pages. Returns null (default range) if nothing is saved or the table is missing. */
export async function readActivityRange(): Promise<ActivityRangePreference | null> {
  try {
    const [row] = await getDb().select().from(preferences).where(eq(preferences.key, ACTIVITY_RANGE_KEY)).limit(1);
    return row ? parseActivityRange(JSON.parse(row.value)) : null;
  } catch (error) {
    logError("Reading the saved activity range failed (run `npm run db:migrate` if the preferences table is missing)", error);
    return null;
  }
}

export async function saveActivityRange(range: ActivityRangePreference) {
  const value = JSON.stringify(range);
  await getDb().insert(preferences).values({ key: ACTIVITY_RANGE_KEY, value })
    .onConflictDoUpdate({ target: preferences.key, set: { value, updatedAt: new Date().toISOString() } });
}

export async function getReportByRunId(runId: string): Promise<WeeklyReport | null> {
  const db = getDb();
  const [run] = await db.select().from(crawlRuns).where(eq(crawlRuns.id, runId)).limit(1);
  if (!run) return null;
  const [repositoryRows, contributorRows] = await Promise.all([
    db.select().from(repositoryRuns).where(eq(repositoryRuns.crawlRunId, runId)),
    db.select().from(contributorSummaries).where(eq(contributorSummaries.crawlRunId, runId)),
  ]);
  const committedRepositories = repositoryRows.filter((row) => row.commitCount > 0);
  return {
    id: run.id,
    weekStart: run.weekStart,
    weekEnd: run.weekEnd,
    status: run.status as CrawlStatus,
    threshold: 0,
    contributors: contributorRows.map((row) => ({
      githubUsername: row.githubUsername,
      commitCount: row.commitCount,
      latestCommitAt: row.latestCommitAt,
      additions: row.additions,
      deletions: row.deletions,
      changedFiles: row.changedFiles,
      status: row.status as WeeklyReport["contributors"][number]["status"],
      repositories: parseContributorRepositories(row.repositoriesJson) ?? (
        committedRepositories.length === 1 && row.commitCount > 0
          ? [{ repositoryId: committedRepositories[0].repositoryId, owner: committedRepositories[0].owner, name: committedRepositories[0].name, commitCount: row.commitCount }]
          : []
      ),
    })),
    repositoryResults: repositoryRows.map((row) => ({
      repositoryId: row.repositoryId,
      owner: row.owner,
      name: row.name,
      status: row.status as CrawlStatus,
      commitCount: row.commitCount,
      errorMessage: row.errorMessage,
    })),
    errorSummary: run.errorSummary,
    notificationStatus: run.notificationStatus,
    completedAt: run.completedAt ?? run.startedAt ?? run.createdAt,
  };
}

function parseContributorRepositories(value: string | null): ContributorRepositorySummary[] | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((item): item is ContributorRepositorySummary => Boolean(
      item && typeof item === "object" &&
      "repositoryId" in item && typeof item.repositoryId === "string" &&
      "owner" in item && typeof item.owner === "string" &&
      "name" in item && typeof item.name === "string" &&
      "commitCount" in item && typeof item.commitCount === "number",
    ));
  } catch {
    return null;
  }
}

export async function getReportByWeek(weekStart: string) {
  const [run] = await getDb().select().from(crawlRuns).where(eq(crawlRuns.weekStart, weekStart)).limit(1);
  return run ? getReportByRunId(run.id) : null;
}

export async function getLatestReport() {
  const [run] = await getDb().select().from(crawlRuns).orderBy(desc(crawlRuns.weekStart)).limit(1);
  return run ? getReportByRunId(run.id) : null;
}

export function getRepositoryOwnerCommitCount(report: Pick<WeeklyReport, "contributors" | "repositoryResults">, repositoryId: string, owner: string) {
  const contributor = report.contributors.find((item) => normalizeUsername(item.githubUsername) === normalizeUsername(owner));
  const repositoryContribution = contributor?.repositories.find((repository) => repository.repositoryId === repositoryId);
  if (repositoryContribution) return repositoryContribution.commitCount;
  return contributor && report.repositoryResults.length === 1 && report.repositoryResults[0]?.repositoryId === repositoryId
    ? contributor.commitCount
    : 0;
}

export async function getReportList() {
  const runs = await getDb().select().from(crawlRuns).orderBy(desc(crawlRuns.weekStart)).limit(30);
  return Promise.all(runs.map((run) => getReportByRunId(run.id)));
}

export function reportThreshold(report: WeeklyReport, threshold: number) {
  return { ...report, threshold };
}

export function integrationStatus() {
  return {
    github: true,
    githubToken: Boolean(process.env.GITHUB_TOKEN),
    email: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
    database: true,
  };
}

export function createServerGitHubClient() {
  const db = getDb();
  return createGitHubClient({
    token: process.env.GITHUB_TOKEN,
    cache: {
      async get(sha) {
        const [cached] = await db.select().from(commitDetailsCache).where(eq(commitDetailsCache.sha, sha)).limit(1);
        return cached ? { additions: cached.additions, deletions: cached.deletions, changedFiles: cached.changedFiles } : null;
      },
      async set(sha, details) {
        const values = { ...details, fetchedAt: new Date().toISOString() };
        await db.insert(commitDetailsCache).values({ sha, ...values }).onConflictDoUpdate({ target: commitDetailsCache.sha, set: values });
      },
      async getFull(sha) {
        const [cached] = await db.select().from(commitDetailsCache).where(eq(commitDetailsCache.sha, sha)).limit(1);
        if (!cached?.detailsJson) return null;
        try { return JSON.parse(cached.detailsJson) as FullCommitDetails; } catch { return null; }
      },
      async setFull(sha, details) {
        const values = { additions: details.additions, deletions: details.deletions, changedFiles: details.changedFiles, detailsJson: JSON.stringify(details), fetchedAt: new Date().toISOString() };
        await db.insert(commitDetailsCache).values({ sha, ...values }).onConflictDoUpdate({ target: commitDetailsCache.sha, set: values });
      },
    },
  });
}

type RepositoryRow = typeof repositories.$inferSelect;

export async function hydrateRepositoryOwnerEmail(repository: RepositoryRow): Promise<RepositoryRow> {
  if (repository.ownerEmail || repository.ownerEmailFetchedAt) return repository;

  const fetchedAt = new Date().toISOString();
  try {
    const github = createServerGitHubClient();
    const latest = await github.getLatestCommit(repository.owner, repository.name);
    const ownerEmail = latest ? await github.getCommitPatchEmail(repository.owner, repository.name, latest.sha) : null;
    const values = { ownerEmail, ownerEmailCommitSha: latest?.sha ?? null, ownerEmailFetchedAt: fetchedAt };
    await getDb().update(repositories).set(values).where(eq(repositories.id, repository.id));
    return { ...repository, ...values };
  } catch (error) {
    logError("Repository owner email lookup failed", error, { repository: `${repository.owner}/${repository.name}` });
    await getDb().update(repositories).set({ ownerEmailFetchedAt: fetchedAt }).where(eq(repositories.id, repository.id));
    return { ...repository, ownerEmailFetchedAt: fetchedAt };
  }
}

export async function hydrateRepositoryOwnerEmails(rows: RepositoryRow[]) {
  return Promise.all(rows.map((row) => hydrateRepositoryOwnerEmail(row)));
}

export async function sendAlertEmail(report: WeeklyReport, configured: Settings) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!configured.notificationsEnabled || !configured.alertEmail || !apiKey || !from) {
    return { status: "skipped", reason: "Email integration is not configured." };
  }
  const flagged = report.contributors.filter((item) => item.status !== "ok");
  const baseUrl = process.env.APP_BASE_URL || "http://127.0.0.1:3000";
  const lines = flagged.map((item) => `- ${item.githubUsername}: ${item.status === "no_commit" ? "no commit" : item.status === "shallow" ? "shallow contribution" : "stats unavailable"}`).join("\n");
  const subject = `Commit Watch · ${report.weekStart.slice(0, 10)} weekly follow-up`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [configured.alertEmail],
      subject,
      text: `Weekly report ${report.weekStart.slice(0, 10)} — ${report.weekEnd.slice(0, 10)}\n\nStudents needing attention:\n${lines || "None"}\n\nOpen dashboard: ${baseUrl}`,
    }),
  });
  if (!response.ok) {
    const error = new Error(`Email provider returned ${response.status}.`);
    logError("Alert email provider rejected the request", error, { status: response.status });
    throw error;
  }
  return { status: "sent" };
}

export async function sendRepositoryReminderEmail(
  repository: Pick<Repository, "owner" | "name" | "ownerEmail">,
  report: Pick<WeeklyReport, "weekStart" | "weekEnd">,
) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from || !repository.ownerEmail) {
    return { status: "skipped" as const, reason: "Email integration or repository owner email is not configured." };
  }

  const baseUrl = process.env.APP_BASE_URL || "http://127.0.0.1:3000";
  const repositoryUrl = `https://github.com/${repository.owner}/${repository.name}`;
  const subject = `Commit Watch · reminder for ${repository.owner}/${repository.name}`;
  const text = [
    `Hi ${repository.owner},`,
    "",
    `No commit was attributed to you in ${repository.owner}/${repository.name} during the weekly window ${report.weekStart.slice(0, 10)} through ${report.weekEnd.slice(0, 10)}.`,
    "Please push your work before the next review.",
    "",
    `Repository: ${repositoryUrl}`,
    `Dashboard: ${baseUrl}`,
  ].join("\n");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [repository.ownerEmail], subject, text }),
  });
  if (!response.ok) {
    const error = new Error(`Email provider returned ${response.status}.`);
    logError("Repository reminder email provider rejected the request", error, { status: response.status, repository: repositoryUrl });
    throw error;
  }
  return { status: "sent" as const, recipient: repository.ownerEmail };
}

export async function crawlWeek(weekStart: string, weekEnd: string, settingsValue: Settings) {
  const db = getDb();
  const [repoRows, rosterRows] = await Promise.all([
    db.select().from(repositories).where(eq(repositories.active, true)),
    db.select().from(rosterMembers).where(eq(rosterMembers.active, true)),
  ]);
  const runId = `weekly-${weekStart}`;
  const existing = await db.select().from(crawlRuns).where(eq(crawlRuns.id, runId)).limit(1);
  if (existing.length) {
    await db.delete(contributorSummaries).where(eq(contributorSummaries.crawlRunId, runId));
    await db.delete(repositoryRuns).where(eq(repositoryRuns.crawlRunId, runId));
    await db.delete(crawlRuns).where(eq(crawlRuns.id, runId));
  }
  await db.insert(crawlRuns).values({
    id: runId,
    weekStart,
    weekEnd,
    status: "running",
    startedAt: new Date().toISOString(),
    notificationStatus: "not_sent",
  });

  const github = createServerGitHubClient();

  const allCommits = [];
  const repositoryResults: RepositoryResult[] = [];
  const repositoryContributions: Array<{ repositoryId: string; owner: string; name: string; githubUsername: string; commitCount: number }> = [];
  const errors: string[] = [];
  for (const repo of repoRows) {
    try {
      const result = await github.collectCommits(repo.owner, repo.name, weekStart, weekEnd);
      allCommits.push(...result.commits);
      for (const contributor of aggregateCommits(result.commits, [], settingsValue.shallowThreshold)) {
        if (contributor.commitCount > 0) {
          repositoryContributions.push({
            repositoryId: repo.id,
            owner: repo.owner,
            name: repo.name,
            githubUsername: contributor.githubUsername,
            commitCount: contributor.commitCount,
          });
        }
      }
      const hasErrors = result.errors.length > 0;
      const errorMessage = hasErrors ? summarizeErrors(result.errors) : null;
      const status: CrawlStatus = hasErrors ? "completed_with_errors" : "completed";
      if (errorMessage) errors.push(`${repo.owner}/${repo.name}: ${errorMessage}`);
      repositoryResults.push({ repositoryId: repo.id, owner: repo.owner, name: repo.name, status, commitCount: result.commits.length, errorMessage });
      await db.insert(repositoryRuns).values({
        id: `${runId}-${repo.id}`,
        crawlRunId: runId,
        repositoryId: repo.id,
        owner: repo.owner,
        name: repo.name,
        status,
        commitCount: result.commits.length,
        errorMessage,
      });
    } catch (error) {
      logError("Repository crawl failed", error, { owner: repo.owner, repository: repo.name });
      const message = errorMessage(error);
      errors.push(`${repo.owner}/${repo.name}: ${message}`);
      repositoryResults.push({ repositoryId: repo.id, owner: repo.owner, name: repo.name, status: "failed", commitCount: 0, errorMessage: message });
      await db.insert(repositoryRuns).values({
        id: `${runId}-${repo.id}`,
        crawlRunId: runId,
        repositoryId: repo.id,
        owner: repo.owner,
        name: repo.name,
        status: "failed",
        commitCount: 0,
        errorMessage: message,
      });
    }
  }

  const aggregatedContributors = aggregateCommits(
    allCommits,
    rosterRows.map((member) => member.githubUsername),
    settingsValue.shallowThreshold,
  );
  const contributors: WeeklyReport["contributors"] = aggregatedContributors.map((item) => ({
    ...item,
    repositories: repositoryContributions
      .filter((repo) => normalizeUsername(repo.githubUsername) === normalizeUsername(item.githubUsername))
      .map(({ repositoryId, owner, name, commitCount }) => ({ repositoryId, owner, name, commitCount })),
  }));
  for (const item of contributors) {
    await db.insert(contributorSummaries).values({
      id: `${runId}-${normalizeUsername(item.githubUsername)}`,
      crawlRunId: runId,
      githubUsername: item.githubUsername,
      commitCount: item.commitCount,
      latestCommitAt: item.latestCommitAt,
      additions: item.additions,
      deletions: item.deletions,
      changedFiles: item.changedFiles,
      repositoriesJson: JSON.stringify(item.repositories),
      status: item.status,
    });
  }

  const status: CrawlStatus = errors.length
    ? (repositoryResults.some((repo) => repo.commitCount > 0) || contributors.length ? "completed_with_errors" : "failed")
    : "completed";
  const snapshot: WeeklyReport = {
    id: runId,
    weekStart,
    weekEnd,
    status,
    threshold: settingsValue.shallowThreshold,
    contributors,
    repositoryResults,
    errorSummary: errors.length ? errors.join("\n") : null,
    notificationStatus: "not_sent",
  };
  let notificationStatus = "skipped";
  if (status !== "completed" || contributors.some((item) => item.status !== "ok")) {
    try {
      notificationStatus = (await sendAlertEmail(snapshot, settingsValue)).status;
    } catch (error) {
      logError("Alert email failed", error);
      notificationStatus = `failed: ${errorMessage(error)}`;
    }
  }
  await db.update(crawlRuns).set({
    status,
    completedAt: new Date().toISOString(),
    errorSummary: snapshot.errorSummary,
    notificationStatus,
  }).where(eq(crawlRuns.id, runId));
  return { ...snapshot, notificationStatus };
}

function summarizeErrors(errors: string[]) {
  const shown = errors.slice(0, 5).join("; ");
  return errors.length > 5 ? `${shown}; and ${errors.length - 5} more commit error(s)` : shown;
}

export async function runPreviousWeek() {
  const configured = await readSettings();
  const period = getPreviousWeekRange(new Date(), configured.timezone);
  return crawlWeek(period.weekStart, period.weekEnd, configured);
}
