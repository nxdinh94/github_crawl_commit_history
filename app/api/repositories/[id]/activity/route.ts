import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { repositories } from "@/db/schema";
import { GitHubApiError } from "@/lib/github";
import { createServerGitHubClient, errorMessage, jsonError, logError, readSettings } from "@/lib/server";
import { getCurrentConsistencyRange, getDateOnlyRange, getWeeklyConsistency } from "@/lib/monitor";
import type { CommitSummary } from "@/lib/types";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const [repository] = await getDb().select().from(repositories).where(eq(repositories.id, decodeURIComponent(id))).limit(1);
    if (!repository) return Response.json({ error: "Repository not found." }, { status: 404 });

    const settings = await readSettings();
    const url = new URL(request.url);
    const defaultRange = getCurrentConsistencyRange(new Date(), settings.timezone);
    const startDate = url.searchParams.get("start") ?? defaultRange.startDate;
    const endDate = url.searchParams.get("end") ?? defaultRange.endDate;
    const range = getDateOnlyRange(startDate, endDate, settings.timezone);
    const github = createServerGitHubClient();
    await github.assertPublicRepository(repository.owner, repository.name);
    const items = await github.listCommits(repository.owner, repository.name, range.since, range.until);
    const commits: CommitSummary[] = items.map((item) => ({
      sha: item.sha,
      githubUsername: item.author?.login || item.commit?.author?.email || item.commit?.author?.name || `unknown-${item.sha.slice(0, 7)}`,
      authorName: item.commit?.author?.name || item.commit?.committer?.name || null,
      authorAvatarUrl: item.author?.avatar_url || null,
      date: item.commit?.committer?.date || item.commit?.author?.date || null,
      message: item.commit?.message || "(no commit message)",
      htmlUrl: item.html_url || null,
    }));
    return Response.json({
      repository,
      startDate: range.startDate,
      endDate: range.endDate,
      commits,
      weeklyConsistency: getWeeklyConsistency(commits, range.startDate, range.endDate, settings.timezone),
    });
  } catch (error) {
    logError("GET /api/repositories/:id/activity failed", error);
    if (error instanceof GitHubApiError && (error.status === 403 || error.status === 429)) {
      return Response.json({ error: errorMessage(error) }, { status: 429 });
    }
    return jsonError(error, 500, "GET /api/repositories/:id/activity failed");
  }
}
