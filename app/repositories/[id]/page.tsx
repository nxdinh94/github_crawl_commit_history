"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowUpRight, ChevronDown, Copy, FileDiff, GitCommitHorizontal, LoaderCircle, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Avatar, EmptyState, PageHeader, Panel, SkeletonRows } from "@/components/workspace/ui";
import { apiRequest, errorText, logClientError } from "@/components/workspace/workspace-provider";
import { formatDate, formatNumber, formatRange, formatShortDate, parseDate, plural } from "@/lib/format";
import type { ActivityRangePreference, CommitDetail, CommitSummary, RepositoryActivity } from "@/lib/types";
import { cn } from "@/lib/utils";

type Range = { start: string; end: string };
const PRESETS = [4, 8, 12, 26] as const;

function isoDay(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function presetRange(weeks: number): Range {
  const today = new Date();
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) - (weeks - 1) * 7);
  return { start: isoDay(monday), end: isoDay(today) };
}
function shortMessage(message: string) { return message.split("\n")[0] || "(no commit message)"; }

export default function RepositoryDetailPage() {
  const params = useParams<{ id: string }>();
  const repositoryId = decodeURIComponent(params.id);
  const [activity, setActivity] = useState<RepositoryActivity | null>(null);
  const [draft, setDraft] = useState<Range>({ start: "", end: "" });
  const [preset, setPreset] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [author, setAuthor] = useState<string | null>(null);

  const load = useCallback(async (range?: Range) => {
    setLoading(true);
    setError(null);
    try {
      const query = range ? `?start=${encodeURIComponent(range.start)}&end=${encodeURIComponent(range.end)}` : "";
      const result = await apiRequest<RepositoryActivity>(`/api/repositories/${encodeURIComponent(repositoryId)}/activity${query}`);
      setActivity(result);
      setDraft({ start: result.startDate, end: result.endDate });
      if (!range) setPreset(result.savedRange?.kind === "preset" ? result.savedRange.weeks : null);
      setAuthor(null);
    } catch (requestError) {
      setError(errorText(requestError));
    } finally { setLoading(false); }
  }, [repositoryId]);

  // Remember the chosen range in the database so every repository page and device opens with it.
  const choose = useCallback((saved: ActivityRangePreference, range: Range) => {
    setPreset(saved.kind === "preset" ? saved.weeks : null);
    void load(range);
    apiRequest("/api/preferences/activity-range", { method: "PUT", body: JSON.stringify(saved) }).catch((saveError) => {
      logClientError("Saving the activity range failed", saveError);
      toast.error("Range not saved", { description: errorText(saveError) });
    });
  }, [load]);

  // Fetch the saved (or default) window once the page mounts.
  useEffect(() => { void load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect

  const authors = useMemo(() => {
    const map = new Map<string, { username: string; avatar: string | null; count: number }>();
    for (const commit of activity?.commits ?? []) {
      const entry = map.get(commit.githubUsername) ?? { username: commit.githubUsername, avatar: commit.authorAvatarUrl, count: 0 };
      entry.count += 1;
      map.set(commit.githubUsername, entry);
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [activity]);

  const commits = useMemo(() => (activity?.commits ?? []).filter((commit) => !author || commit.githubUsername === author), [activity, author]);
  const groups = useMemo(() => {
    const byDay = new Map<string, CommitSummary[]>();
    for (const commit of commits) {
      const date = parseDate(commit.date);
      const key = date ? isoDay(date) : "unknown";
      byDay.set(key, [...(byDay.get(key) ?? []), commit]);
    }
    return [...byDay.entries()];
  }, [commits]);

  const back = <Link href="/repositories" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-ink"><ArrowLeft className="size-4" />Repositories</Link>;

  if (error && !activity) {
    return <>{back}<div className="card"><EmptyState icon={AlertTriangle} title="Repository activity unavailable" action={<Button variant="outline" size="sm" onClick={() => void load(draft.start && draft.end ? draft : undefined)}><RotateCw />Try again</Button>}>{error}</EmptyState></div></>;
  }

  const weeks = activity?.weeklyConsistency ?? [];
  const maxWeek = Math.max(1, ...weeks.map((week) => week.commitCount));
  const activeWeeks = weeks.filter((week) => week.commitCount > 0).length;

  return (
    <>
      {back}
      <PageHeader title={activity ? activity.repository.name : "Loading…"}
        meta={activity ? <span>{activity.repository.owner}</span> : null}
        description="Commits, file changes, and the week-by-week rhythm of this repository."
        actions={activity ? <Button variant="outline" size="sm" asChild><a href={activity.repository.url} target="_blank" rel="noreferrer">Open on GitHub <ArrowUpRight /></a></Button> : null} />

      {/* Range controls */}
      <form className="card mb-6 flex flex-col gap-3 p-3 md:flex-row md:items-center" onSubmit={(event) => { event.preventDefault(); if (draft.start && draft.end) choose({ kind: "custom", start: draft.start, end: draft.end }, draft); }}>
        <div role="group" aria-label="Quick ranges" className="inline-flex self-start rounded-lg border border-line bg-sunken p-0.5">
          {PRESETS.map((weeksBack) => (
            <button key={weeksBack} type="button" aria-pressed={preset === weeksBack} disabled={loading}
              onClick={() => choose({ kind: "preset", weeks: weeksBack }, presetRange(weeksBack))}
              className={cn("rounded-md px-2.5 py-1 text-[13px] font-medium text-muted-foreground hover:text-ink", preset === weeksBack && "bg-surface text-ink shadow-card")}>
              {weeksBack}w
            </button>
          ))}
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-2 text-[13px]">
          <label className="flex items-center gap-2"><span className="text-muted-foreground">From</span>
            <input type="date" required value={draft.start} max={draft.end || undefined} onChange={(event) => setDraft({ ...draft, start: event.target.value })} className="h-9 rounded-md border border-line-strong bg-surface px-2 text-ink" />
          </label>
          <label className="flex items-center gap-2"><span className="text-muted-foreground">to</span>
            <input type="date" required value={draft.end} min={draft.start || undefined} onChange={(event) => setDraft({ ...draft, end: event.target.value })} className="h-9 rounded-md border border-line-strong bg-surface px-2 text-ink" />
          </label>
          <Button type="submit" variant="outline" size="sm" disabled={loading || !draft.start || !draft.end || (activity?.startDate === draft.start && activity?.endDate === draft.end)}>Apply</Button>
        </div>
        {loading && activity ? <span className="flex items-center gap-2 text-[13px] text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Loading…</span> : null}
      </form>
      {error && activity ? <p role="alert" className="mb-4 flex items-center gap-2 text-[14px] text-alert"><AlertTriangle className="size-4" />{error}</p> : null}

      {!activity ? <div className="card"><SkeletonRows rows={6} /></div> : (
        <div className={cn("grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]", loading && "opacity-60 transition-opacity")}>
          <Panel title={author ? `${plural(commits.length, "commit")} by ${author}` : plural(activity.commits.length, "commit")}
            description={formatRange(activity.startDate, activity.endDate)}
            actions={author ? <Button variant="ghost" size="sm" onClick={() => setAuthor(null)}>Show everyone</Button> : null}>
            {groups.length ? (
              <div className="border-t border-line">
                {groups.map(([day, dayCommits]) => (
                  <section key={day} aria-label={day === "unknown" ? "Unknown date" : formatDate(day)}>
                    <h3 className="sticky top-14 z-[1] border-b border-line bg-sunken/90 px-5 py-1.5 text-[12px] font-semibold text-muted-foreground backdrop-blur">
                      {day === "unknown" ? "Unknown date" : new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric" }).format(parseDate(`${day}T12:00:00`) ?? new Date())}
                    </h3>
                    <ul className="divide-y divide-line">{dayCommits.map((commit) => <CommitRow key={commit.sha} repositoryId={repositoryId} commit={commit} />)}</ul>
                  </section>
                ))}
              </div>
            ) : <EmptyState compact icon={GitCommitHorizontal} title="No commits in this window">Try a wider date range.</EmptyState>}
          </Panel>

          <div className="space-y-6 xl:sticky xl:top-20">
            <Panel title="Consistency" description={`${activeWeeks} of ${plural(weeks.length, "week")} had commits`}>
              <div className="border-t border-line p-5">
                <ol className="grid grid-cols-[repeat(auto-fill,minmax(22px,1fr))] gap-1.5" aria-label="Commits per week">
                  {weeks.map((week) => {
                    const level = week.commitCount === 0 ? 0 : Math.max(1, Math.ceil((week.commitCount / maxWeek) * 3));
                    const label = `Week of ${formatShortDate(week.startDate)}: ${plural(week.commitCount, "commit")}`;
                    return <li key={week.startDate} tabIndex={0} title={label} aria-label={label} className={cn("aspect-square rounded-[5px]", `heat-${level}`)} />;
                  })}
                </ol>
                {weeks.length ? <div className="mt-2 flex justify-between text-[12px] text-muted-foreground"><span>{formatShortDate(weeks[0].startDate)}</span><span>{formatShortDate(weeks[weeks.length - 1].endDate)}</span></div> : null}
                <div className="mt-3 flex items-center justify-end gap-1 text-[12px] text-muted-foreground" aria-hidden="true">Less{[0, 1, 2, 3].map((level) => <i key={level} className={cn("size-3 rounded-[3px]", `heat-${level}`)} />)}More</div>
              </div>
            </Panel>

            <Panel title="Contributors" description={authors.length ? "Click to filter commits" : undefined}>
              {authors.length ? (
                <ul className="border-t border-line py-1">
                  {authors.map((entry) => (
                    <li key={entry.username}>
                      <button type="button" aria-pressed={author === entry.username} onClick={() => setAuthor(author === entry.username ? null : entry.username)}
                        className={cn("flex w-full items-center gap-3 px-5 py-2 text-left hover:bg-sunken", author === entry.username && "bg-brand-soft hover:bg-brand-soft")}>
                        <Avatar username={entry.username} src={entry.avatar} size={26} />
                        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{entry.username}</span>
                        <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-sunken" aria-hidden="true"><span className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${(entry.count / authors[0].count) * 100}%` }} /></span>
                        <span className="tabular w-8 text-right text-[13px] text-muted-foreground">{entry.count}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="border-t border-line px-5 py-4 text-[14px] text-muted-foreground">Nobody committed in this window.</p>}
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}

function CommitRow({ repositoryId, commit }: { repositoryId: string; commit: CommitSummary }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (!next || detail || loading) return;
    setLoading(true); setError(null);
    try {
      const result = await apiRequest<{ commit: CommitDetail }>(`/api/repositories/${encodeURIComponent(repositoryId)}/commits/${encodeURIComponent(commit.sha)}`);
      setDetail(result.commit);
    } catch (requestError) { setError(errorText(requestError)); } finally { setLoading(false); }
  };
  const time = parseDate(commit.date);
  const body = commit.message.split("\n").slice(1).join("\n").trim();

  return (
    <li>
      <div className="flex items-start gap-3 px-5 py-3">
        <Avatar username={commit.githubUsername} src={commit.authorAvatarUrl} size={28} />
        <button type="button" onClick={() => void toggle()} aria-expanded={open} className="group min-w-0 flex-1 text-left">
          <span className="block font-medium text-ink group-hover:text-brand">{shortMessage(commit.message)}</span>
          <span className="block text-[13px] text-muted-foreground">
            <span className="font-medium text-ink-soft">{commit.githubUsername}</span>
            {time ? <> · {new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(time)}</> : null}
            {body ? " · has description" : ""}
          </span>
        </button>
        <button type="button" title="Copy full SHA" onClick={() => { void navigator.clipboard?.writeText(commit.sha).then(() => toast.success("Commit SHA copied")); }}
          className="hidden shrink-0 items-center gap-1 rounded-md border border-line px-1.5 py-0.5 font-mono text-[12px] text-muted-foreground hover:border-line-strong hover:text-ink sm:inline-flex">
          {commit.sha.slice(0, 7)}<Copy className="size-3" />
        </button>
        <button type="button" onClick={() => void toggle()} aria-label={open ? "Hide file changes" : "Show file changes"} className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-sunken hover:text-ink">
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      {open ? (
        <div className="space-y-3 px-5 pb-4 sm:pl-[60px]">
          {body ? <pre className="rounded-lg bg-sunken p-3 font-sans text-[13px] whitespace-pre-wrap text-ink-soft">{body}</pre> : null}
          {loading ? <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Loading file changes…</p>
            : error ? <p className="flex items-center gap-2 text-[13px] text-alert"><AlertTriangle className="size-4" />{error}</p>
            : detail ? (
              <>
                <div className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                  <span className="text-ink-soft">{plural(detail.changedFiles ?? detail.files.length, "file")} changed</span>
                  <span className="font-medium text-add">+{formatNumber(detail.additions)}</span>
                  <span className="font-medium text-del">−{formatNumber(detail.deletions)}</span>
                  {commit.htmlUrl ? <a href={commit.htmlUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-brand hover:underline">View on GitHub <ArrowUpRight className="size-3" /></a> : null}
                </div>
                {detail.files.length ? detail.files.map((file) => <FileDiffView key={file.filename} file={file} />)
                  : <p className="flex items-center gap-2 text-[13px] text-muted-foreground"><FileDiff className="size-4" />GitHub didn&apos;t return file details for this commit.</p>}
              </>
            ) : null}
        </div>
      ) : null}
    </li>
  );
}

function FileDiffView({ file }: { file: CommitDetail["files"][number] }) {
  const [open, setOpen] = useState((file.patch?.split("\n").length ?? 0) <= 60);
  const statusTone = file.status === "added" ? "bg-ok-soft text-ok" : file.status === "removed" ? "bg-alert-soft text-alert" : "bg-sunken text-muted-foreground";
  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} disabled={!file.patch} className="flex w-full items-center gap-2 bg-surface px-3 py-2 text-left enabled:hover:bg-sunken">
        <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90", !file.patch && "invisible")} />
        <span className={cn("rounded px-1.5 py-px text-[11px] font-semibold capitalize", statusTone)}>{file.status ?? "changed"}</span>
        <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink" title={file.filename}>{file.filename}</code>
        <span className="tabular shrink-0 text-[12px]"><span className="text-add">+{formatNumber(file.additions)}</span> <span className="text-del">−{formatNumber(file.deletions)}</span></span>
      </button>
      {open && file.patch ? (
        <pre className="diff">{file.patch.split("\n").map((line, index) => (
          <span key={index} className={line.startsWith("@@") ? "d-hunk" : line.startsWith("+") ? "d-add" : line.startsWith("-") ? "d-del" : undefined}>{line || " "}</span>
        ))}</pre>
      ) : !file.patch ? <p className="border-t border-line bg-sunken px-3 py-2 text-[12px] text-muted-foreground">Patch unavailable (binary or too large).</p> : null}
    </div>
  );
}
