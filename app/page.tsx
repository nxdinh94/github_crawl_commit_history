"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ArrowRight, Check, CircleCheckBig, GitCommitHorizontal, LoaderCircle, Play, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContributorTable, StudentSheet, type ContributorFilter } from "@/components/workspace/contributor-table";
import { Avatar, Callout, Dot, EmptyState, PageHeader, Panel, SkeletonRows, StatusBadge } from "@/components/workspace/ui";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { formatCompact, formatNumber, formatRange, formatRelative, plural, statusMeta } from "@/lib/format";
import type { ContributorSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function OverviewPage() {
  const { report, repositories, roster, settings, loading, loaded, runCrawl, crawling } = useWorkspace();
  const [filter, setFilter] = useState<ContributorFilter>("all");
  const [selected, setSelected] = useState<ContributorSummary | null>(null);

  const contributors = report?.contributors ?? [];
  const followUp = contributors.filter((item) => item.status !== "ok").sort((a, b) => statusMeta[a.status].rank - statusMeta[b.status].rank);
  const threshold = report?.threshold || settings.shallowThreshold;
  const missingRepos = report ? repositories.filter((repo) => !report.repositoryResults.some((result) => result.repositoryId === repo.id)) : [];
  const failedRepos = report?.repositoryResults.filter((item) => item.status !== "completed") ?? [];

  if (!loaded && loading) return <OverviewSkeleton />;

  if (!report) {
    return (
      <>
        <PageHeader title="Welcome to Commit Watch" description="Track who's committing to your class repositories each week, and catch students who need a nudge early." />
        <SetupChecklist repoCount={repositories.length} rosterCount={roster.length} onRunCrawl={runCrawl} crawling={crawling} />
      </>
    );
  }

  const totalCommits = contributors.reduce((sum, item) => sum + item.commitCount, 0);
  const totalLines = contributors.reduce((sum, item) => sum + (item.additions ?? 0) + (item.deletions ?? 0), 0);
  const scanned = report.repositoryResults.filter((item) => item.status === "completed").length;
  const counts = { no_commit: 0, shallow: 0, unavailable: 0 } as Record<string, number>;
  followUp.forEach((item) => { counts[item.status] += 1; });

  return (
    <>
      <PageHeader
        meta={<><span className="font-medium text-ink-soft">Report week</span><span className="tabular">{formatRange(report.weekStart, report.weekEnd)}</span><span aria-hidden="true">·</span><span>{settings.timezone}</span></>}
        title="Weekly overview"
        description={followUp.length ? `${plural(followUp.length, "student")} ${followUp.length === 1 ? "needs" : "need"} a follow-up this week.` : contributors.length ? "Everyone met the threshold this week. Nice." : "No activity was recorded in this report window."}
        actions={<Button variant="outline" size="sm" asChild><Link href="/reports">All reports <ArrowRight /></Link></Button>}
      />

      <div className="space-y-3 empty:hidden">
        {missingRepos.length ? (
          <Callout tone="warn" icon={AlertTriangle} title={`${plural(missingRepos.length, "repository", "repositories")} ${missingRepos.length === 1 ? "isn't" : "aren't"} in this report`}
            action={<Button size="sm" onClick={() => void runCrawl()} disabled={crawling}>{crawling ? <LoaderCircle className="animate-spin" /> : <Play />}Run crawl</Button>}>
            {missingRepos.slice(0, 3).map((repo) => `${repo.owner}/${repo.name}`).join(", ")}{missingRepos.length > 3 ? ` and ${missingRepos.length - 3} more` : ""} {missingRepos.length === 1 ? "was" : "were"} added after the last crawl.
          </Callout>
        ) : null}
        {!roster.length ? (
          <Callout icon={Users} title="Add your class roster to catch students with zero commits"
            action={<Button variant="outline" size="sm" asChild><Link href="/students">Add roster</Link></Button>}>
            Without a roster, only people who committed appear here — absent students stay invisible.
          </Callout>
        ) : null}
      </div>

      {/* Key numbers */}
      <dl className="card my-6 grid grid-cols-2 divide-line lg:grid-cols-4 lg:divide-x [&>div]:p-4 sm:[&>div]:p-5 max-lg:[&>div:nth-child(-n+2)]:border-b max-lg:[&>div:nth-child(odd)]:border-r">
        <Stat label="Students" value={formatNumber(contributors.length)} sub={roster.length ? `${roster.length} on roster` : "Committers only"} />
        <Stat label="Need follow-up" value={formatNumber(followUp.length)} tone={followUp.length ? "alert" : "ok"}
          sub={followUp.length ? Object.entries(counts).filter(([, n]) => n).map(([status, n]) => `${n} ${statusMeta[status as keyof typeof statusMeta].label.toLowerCase()}`).join(" · ") : "All on track"} />
        <Stat label="Commits" value={formatNumber(totalCommits)} sub={`${formatCompact(totalLines)} lines changed`} />
        <Stat label="Repositories scanned" value={`${scanned}/${report.repositoryResults.length}`} tone={failedRepos.length ? "warn" : undefined} sub={failedRepos.length ? `${failedRepos.length} failed` : `Crawled ${formatRelative(report.completedAt)}`} />
      </dl>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel id="students" title="Students" description={`Threshold: ${formatNumber(threshold)} changed lines per week`} bodyClassName="pb-0">
          <ContributorTable contributors={contributors} threshold={threshold} filter={filter} onFilterChange={setFilter}
            emptyHint={<EmptyState compact icon={GitCommitHorizontal} title="No commits this week">The crawl finished for {plural(report.repositoryResults.length, "repository", "repositories")}, but GitHub returned no commits between {formatRange(report.weekStart, report.weekEnd)}.</EmptyState>} />
        </Panel>

        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-1">
          <Panel title="Follow-up queue" description={followUp.length ? "Sorted by urgency" : undefined}
            actions={followUp.length > 5 ? <Button variant="ghost" size="sm" onClick={() => { setFilter("review"); document.getElementById("students")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>See all</Button> : null}>
            {followUp.length ? (
              <ul className="divide-y divide-line border-t border-line">
                {followUp.slice(0, 5).map((item) => (
                  <li key={item.githubUsername}>
                    <button type="button" onClick={() => setSelected(item)} aria-haspopup="dialog" className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-sunken">
                      <Avatar username={item.githubUsername} size={30} />
                      <span className="min-w-0 flex-1 truncate font-medium text-ink">{item.githubUsername}</span>
                      <StatusBadge status={item.status} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-3 border-t border-line px-5 py-5 text-[14px] text-ok">
                <CircleCheckBig className="size-5" /><span className="text-ink-soft">{contributors.length ? "No one needs a follow-up." : "Nothing to review yet."}</span>
              </div>
            )}
          </Panel>

          <Panel title="Repositories" actions={<Button variant="ghost" size="sm" asChild><Link href="/repositories">Manage</Link></Button>}>
            <ul className="divide-y divide-line border-t border-line">
              {repositories.map((repo) => {
                const result = report.repositoryResults.find((item) => item.repositoryId === repo.id);
                const tone = !result ? "neutral" : result.status === "completed" ? (result.commitCount ? "ok" : "warn") : "alert";
                const label = !result ? "Not crawled yet" : result.status !== "completed" ? (result.errorMessage || "Crawl failed") : result.commitCount ? plural(result.commitCount, "commit") : "No commits";
                return (
                  <li key={repo.id}>
                    <Link href={`/repositories/${encodeURIComponent(repo.id)}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-sunken">
                      <Dot tone={tone} />
                      <span className="min-w-0 flex-1 truncate text-[14px]"><span className="text-muted-foreground">{repo.owner}/</span><span className="font-medium text-ink">{repo.name}</span></span>
                      <span className={cn("max-w-[45%] shrink-0 truncate text-[13px] tabular", tone === "alert" ? "text-alert" : "text-muted-foreground")} title={label}>{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      </div>

      <StudentSheet contributor={selected} threshold={threshold} onClose={() => setSelected(null)} />
    </>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "alert" | "ok" | "warn" }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] font-medium text-muted-foreground">{label}</dt>
      <dd className={cn("tabular mt-1 text-[28px] leading-none font-semibold text-ink", tone === "alert" && "text-alert", tone === "warn" && "text-warn")}>{value}</dd>
      {sub ? <dd className="mt-2 truncate text-[13px] text-muted-foreground" title={sub}>{sub}</dd> : null}
    </div>
  );
}

function SetupChecklist({ repoCount, rosterCount, onRunCrawl, crawling }: { repoCount: number; rosterCount: number; onRunCrawl: () => Promise<void>; crawling: boolean }) {
  const steps = [
    { done: repoCount > 0, title: "Add class repositories", body: repoCount ? `${plural(repoCount, "public repository", "public repositories")} monitored.` : "Paste the public GitHub repositories your students commit to.", action: <Button variant={repoCount ? "outline" : "default"} size="sm" asChild><Link href="/repositories">{repoCount ? "Manage" : <><Plus />Add repositories</>}</Link></Button> },
    { done: rosterCount > 0, title: "Import your class roster", optional: true, body: rosterCount ? `${plural(rosterCount, "student")} on the roster.` : "List GitHub usernames so students with zero commits are flagged too.", action: <Button variant="outline" size="sm" asChild><Link href="/students">{rosterCount ? "Edit roster" : "Add students"}</Link></Button> },
    { done: false, title: "Run your first crawl", body: "Reads last Monday–Sunday's commits and builds the weekly report.", action: <Button size="sm" onClick={() => void onRunCrawl()} disabled={!repoCount || crawling}>{crawling ? <LoaderCircle className="animate-spin" /> : <Play />}{crawling ? "Crawling…" : "Run crawl"}</Button> },
  ];
  const firstOpen = steps.findIndex((step) => !step.done);
  return (
    <Panel title="Get set up" description={`${steps.filter((step) => step.done).length} of ${steps.length} steps complete`}>
      <ol className="divide-y divide-line border-t border-line">
        {steps.map((step, index) => (
          <li key={step.title} className={cn("flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center", index === firstOpen && "bg-brand-soft/40")}>
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border text-[13px] font-semibold", step.done ? "border-ok bg-ok text-white dark:text-[#0e1117]" : index === firstOpen ? "border-brand text-brand" : "border-line-strong text-muted-foreground")}>
              {step.done ? <Check className="size-4" aria-label="Done" /> : index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn("font-semibold text-ink", step.done && "text-muted-foreground line-through decoration-1")}>{step.title}{step.optional ? <span className="ml-2 text-[12px] font-normal text-muted-foreground no-underline">Recommended</span> : null}</p>
              <p className="text-[14px] text-muted-foreground">{step.body}</p>
            </div>
            <div className="shrink-0">{step.action}</div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading overview">
      <div className="mb-6 space-y-3"><div className="shimmer h-3 w-48" /><div className="shimmer h-8 w-72" /><div className="shimmer h-4 w-96 max-w-full" /></div>
      <div className="card mb-6 grid grid-cols-2 gap-6 p-5 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="space-y-2"><div className="shimmer h-3 w-20" /><div className="shimmer h-7 w-14" /></div>)}</div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]"><div className="card"><SkeletonRows rows={6} /></div><div className="card"><SkeletonRows rows={4} /></div></div>
    </div>
  );
}

