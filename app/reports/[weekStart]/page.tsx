"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowLeft, GitCommitHorizontal, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContributorTable } from "@/components/workspace/contributor-table";
import { Dot, EmptyState, PageHeader, Panel, Pill, SkeletonRows } from "@/components/workspace/ui";
import { apiRequest, errorText, useWorkspace } from "@/components/workspace/workspace-provider";
import { formatDateTime, formatNumber, formatRange, plural } from "@/lib/format";
import type { WeeklyReport } from "@/lib/types";

export default function ReportDetailPage() {
  const params = useParams<{ weekStart: string }>();
  const weekStart = decodeURIComponent(params.weekStart);
  const { settings } = useWorkspace();
  const [report, setReport] = useState<WeeklyReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiRequest<{ report: WeeklyReport | null }>(`/api/reports/${encodeURIComponent(weekStart)}`)
      .then((result) => { if (cancelled) return; if (result.report) { setReport(result.report); setError(null); } else setError("This report no longer exists."); })
      .catch((requestError) => { if (!cancelled) setError(errorText(requestError)); });
    return () => { cancelled = true; };
  }, [weekStart, attempt]);

  const back = <Link href="/reports" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-ink"><ArrowLeft className="size-4" />All reports</Link>;

  if (error) return <>{back}<div className="card"><EmptyState icon={AlertTriangle} title="Report unavailable" action={<Button variant="outline" size="sm" onClick={() => { setError(null); setAttempt((n) => n + 1); }}><RotateCw />Try again</Button>}>{error}</EmptyState></div></>;
  if (!report) return <>{back}<div className="mb-6 space-y-3"><div className="shimmer h-8 w-72" /><div className="shimmer h-4 w-56" /></div><div className="card"><SkeletonRows rows={6} /></div></>;

  const review = report.contributors.filter((item) => item.status !== "ok").length;
  const commits = report.contributors.reduce((sum, item) => sum + item.commitCount, 0);
  const threshold = report.threshold || settings.shallowThreshold;

  return (
    <>
      {back}
      <PageHeader title={formatRange(report.weekStart, report.weekEnd)}
        meta={<><Pill tone={report.status === "completed" ? "ok" : report.status === "failed" ? "alert" : "warn"}>{report.status === "completed" ? "Completed" : report.status === "completed_with_errors" ? "Completed with errors" : report.status}</Pill><span>Crawled {formatDateTime(report.completedAt)}</span></>}
        description={`${plural(report.contributors.length, "student")} · ${plural(commits, "commit")} · ${review ? `${review} need${review === 1 ? "s" : ""} follow-up` : "everyone on track"}`} />

      {report.errorSummary ? <div className="mb-6 flex gap-3 rounded-xl border border-alert/30 bg-alert-soft p-4 text-[14px]"><AlertTriangle className="size-5 shrink-0 text-alert" /><p className="text-ink-soft">{report.errorSummary}</p></div> : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel id="students" title="Students" description={`Threshold: ${formatNumber(threshold)} changed lines`}>
          <ContributorTable contributors={report.contributors} threshold={threshold}
            emptyHint={<EmptyState compact icon={GitCommitHorizontal} title="No commits this week">GitHub returned no commits for this window.</EmptyState>} />
        </Panel>
        <Panel title="Repositories" description={`${report.repositoryResults.filter((item) => item.status === "completed").length} of ${report.repositoryResults.length} scanned`}>
          <ul className="divide-y divide-line border-t border-line">
            {report.repositoryResults.map((item) => (
              <li key={item.repositoryId}>
                <Link href={`/repositories/${encodeURIComponent(item.repositoryId)}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-sunken">
                  <Dot tone={item.status !== "completed" ? "alert" : item.commitCount ? "ok" : "warn"} />
                  <span className="min-w-0 flex-1 truncate text-[14px]"><span className="text-muted-foreground">{item.owner}/</span><span className="font-medium text-ink">{item.name}</span></span>
                  <span className={item.status !== "completed" ? "max-w-[45%] truncate text-[13px] text-alert" : "tabular text-[13px] text-muted-foreground"} title={item.errorMessage ?? undefined}>{item.status !== "completed" ? item.errorMessage || "Failed" : plural(item.commitCount, "commit")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
