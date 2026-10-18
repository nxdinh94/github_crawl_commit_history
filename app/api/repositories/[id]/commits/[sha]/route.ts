import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { repositories } from "@/db/schema";
import { GitHubApiError } from "@/lib/github";
import { createServerGitHubClient, errorMessage, jsonError, logError } from "@/lib/server";

export async function GET(_request: Request, context: { params: Promise<{ id: string; sha: string }> }) {
  try {
    const { id, sha } = await context.params;
    if (!/^[a-f0-9]{7,64}$/i.test(sha)) return Response.json({ error: "Invalid commit SHA." }, { status: 400 });
    const [repository] = await getDb().select().from(repositories).where(eq(repositories.id, decodeURIComponent(id))).limit(1);
    if (!repository) return Response.json({ error: "Repository not found." }, { status: 404 });
    const github = createServerGitHubClient();
    await github.assertPublicRepository(repository.owner, repository.name);
    const commit = await github.getCommitDetailsWithFiles(repository.owner, repository.name, sha);
    return Response.json({ repository, commit });
  } catch (error) {
    logError("GET /api/repositories/:id/commits/:sha failed", error);
    if (error instanceof GitHubApiError && (error.status === 403 || error.status === 429)) {
      return Response.json({ error: errorMessage(error) }, { status: 429 });
    }
    return jsonError(error, 500, "GET /api/repositories/:id/commits/:sha failed");
  }
}
