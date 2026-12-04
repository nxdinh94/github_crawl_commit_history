"use client";

import Link from "next/link";
import { ChevronRight, History, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, Panel, Pill, SkeletonRows } from "@/components/workspace/ui";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { formatNumber, formatRange, formatRelative, plural } from "@/lib/format";

export default function ReportsPage() {
  const { reports, loaded, loading, runCrawl, crawling, repositories } = useWorkspace();
  return (
    <>
      <PageHeader title="Reports" description="One snapshot per Monday–Sunday week. Open a report to review that week's students and repositories." />
      <Panel title={loaded ? plural(reports.length, "weekly report") : "Weekly reports"}>
        {!loaded && loading ? <SkeletonRows /> : reports.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {reports.map((report, index) => {
              const review = report.contributors.filter((item) => item.status !== "ok").length;
              const ok = report.contributors.length - review;
              const commits = report.contributors.reduce((sum, item) => sum + item.commitCount, 0);
              const failed = report.repositoryResults.filter((item) => item.status !== "completed").length;
              return (
                <li key={report.id}>
                  <Link href={`/reports/${encodeURIComponent(report.weekStart)}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 hover:bg-sunken md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_160px_auto]">
                    <div className="min-w-0">
                      <p className="tabular font-semibold text-ink">{formatRange(report.weekStart, report.weekEnd)}{index === 0 ? <span className="ml-2 align-middle"><Pill tone="brand" dot={false}>Latest</Pill></span> : null}</p>
                      <p className="text-[13px] text-muted-foreground">Crawled {formatRelative(report.completedAt)}</p>
                    </div>
                    <ChevronRight className="size-4 text-faint md:order-last" aria-hidden="true" />
                    <p className="tabular col-span-2 text-[13px] text-ink-soft md:col-span-1">
                      {plural(report.contributors.length, "student")} · {plural(commits, "commit")}{failed ? <span className="text-alert"> · {failed} repo failed</span> : null}
                    </p>
                    <div className="col-span-2 md:col-span-1">
                      <div className="mb-1 flex justify-between text-[12px] text-muted-foreground"><span>{formatNumber(ok)} on track</span><span className={review ? "font-semibold text-alert" : ""}>{formatNumber(review)} follow-up</span></div>
                      <div className="flex h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
                        <span className="bg-ok" style={{ flex: ok }} /><span className="bg-alert" style={{ flex: review }} />
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState compact icon={History} title="No reports yet" action={<Button size="sm" onClick={() => void runCrawl()} disabled={crawling || !repositories.length}><Play />Run first crawl</Button>}>
            {repositories.length ? "Run a crawl to create the first weekly snapshot." : "Add repositories first, then run a crawl."}
          </EmptyState>
        )}
      </Panel>
    </>
  );
}
