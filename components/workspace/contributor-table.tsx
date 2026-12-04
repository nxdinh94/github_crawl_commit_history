"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronLeft, ChevronRight, ChevronsUpDown, Search, UserRoundSearch, X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatNumber, formatRelative, plural, statusMeta } from "@/lib/format";
import type { ContributorSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Avatar, StatusBadge } from "./ui";

export type ContributorFilter = "all" | "review" | "ok";
type SortKey = "status" | "name" | "commits" | "lines" | "latest";
type Sort = { key: SortKey; dir: "asc" | "desc" };

const PAGE_SIZE = 10;

const lineTotal = (item: ContributorSummary) => item.additions === null || item.deletions === null ? null : item.additions + item.deletions;

function compare(a: ContributorSummary, b: ContributorSummary, key: SortKey) {
  switch (key) {
    case "status": return statusMeta[a.status].rank - statusMeta[b.status].rank || (lineTotal(a) ?? -1) - (lineTotal(b) ?? -1);
    case "name": return a.githubUsername.localeCompare(b.githubUsername);
    case "commits": return a.commitCount - b.commitCount;
    case "lines": return (lineTotal(a) ?? -1) - (lineTotal(b) ?? -1);
    case "latest": return (a.latestCommitAt ?? "").localeCompare(b.latestCommitAt ?? "");
  }
}

