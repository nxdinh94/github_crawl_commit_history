"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowUpRight, CalendarDays, ChevronDown, FileDiff, GitCommitHorizontal, LoaderCircle } from "lucide-react";
import type { CommitDetail, CommitSummary, RepositoryActivity } from "@/lib/types";

function formatDate(value: string | null) {
  if (!value) return "Unknown date";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

function formatDateTime(value: string | null) {
  if (!value) return "Unknown date";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function formatNumber(value: number | null) {
  return value === null ? "—" : new Intl.NumberFormat("en-US").format(value);
}

function shortMessage(message: string) {
  return message.split("\n")[0] || "(no commit message)";
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { headers: { "Content-Type": "application/json" } });
  const payload = await response.json().catch(() => null) as { error?: string } | T | null;
  if (!response.ok) throw new Error(payload && typeof payload === "object" && "error" in payload ? payload.error || "Request failed." : "Request failed.");
  return payload as T;
}

export default function RepositoryDetailPage() {
  const params = useParams<{ id: string }>();
  const repositoryId = params.id;
  const [activity, setActivity] = useState<RepositoryActivity | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSha, setExpandedSha] = useState<string | null>(null);
  const [detailBySha, setDetailBySha] = useState<Record<string, CommitDetail>>({});
  const [detailLoading, setDetailLoading] = useState<string | null>(null);
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});

  const loadActivity = useCallback(async (range?: { start: string; end: string }) => {
    setLoading(true);
    setError(null);
    try {
      const query = range ? `?start=${encodeURIComponent(range.start)}&end=${encodeURIComponent(range.end)}` : "";
      const result = await fetchJson<RepositoryActivity>(`/api/repositories/${encodeURIComponent(repositoryId)}/activity${query}`);
      setActivity(result);
      setStartDate(result.startDate);
      setEndDate(result.endDate);
      setExpandedSha(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Repository activity could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [repositoryId]);

  useEffect(() => { void loadActivity(); }, [loadActivity]);

  const toggleCommit = async (commit: CommitSummary) => {
    if (expandedSha === commit.sha) {
      setExpandedSha(null);
      return;
    }
    setExpandedSha(commit.sha);
    if (detailBySha[commit.sha] || detailLoading === commit.sha) return;
    setDetailLoading(commit.sha);
    setDetailErrors((current) => ({ ...current, [commit.sha]: "" }));
    try {
      const result = await fetchJson<{ commit: CommitDetail }>(`/api/repositories/${encodeURIComponent(repositoryId)}/commits/${encodeURIComponent(commit.sha)}`);
      setDetailBySha((current) => ({ ...current, [commit.sha]: result.commit }));
    } catch (requestError) {
      setDetailErrors((current) => ({ ...current, [commit.sha]: requestError instanceof Error ? requestError.message : "Commit details could not be loaded." }));
    } finally {
      setDetailLoading(null);
    }
  };

  const maxWeeklyCount = useMemo(() => Math.max(...(activity?.weeklyConsistency.map((item) => item.commitCount) ?? [0]), 1), [activity]);

  return <main className="repository-detail-page">
    <div className="repository-detail-wrap">
      <Link href="/" className="back-link"><ArrowLeft size={14} /> Back to workspace</Link>
      {loading ? <DetailLoading /> : error ? <DetailError message={error} onRetry={() => void loadActivity(startDate && endDate ? { start: startDate, end: endDate } : undefined)} /> : activity ? <>
        <header className="repository-detail-header">
          <div>
            <p className="eyebrow">Repository activity</p>
            <h1>{activity.repository.owner}/{activity.repository.name}</h1>
            <p className="repository-detail-description">Read-only commit history and weekly contribution rhythm for this public repository.</p>
          </div>
          <a className="repository-source-link" href={activity.repository.url} target="_blank" rel="noreferrer">Open on GitHub <ArrowUpRight size={14} /></a>
        </header>
        <form className="repository-range-bar" onSubmit={(event) => { event.preventDefault(); if (startDate && endDate) void loadActivity({ start: startDate, end: endDate }); }}>
          <div className="range-label"><CalendarDays size={15} /><span>Commit window</span></div>
          <label>From<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required /></label>
          <span className="range-separator">to</span>
          <label>Through<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} required /></label>
          <button type="submit" className="range-submit" disabled={!startDate || !endDate || loading}>Apply range</button>
        </form>
        <div className="repository-detail-grid">
          <section className="panel commit-history-panel">
            <div className="panel-heading"><div><p className="eyebrow">Commit history</p><h2>{activity.commits.length} {activity.commits.length === 1 ? "commit" : "commits"}</h2></div><span className="panel-meta">{formatDate(activity.startDate)} — {formatDate(activity.endDate)}</span></div>
            {activity.commits.length ? <div className="commit-list">{activity.commits.map((commit) => <CommitRow key={commit.sha} commit={commit} detail={detailBySha[commit.sha]} expanded={expandedSha === commit.sha} loading={detailLoading === commit.sha} error={detailErrors[commit.sha]} onToggle={() => void toggleCommit(commit)} />)}</div> : <div className="empty-state repository-empty"><div className="empty-orbit"><GitCommitHorizontal size={22} /></div><strong>No commits in this window</strong><span>Try a wider date range or check the repository’s public history.</span></div>}
          </section>
          <ConsistencyPanel activity={activity} maxWeeklyCount={maxWeeklyCount} />
        </div>
      </> : null}
    </div>
  </main>;
}

function CommitRow({ commit, detail, expanded, loading, error, onToggle }: { commit: CommitSummary; detail?: CommitDetail; expanded: boolean; loading: boolean; error?: string; onToggle: () => void }) {
  return <article className={`commit-card ${expanded ? "commit-card-expanded" : ""}`}>
    <button className="commit-card-trigger" onClick={onToggle} aria-expanded={expanded}>
      <span className="commit-card-icon"><GitCommitHorizontal size={16} /></span>
      <span className="commit-card-main"><strong>{shortMessage(commit.message)}</strong><span>{commit.githubUsername}{commit.authorName ? ` · ${commit.authorName}` : ""}</span></span>
      <span className="commit-card-meta"><span>{formatDateTime(commit.date)}</span><code>{commit.sha.slice(0, 7)}</code></span>
      <ChevronDown size={16} className={`commit-chevron ${expanded ? "commit-chevron-open" : ""}`} />
    </button>
    {expanded ? <div className="commit-card-details">{loading ? <div className="commit-detail-loading"><LoaderCircle size={15} className="spin" /> Loading file changes…</div> : error ? <div className="commit-detail-error"><AlertTriangle size={15} />{error}</div> : detail ? <>
      <div className="commit-stat-strip"><span><strong>{formatNumber(detail.changedFiles)}</strong> files</span><span className="additions">+{formatNumber(detail.additions)}</span><span className="deletions">-{formatNumber(detail.deletions)}</span>{commit.htmlUrl ? <a href={commit.htmlUrl} target="_blank" rel="noreferrer">View commit <ArrowUpRight size={12} /></a> : null}</div>
      {detail.files.length ? <div className="file-change-list">{detail.files.map((file) => <div className="file-change" key={`${commit.sha}-${file.filename}`}><div className="file-change-heading"><span className={`file-status file-status-${file.status ?? "changed"}`}>{file.status ?? "changed"}</span><code>{file.filename}</code><span className="file-change-count">+{formatNumber(file.additions)} / -{formatNumber(file.deletions)}</span></div>{file.patch ? <pre className="diff-block"><code>{file.patch}</code></pre> : <p className="diff-unavailable"><FileDiff size={13} /> Patch unavailable for this file.</p>}</div>)}</div> : <p className="diff-unavailable"><FileDiff size={13} /> GitHub did not return file details for this commit.</p>}
    </> : null}</div> : null}
  </article>;
}

function ConsistencyPanel({ activity, maxWeeklyCount }: { activity: RepositoryActivity; maxWeeklyCount: number }) {
  return <aside className="panel consistency-panel"><div className="panel-heading"><div><p className="eyebrow">Weekly rhythm</p><h2>Commit Consistency</h2></div><span className="panel-meta">{activity.weeklyConsistency.length} weeks</span></div><div className="consistency-summary"><strong>{activity.commits.length}</strong><span>commits across the selected window</span></div><div className="consistency-list">{activity.weeklyConsistency.map((week) => <div className="consistency-row" key={week.startDate}><div className="consistency-week"><span>{formatDate(week.startDate)}</span><span>{formatDate(week.endDate)}</span></div><div className="consistency-track"><span style={{ width: `${Math.max((week.commitCount / maxWeeklyCount) * 100, week.commitCount ? 8 : 0)}%` }} /></div><strong className="consistency-count">{week.commitCount}</strong></div>)}</div><div className="consistency-footer"><span>Weeks run Monday to Sunday</span><span>Empty weeks stay visible</span></div></aside>;
}

function DetailLoading() { return <div className="detail-state"><LoaderCircle size={24} className="spin" /><strong>Loading repository activity…</strong><span>Reading the selected GitHub history.</span></div>; }
function DetailError({ message, onRetry }: { message: string; onRetry: () => void }) { return <div className="detail-state detail-state-error"><AlertTriangle size={24} /><strong>Repository activity unavailable</strong><span>{message}</span><button className="range-submit" onClick={onRetry}>Try again</button></div>; }
