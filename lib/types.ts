export type CrawlStatus = "pending" | "running" | "completed" | "completed_with_errors" | "failed";
export type ContributorStatus = "ok" | "no_commit" | "shallow" | "unavailable";

export type Repository = { id: string; url: string; owner: string; name: string; ownerEmail?: string | null; active: boolean; createdAt: string; };
export type Settings = { timezone: string; shallowThreshold: number; alertEmail: string; notificationsEnabled: boolean; };
export type RepositoryResult = { repositoryId: string; owner: string; name: string; status: CrawlStatus; commitCount: number; errorMessage: string | null; };
export type ContributorRepositorySummary = { repositoryId: string; owner: string; name: string; commitCount: number; };
export type ContributorSummary = { githubUsername: string; commitCount: number; latestCommitAt: string | null; additions: number | null; deletions: number | null; changedFiles: number | null; status: ContributorStatus; repositories: ContributorRepositorySummary[]; };
export type WeeklyReport = { id: string; weekStart: string; weekEnd: string; status: CrawlStatus; threshold: number; contributors: ContributorSummary[]; repositoryResults: RepositoryResult[]; errorSummary: string | null; notificationStatus: string; completedAt?: string | null; };
export type CommitFileChange = { filename: string; status: string | null; additions: number | null; deletions: number | null; changes: number | null; patch: string | null; };
export type CommitSummary = { sha: string; githubUsername: string; authorName: string | null; authorAvatarUrl: string | null; date: string | null; message: string; htmlUrl: string | null; };
export type CommitDetail = CommitSummary & { additions: number | null; deletions: number | null; changedFiles: number | null; files: CommitFileChange[]; };
export type WeeklyConsistency = { startDate: string; endDate: string; commitCount: number; };
export type ActivityRangePreference = { kind: "preset"; weeks: number } | { kind: "custom"; start: string; end: string };
export type RepositoryActivity = { repository: Repository; startDate: string; endDate: string; commits: CommitSummary[]; weeklyConsistency: WeeklyConsistency[]; savedRange: ActivityRangePreference | null; };