export function ContributorTable({ contributors, threshold, filter: controlledFilter, onFilterChange, emptyHint }: {
  contributors: ContributorSummary[];
  threshold: number;
  filter?: ContributorFilter;
  onFilterChange?: (filter: ContributorFilter) => void;
  emptyHint?: React.ReactNode;
}) {
  const [localFilter, setLocalFilter] = useState<ContributorFilter>("all");
  const filter = controlledFilter ?? localFilter;
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>({ key: "status", dir: "asc" });
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ContributorSummary | null>(null);

  const reviewCount = contributors.filter((item) => item.status !== "ok").length;
  const counts: Record<ContributorFilter, number> = { all: contributors.length, review: reviewCount, ok: contributors.length - reviewCount };
  const maxLines = Math.max(threshold, 1, ...contributors.map((item) => lineTotal(item) ?? 0));

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return contributors
      .filter((item) => filter === "all" || (filter === "review" ? item.status !== "ok" : item.status === "ok"))
      .filter((item) => !needle || `${item.githubUsername} ${item.repositories.map((repo) => `${repo.owner}/${repo.name}`).join(" ")}`.toLowerCase().includes(needle))
      .sort((a, b) => (sort.dir === "asc" ? 1 : -1) * compare(a, b, sort.key) || a.githubUsername.localeCompare(b.githubUsername));
  }, [contributors, filter, query, sort]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const visible = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  const changeFilter = (next: ContributorFilter) => { (onFilterChange ?? setLocalFilter)(next); setPage(0); };
  const toggleSort = (key: SortKey) => { setSort((prev) => prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" || key === "status" ? "asc" : "desc" }); setPage(0); };
  const reset = () => { setQuery(""); changeFilter("all"); };

  const sortHeader = (label: string, sortKey: SortKey, className?: string) => {
    const activeSort = sort.key === sortKey;
    const Icon = !activeSort ? ChevronsUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th key={sortKey} scope="col" aria-sort={activeSort ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={cn("px-3 py-2.5 font-medium whitespace-nowrap first:pl-5 last:pr-5", className)}>
        <button type="button" onClick={() => toggleSort(sortKey)} className={cn("inline-flex items-center gap-1 rounded hover:text-ink", activeSort && "text-ink")}>
          {label}<Icon className="size-3.5 opacity-70" aria-hidden="true" />
        </button>
      </th>
    );
  };

  return (
    <>
      <div className="flex flex-col gap-3 border-b border-line px-5 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Filter students" className="inline-flex self-start rounded-lg border border-line bg-sunken p-0.5">
          {([["all", "All"], ["review", "Follow-up"], ["ok", "On track"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => changeFilter(value)}
              className={cn("inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-ink", filter === value && "bg-surface text-ink shadow-card")}>
              {label}
              <span className={cn("tabular rounded px-1 text-[12px]", filter === value && value === "review" && counts.review ? "bg-alert-soft text-alert" : "text-faint")}>{counts[value]}</span>
            </button>
          ))}
        </div>
        <label className="relative flex w-full items-center sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 size-4 text-faint" aria-hidden="true" />
          <input type="search" aria-label="Search students or repositories" placeholder="Search students or repos" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }}
            className="h-9 w-full rounded-md border border-line-strong bg-surface pr-8 pl-8 text-[14px] text-ink placeholder:text-faint focus-visible:border-brand focus-visible:ring-[3px] focus-visible:ring-brand/20 focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden" />
          {query ? <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-1.5 grid size-6 place-items-center rounded text-faint hover:text-ink"><X className="size-3.5" /></button> : null}
        </label>
      </div>

      {visible.length ? (
        <>
          {/* Desktop / tablet table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-[14px]">
              <caption className="sr-only">Students and their activity for this report week. Column headers sort the table.</caption>
              <thead className="bg-sunken/60 text-[12px] text-muted-foreground">
                <tr>
                  {sortHeader("Student", "name")}
                  {sortHeader("Status", "status")}
                  {sortHeader("Commits", "commits", "text-right [&>button]:flex-row-reverse")}
                  {sortHeader("Lines changed", "lines")}
                  {sortHeader("Last commit", "latest", "hidden xl:table-cell")}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((item) => {
                  const lines = lineTotal(item);
                  return (
                    <tr key={item.githubUsername} className="group relative transition-colors hover:bg-sunken/50">
                      <td className="py-3 pr-3 pl-5">
                        <div className="flex items-center gap-3">
                          <Avatar username={item.githubUsername} />
                          <div className="min-w-0">
                            <button type="button" onClick={() => setSelected(item)} className="font-semibold text-ink after:absolute after:inset-0 hover:text-brand focus-visible:outline-offset-4" aria-haspopup="dialog">
                              {item.githubUsername}
                            </button>
                            <p className="max-w-[16rem] truncate text-[12px] text-muted-foreground">
                              {item.repositories.length ? item.repositories.map((repo) => repo.name).join(" · ") : "No repository activity"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3"><StatusBadge status={item.status} /></td>
                      <td className="tabular px-3 py-3 text-right font-medium">{formatNumber(item.commitCount)}</td>
                      <td className="px-3 py-3">
                        <LineMeter lines={lines} additions={item.additions} deletions={item.deletions} max={maxLines} threshold={threshold} />
                      </td>
                      <td className="hidden px-3 py-3 pr-5 text-[13px] whitespace-nowrap text-muted-foreground xl:table-cell" title={formatDateTime(item.latestCommitAt)}>{item.latestCommitAt ? formatRelative(item.latestCommitAt) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="divide-y divide-line md:hidden">
            {visible.map((item) => {
              const lines = lineTotal(item);
              return (
                <li key={item.githubUsername}>
                  <button type="button" onClick={() => setSelected(item)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left active:bg-sunken" aria-haspopup="dialog">
                    <Avatar username={item.githubUsername} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{item.githubUsername}</span>
                      <span className="tabular block text-[13px] text-muted-foreground">{plural(item.commitCount, "commit")} · {lines === null ? "lines n/a" : `${formatNumber(lines)} lines`}</span>
                    </span>
                    <StatusBadge status={item.status} />
                    <ChevronRight className="size-4 text-faint" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-[13px] text-muted-foreground">
            <span role="status" aria-live="polite">
              {rows.length > PAGE_SIZE ? `${current * PAGE_SIZE + 1}–${Math.min(current * PAGE_SIZE + PAGE_SIZE, rows.length)} of ${rows.length}` : plural(rows.length, "student")}
            </span>
            {pageCount > 1 ? (
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon-sm" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft /></Button>
                <span className="tabular px-1">{current + 1} / {pageCount}</span>
                <Button variant="ghost" size="icon-sm" aria-label="Next page" disabled={current + 1 >= pageCount} onClick={() => setPage(current + 1)}><ChevronRight /></Button>
              </div>
            ) : null}
          </div>
        </>
      ) : contributors.length ? (
        <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <UserRoundSearch className="size-6 text-faint" />
          <p className="font-semibold text-ink">No students match</p>
          <p className="text-[14px] text-muted-foreground">{filter === "review" && !query ? "Nobody needs a follow-up this week." : "Try a different name, or clear the filters."}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={reset}>Clear filters</Button>
        </div>
      ) : emptyHint}

      <StudentSheet contributor={selected} threshold={threshold} onClose={() => setSelected(null)} />
    </>
  );
}

function LineMeter({ lines, additions, deletions, max, threshold }: { lines: number | null; additions: number | null; deletions: number | null; max: number; threshold: number }) {
  if (lines === null) return <span className="text-[13px] text-faint">Unavailable</span>;
  const addPct = ((additions ?? 0) / max) * 100;
  const delPct = ((deletions ?? 0) / max) * 100;
  const thresholdPct = Math.min(100, (threshold / max) * 100);
  return (
    <div className="flex items-center gap-3" title={`+${formatNumber(additions)} / −${formatNumber(deletions)}`}>
      <span className="tabular w-14 shrink-0 text-right font-medium">{formatNumber(lines)}</span>
      <span className="relative hidden h-1.5 w-28 overflow-hidden rounded-full bg-sunken sm:flex" aria-hidden="true">
        <span className="h-full rounded-full bg-brand" style={{ width: `${Math.max(addPct + delPct, lines > 0 ? 3 : 0)}%` }} />
        {threshold > 0 ? <span className="absolute inset-y-0 w-px bg-ink/50" style={{ left: `${thresholdPct}%` }} /> : null}
      </span>
    </div>
  );
}

export function StudentSheet({ contributor, threshold, onClose }: { contributor: ContributorSummary | null; threshold: number; onClose: () => void }) {
  const lines = contributor ? lineTotal(contributor) : null;
  const progress = lines === null || threshold <= 0 ? null : Math.min(100, (lines / threshold) * 100);
  return (
    <Sheet open={!!contributor} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="w-full gap-0 overflow-y-auto border-line bg-surface p-0 sm:max-w-md">
        {contributor ? (
          <>
            <SheetHeader className="border-b border-line p-6">
              <div className="flex items-center gap-3">
                <Avatar username={contributor.githubUsername} size={44} />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-lg text-ink">{contributor.githubUsername}</SheetTitle>
                  <SheetDescription className="text-[13px]">
                    <a href={`https://github.com/${encodeURIComponent(contributor.githubUsername)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand hover:underline">View GitHub profile <ArrowUpRight className="size-3" /></a>
                  </SheetDescription>
                </div>
              </div>
              <div className="mt-4 flex items-start gap-2 rounded-lg bg-sunken p-3">
                <StatusBadge status={contributor.status} />
                <p className="text-[13px] text-ink-soft">{statusMeta[contributor.status].description}</p>
              </div>
            </SheetHeader>

            <div className="space-y-6 p-6">
              <dl className="grid grid-cols-2 gap-3">
                {[
                  ["Commits", formatNumber(contributor.commitCount)],
                  ["Files changed", formatNumber(contributor.changedFiles)],
                  ["Additions", contributor.additions === null ? "—" : `+${formatNumber(contributor.additions)}`],
                  ["Deletions", contributor.deletions === null ? "—" : `−${formatNumber(contributor.deletions)}`],
                ].map(([label, value], index) => (
                  <div key={label} className="rounded-lg border border-line p-3">
                    <dt className="text-[12px] text-muted-foreground">{label}</dt>
                    <dd className={cn("tabular mt-0.5 text-xl font-semibold text-ink", index === 2 && (contributor.additions ?? 0) > 0 && "text-add", index === 3 && (contributor.deletions ?? 0) > 0 && "text-del")}>{value}</dd>
                  </div>
                ))}
              </dl>

              {progress !== null ? (
                <div>
                  <div className="mb-1.5 flex justify-between text-[13px]"><span className="font-medium text-ink">Weekly threshold</span><span className="tabular text-muted-foreground">{formatNumber(lines)} / {formatNumber(threshold)} lines</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-sunken" role="meter" aria-valuemin={0} aria-valuemax={threshold} aria-valuenow={lines ?? 0} aria-label="Lines changed against threshold">
                    <div className={cn("h-full rounded-full", progress >= 100 ? "bg-ok" : "bg-warn")} style={{ width: `${Math.max(progress, 2)}%` }} />
                  </div>
                </div>
              ) : null}

              <div>
                <h3 className="mb-2 text-[13px] font-semibold text-ink">Latest commit</h3>
                <p className="text-[14px] text-ink-soft">{contributor.latestCommitAt ? (formatRelative(contributor.latestCommitAt).match(/ago|now|yesterday/) ? `${formatDateTime(contributor.latestCommitAt)} (${formatRelative(contributor.latestCommitAt)})` : formatDateTime(contributor.latestCommitAt)) : "No commits in this report window."}</p>
              </div>

              <div>
                <h3 className="mb-2 text-[13px] font-semibold text-ink">Repositories</h3>
                {contributor.repositories.length ? (
                  <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
                    {contributor.repositories.map((repo) => (
                      <li key={repo.repositoryId}>
                        <Link href={`/repositories/${encodeURIComponent(repo.repositoryId)}`} onClick={onClose} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-sunken">
                          <span className="min-w-0 truncate text-[14px]"><span className="text-muted-foreground">{repo.owner}/</span><span className="font-medium text-ink">{repo.name}</span></span>
                          <span className="tabular flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground">{plural(repo.commitCount, "commit")}<ChevronRight className="size-4" /></span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-[14px] text-muted-foreground">No commits found in monitored repositories this week.</p>}
              </div>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
