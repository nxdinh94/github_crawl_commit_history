import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { repositories } from "@/db/schema";
import { errorMessage, getLatestReport, getRepositoryOwnerCommitCount, jsonError, logError, sendRepositoryReminderEmail } from "@/lib/server";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const repositoryId = decodeURIComponent(id);
    const [repository] = await getDb().select().from(repositories).where(eq(repositories.id, repositoryId)).limit(1);
    if (!repository) return Response.json({ error: "Repository not found." }, { status: 404 });
    if (!repository.ownerEmail) return Response.json({ error: "No owner email was found in the repository's latest commit patch." }, { status: 400 });

    const report = await getLatestReport();
    if (!report) return Response.json({ error: "Run a crawl before sending a reminder." }, { status: 409 });
    const result = report.repositoryResults.find((item) => item.repositoryId === repository.id);
    if (!result) return Response.json({ error: "This repository is not included in the latest report." }, { status: 409 });
    if (result.status !== "completed") return Response.json({ error: "The latest repository crawl did not complete, so no reminder was sent." }, { status: 409 });
    if (getRepositoryOwnerCommitCount(report, repository.id, repository.owner) > 0) return Response.json({ error: "The repository owner has commits in the current report window." }, { status: 409 });

    const delivery = await sendRepositoryReminderEmail(repository, report);
    if (delivery.status !== "sent") return Response.json({ error: delivery.reason }, { status: 503 });
    return Response.json({ ok: true, recipient: delivery.recipient, weekStart: report.weekStart, weekEnd: report.weekEnd });
  } catch (error) {
    logError("POST /api/repositories/:id/remind failed", error);
    return jsonError(errorMessage(error), 500, "POST /api/repositories/:id/remind failed");
  }
}
