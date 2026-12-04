import { describe, expect, it, vi } from "vitest";
import { createGitHubClient } from "./github";

const timestamp = "2026-09-21T00:00:00Z";

function jsonResponse(body: unknown, headers?: HeadersInit, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

describe("GitHub REST client", () => {
  it("follows every commit pagination link and sends the configured API version", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input.toString());
      const page = Number(url.searchParams.get("page") ?? 1);
      const headers = new Headers(init?.headers);
      expect(headers.get("X-GitHub-Api-Version")).toBe("2026-03-10");
      expect(headers.get("Authorization")).toBe("Bearer test-token");
      const link = page < 31
        ? `<https://api.github.com/repos/teacher/project/commits?since=${encodeURIComponent(timestamp)}&until=${encodeURIComponent(timestamp)}&per_page=100&page=${page + 1}>; rel="next"`
        : undefined;
      return jsonResponse([{ sha: `commit-${page}` }], link ? { Link: link } : undefined);
    });
    const client = createGitHubClient({ token: "test-token", fetcher });

    const commits = await client.listCommits("teacher", "project", timestamp, timestamp);

    expect(commits).toHaveLength(31);
    expect(fetcher).toHaveBeenCalledTimes(31);
  });

  it("follows pagination links that use the numeric /repositories/:id form", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const page = Number(new URL(input.toString()).searchParams.get("page") ?? 1);
      const link = page < 3 ? `<https://api.github.com/repositories/1363386859/commits?per_page=100&page=${page + 1}>; rel="next"` : undefined;
      return jsonResponse([{ sha: `commit-${page}` }], link ? { Link: link } : undefined);
    });
    const client = createGitHubClient({ fetcher });

    const commits = await client.listCommits("Thuyan7", "EngCoach.", timestamp, timestamp);

    expect(commits.map((commit) => commit.sha)).toEqual(["commit-1", "commit-2", "commit-3"]);
  });

  it("rejects pagination links that leave the GitHub repository API", async () => {
    const fetcher = vi.fn(async () => jsonResponse([{ sha: "a" }], { Link: '<https://api.github.com/user/emails?page=2>; rel="next"' }));
    const client = createGitHubClient({ fetcher });

    await expect(client.listCommits("teacher", "project", timestamp, timestamp)).rejects.toThrow("invalid pagination URL");
  });

  it("counts changed files across pages and reuses cached commit details", async () => {
    const cache = new Map<string, { additions: number | null; deletions: number | null; changedFiles: number | null }>();
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input.toString());
      if (url.searchParams.get("page") === "2") {
        return jsonResponse({ files: [{ filename: "extra.ts" }, { filename: "readme.md" }] });
      }
      return jsonResponse({
        stats: { additions: 8, deletions: 3, total: 11 },
        files: Array.from({ length: 300 }, (_, index) => ({ filename: `file-${index}.ts` })),
      }, { Link: "<https://api.github.com/repos/teacher/project/commits/sha?page=2>; rel=\"next\"" });
    });
    const client = createGitHubClient({
      fetcher,
      cache: {
        async get(sha) { return cache.get(sha) ?? null; },
        async set(sha, details) { cache.set(sha, details); },
      },
    });

    expect(await client.getCommitDetails("teacher", "project", "sha")).toEqual({ additions: 8, deletions: 3, changedFiles: 302 });
    expect(await client.getCommitDetails("teacher", "project", "sha")).toEqual({ additions: 8, deletions: 3, changedFiles: 302 });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("returns full file changes, patches, and metadata while reusing the full-detail cache", async () => {
    const fullCache = new Map<string, Awaited<ReturnType<ReturnType<typeof createGitHubClient>["getCommitDetailsWithFiles"]>>>();
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-token");
      return jsonResponse({
        sha: "abc1234",
        html_url: "https://github.com/teacher/project/commit/abc1234",
        author: { login: "ada", avatar_url: "https://avatars.example/ada" },
        commit: { message: "Add detail view", author: { name: "Ada Lovelace", date: timestamp } },
        stats: { additions: 8, deletions: 3 },
        files: [{ filename: "src/app.ts", status: "modified", additions: 8, deletions: 3, changes: 11, patch: "@@ -1 +1 @@" }],
      });
    });
    const client = createGitHubClient({
      token: "test-token",
      fetcher,
      cache: {
        async get() { return null; },
        async set() { return undefined; },
        async getFull(sha) { return fullCache.get(sha) ?? null; },
        async setFull(sha, details) { fullCache.set(sha, details); },
      },
    });

    const first = await client.getCommitDetailsWithFiles("teacher", "project", "abc1234");
    const second = await client.getCommitDetailsWithFiles("teacher", "project", "abc1234");
    expect(first.message).toBe("Add detail view");
    expect(first.files[0]?.patch).toBe("@@ -1 +1 @@");
    expect(second).toEqual(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("retries transient rate limits using Retry-After", async () => {
    const sleep = vi.fn(async () => undefined);
    const fetcher = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ message: "You have exceeded a secondary rate limit." }, { "Retry-After": "1" }, 403))
      .mockResolvedValueOnce(jsonResponse([]));
    const client = createGitHubClient({ fetcher, sleep });

    expect(await client.listCommits("teacher", "project", timestamp, timestamp)).toEqual([]);
    expect(sleep).toHaveBeenCalledWith(1000);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("keeps the commit record when its details endpoint fails", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input.toString());
      if (url.pathname === "/repos/teacher/project") return jsonResponse({ private: false });
      if (url.pathname.endsWith("/commits")) {
        return jsonResponse([{ sha: "missing-stats", author: { login: "ada" }, commit: { author: { date: timestamp } } }]);
      }
      return jsonResponse({ message: "Not Found" }, undefined, 404);
    });
    const client = createGitHubClient({ fetcher });

    const result = await client.collectCommits("teacher", "project", timestamp, timestamp);

    expect(result.commits).toHaveLength(1);
    expect(result.commits[0].githubUsername).toBe("ada");
    expect(result.commits[0].stats).toBeNull();
    expect(result.errors).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("refuses private repositories even when a configured token can read them", async () => {
    const fetcher = vi.fn(async () => jsonResponse({ private: true }));
    const client = createGitHubClient({ token: "token-with-private-access", fetcher });

    await expect(client.collectCommits("teacher", "private-project", timestamp, timestamp))
      .rejects.toThrow("is not public and cannot be scanned");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
