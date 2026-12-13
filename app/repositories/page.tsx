"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, Check, ChevronRight, FolderGit2, LoaderCircle, Mail, MailCheck, Plus, Search, ShieldCheck, Trash2, UserRound, X } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dot, EmptyState, PageHeader, Panel, SkeletonRows, type Tone } from "@/components/workspace/ui";
import { errorText, logClientError, useWorkspace, type RosterMember } from "@/components/workspace/workspace-provider";
import { normalizeUsername, plural } from "@/lib/format";
import type { Repository, WeeklyReport } from "@/lib/types";
import { cn } from "@/lib/utils";

const GITHUB_REPO = /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i;

function ownerCommits(report: WeeklyReport, repo: Repository) {
  const owner = report.contributors.find((item) => normalizeUsername(item.githubUsername) === normalizeUsername(repo.owner));
  const contribution = owner?.repositories.find((item) => item.repositoryId === repo.id);
  if (contribution) return contribution.commitCount;
  return owner && report.repositoryResults.length === 1 && report.repositoryResults[0]?.repositoryId === repo.id ? owner.commitCount : 0;
}

type SearchMatch = { repo: Repository; contributors: string[] };

function contributorsByRepository(report: WeeklyReport | null, roster: RosterMember[]) {
  const names = new Map(roster.map((member) => [normalizeUsername(member.githubUsername), member.displayName]));
  const byRepo = new Map<string, { label: string; terms: string[] }[]>();
  for (const contributor of report?.contributors ?? []) {
    const displayName = names.get(normalizeUsername(contributor.githubUsername));
    const entry = { label: displayName ? `${displayName} (${contributor.githubUsername})` : contributor.githubUsername, terms: [contributor.githubUsername, displayName ?? ""] };
    for (const item of contributor.repositories) byRepo.set(item.repositoryId, [...(byRepo.get(item.repositoryId) ?? []), entry]);
  }
  return byRepo;
}

export default function RepositoriesPage() {
  const { repositories, roster, report, integrations, loading, loaded, refresh, api } = useWorkspace();
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<Repository | null>(null);
  const [removing, setRemoving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(() => new Set());
  const showForm = adding || (loaded && !repositories.length);
  const term = query.trim().toLowerCase();
  const matches = useMemo<SearchMatch[]>(() => {
    if (!term) return repositories.map((repo) => ({ repo, contributors: [] }));
    const byRepo = contributorsByRepository(report, roster);
    const hit = (value: string | null | undefined) => !!value && value.toLowerCase().includes(term);
    return repositories.flatMap((repo) => {
      const contributors = (byRepo.get(repo.id) ?? []).filter((item) => item.terms.some(hit)).map((item) => item.label);
      const repoHit = hit(`${repo.owner}/${repo.name}`) || hit(repo.ownerEmail);
      return repoHit || contributors.length ? [{ repo, contributors }] : [];
    });
  }, [term, repositories, report, roster]);

  const remove = async () => {
    if (!pendingRemove) return;
    const name = `${pendingRemove.owner}/${pendingRemove.name}`;
    setRemoving(true);
    try {
      await api(`/api/repositories/${encodeURIComponent(pendingRemove.id)}`, { method: "DELETE" });
      toast.success(`Stopped monitoring ${name}`);
      setPendingRemove(null);
      await refresh();
    } catch (error) {
      logClientError(`Removing repository failed: ${name}`, error);
      toast.error(`Couldn't remove ${name}`, { description: errorText(error) });
    } finally { setRemoving(false); }
  };

  const sendReminder = async (repo: Repository) => {
    setSendingId(repo.id);
    try {
      await api(`/api/repositories/${encodeURIComponent(repo.id)}/remind`, { method: "POST" });
      setSentIds((current) => new Set(current).add(repo.id));
      toast.success("Reminder sent", { description: `Emailed ${repo.ownerEmail}.` });
    } catch (error) {
      logClientError(`Sending repository reminder failed: ${repo.owner}/${repo.name}`, error);
      toast.error("Reminder not sent", { description: errorText(error) });
    } finally { setSendingId(null); }
  };

  return (
    <>
      <PageHeader title="Repositories" description="The public GitHub projects your class commits to. Each crawl reads every repository listed here."
        actions={repositories.length && !adding ? <Button size="sm" onClick={() => setAdding(true)}><Plus />Add repositories</Button> : null} />

      {showForm ? <AddRepositories existing={repositories} onDone={() => setAdding(false)} canCancel={repositories.length > 0} /> : null}

      <Panel className={showForm ? "mt-6" : undefined} title={loaded ? plural(repositories.length, "repository", "repositories") : "Repositories"}
        description={term && loaded ? `${plural(matches.length, "match", "matches")} for “${query.trim()}”` : report ? "“This week” reflects the latest report." : "Run a crawl to see weekly activity."}
        actions={repositories.length ? (
          <label className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 size-4 text-faint" aria-hidden="true" />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Repo, contributor, email" aria-label="Search repositories by name, contributor or email"
              className="h-8 w-40 rounded-md border border-line-strong bg-surface pr-2 pl-8 text-[13px] placeholder:text-faint focus-visible:border-brand focus-visible:outline-none sm:w-60" />
          </label>
        ) : null}>
        {!loaded && loading ? <SkeletonRows /> : repositories.length && !matches.length ? (
          <EmptyState compact icon={Search} title="No matching repositories" action={<Button variant="outline" size="sm" onClick={() => setQuery("")}>Clear search</Button>}>
            Nothing matches “{query.trim()}”. Search checks repository names, owner emails, and contributors from the latest report.
          </EmptyState>
        ) : repositories.length ? (
          <ul className="divide-y divide-line border-t border-line">
            <li aria-hidden="true" className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-x-4 bg-sunken/60 px-5 py-2 text-[12px] font-medium text-muted-foreground md:grid">
              <span>Repository</span><span>Owner contact</span><span>This week</span><span className="w-[76px]" />
            </li>
            {matches.map(({ repo, contributors }) => {
              const result = report?.repositoryResults.find((item) => item.repositoryId === repo.id);
              const commits = report && result ? ownerCommits(report, repo) : null;
              const ownerIdle = result?.status === "completed" && commits === 0;
              const status: { tone: Tone; label: string } = !report ? { tone: "neutral", label: "Awaiting first crawl" }
                : !result ? { tone: "neutral", label: "Not in latest report" }
                : result.status !== "completed" ? { tone: "alert", label: result.errorMessage || "Crawl failed" }
                : { tone: result.commitCount ? "ok" : "warn", label: `${plural(result.commitCount, "commit")}${commits === 0 ? " · owner idle" : ""}` };
              const sent = sentIds.has(repo.id);
              const canRemind = ownerIdle && !!repo.ownerEmail && integrations.email;
              return (
                <li key={repo.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-5 py-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <Link href={`/repositories/${encodeURIComponent(repo.id)}`} className="group flex min-w-0 items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-muted-foreground group-hover:bg-brand-soft group-hover:text-brand-ink"><FolderGit2 className="size-[18px]" /></span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px]"><span className="text-muted-foreground">{repo.owner}/</span><span className="font-semibold text-ink group-hover:text-brand">{repo.name}</span></span>
                      {contributors.length
                        ? <span className="flex min-w-0 items-center gap-1 text-[12px] text-brand-ink"><UserRound className="size-3 shrink-0" /><span className="truncate" title={contributors.join(", ")}>{contributors.join(", ")}</span></span>
                        : <span className="flex items-center gap-1 text-[12px] text-muted-foreground">View commits <ChevronRight className="size-3" /></span>}
                    </span>
                  </Link>
                  <div className="order-3 col-span-2 min-w-0 pl-12 text-[13px] md:order-none md:col-span-1 md:pl-0">
                    {repo.ownerEmail
                      ? <a href={`mailto:${repo.ownerEmail}`} className="inline-flex max-w-full items-center gap-1.5 text-ink-soft hover:text-brand"><Mail className="size-3.5 shrink-0" /><span className="truncate">{repo.ownerEmail}</span></a>
                      : <span className="text-muted-foreground">No owner email found</span>}
                  </div>
                  <div className="order-4 col-span-2 flex min-w-0 items-center gap-2 pl-12 text-[13px] md:order-none md:col-span-1 md:pl-0">
                    <Dot tone={status.tone} />
                    <span className={cn("truncate", status.tone === "alert" ? "text-alert" : "text-ink-soft")} title={status.label}>{status.label}</span>
                  </div>
                  <div className="order-2 flex items-center justify-end gap-1 md:order-none">
                    {sent ? <span className="inline-flex items-center gap-1.5 px-2 text-[13px] text-ok"><MailCheck className="size-4" />Reminder sent</span>
                      : ownerIdle ? (
                        <Button variant="outline" size="sm" onClick={() => void sendReminder(repo)} disabled={!canRemind || sendingId === repo.id}
                          title={!integrations.email ? "Email delivery isn't configured on the server" : !repo.ownerEmail ? "No owner email was found" : `Email ${repo.ownerEmail}`}>
                          {sendingId === repo.id ? <LoaderCircle className="animate-spin" /> : <Mail />}{sendingId === repo.id ? "Sending…" : "Remind owner"}
                        </Button>
                      ) : null}
                    <Button variant="ghost" size="icon-sm" asChild><a href={repo.url} target="_blank" rel="noreferrer" aria-label={`Open ${repo.owner}/${repo.name} on GitHub`} title="Open on GitHub"><ArrowUpRight /></a></Button>
                    <Button variant="ghost" size="icon-sm" className="hover:bg-alert-soft hover:text-alert" onClick={() => setPendingRemove(repo)} aria-label={`Remove ${repo.owner}/${repo.name}`} title="Stop monitoring"><Trash2 /></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <EmptyState compact icon={FolderGit2} title="No repositories yet">Add the repositories students are expected to use. Only public metadata and commit history are read.</EmptyState>}
      </Panel>

      <AlertDialog open={!!pendingRemove} onOpenChange={(open) => { if (!open && !removing) setPendingRemove(null); }}>
        <AlertDialogContent className="border-line bg-surface">
          <AlertDialogHeader>
            <AlertDialogTitle>Stop monitoring {pendingRemove?.owner}/{pendingRemove?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Future crawls will skip this repository. Saved reports keep their existing results.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(event) => { event.preventDefault(); void remove(); }} disabled={removing} className="bg-alert text-white hover:bg-alert/90 dark:text-[#0e1117]">
              {removing ? <LoaderCircle className="animate-spin" /> : <Trash2 />}Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function AddRepositories({ existing, onDone, canCancel }: { existing: Repository[]; onDone: () => void; canCancel: boolean }) {
  const { api, refresh } = useWorkspace();
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  const parsed = useMemo(() => {
    const lines = [...new Set(value.split(/\r?\n|,|;/).map((line) => line.trim()).filter(Boolean))];
    const known = new Set(existing.map((repo) => `${repo.owner}/${repo.name}`.toLowerCase()));
    return lines.map((line) => {
      const match = line.match(GITHUB_REPO);
      const slug = match ? `${match[1]}/${match[2]}` : null;
      return { line, slug, state: !slug ? "invalid" : known.has(slug.toLowerCase()) ? "duplicate" : "new" } as const;
    });
  }, [value, existing]);
  const fresh = parsed.filter((item) => item.state === "new");
  const invalid = parsed.filter((item) => item.state === "invalid");

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/repositories", { method: "POST", body: JSON.stringify({ urls: parsed.filter((item) => item.state !== "invalid").map((item) => `https://github.com/${item.slug}`) }) });
      toast.success(`Added ${plural(fresh.length, "repository", "repositories")}`, { description: "Run a crawl to include them in the weekly report." });
      setValue("");
      await refresh();
      onDone();
    } catch (error) {
      logClientError("Saving repositories failed", error);
      toast.error("Couldn't add repositories", { description: errorText(error) });
    } finally { setSaving(false); }
  };

  return (
    <Panel title="Add repositories" description="Paste GitHub URLs or owner/name pairs — one per line." actions={canCancel ? <Button variant="ghost" size="icon-sm" onClick={onDone} aria-label="Close add repositories"><X /></Button> : null}>
      <form className="grid gap-4 border-t border-line p-5 lg:grid-cols-[minmax(0,1fr)_300px]" onSubmit={(event) => { event.preventDefault(); if (fresh.length && !invalid.length) void save(); }}>
        <div>
          <label htmlFor="repo-urls" className="sr-only">GitHub repository URLs</label>
          <Textarea id="repo-urls" autoFocus value={value} onChange={(event) => setValue(event.target.value)} rows={5} spellCheck={false}
            placeholder={"https://github.com/class/project-one\nhttps://github.com/class/project-two"} aria-invalid={invalid.length > 0} aria-describedby="repo-urls-help"
            className="min-h-32 border-line-strong bg-surface font-mono text-[13px]" />
          <p id="repo-urls-help" className="mt-2 flex items-center gap-1.5 text-[13px] text-muted-foreground"><ShieldCheck className="size-3.5" />Only public metadata and commit history are read.</p>
        </div>
        <div className="flex flex-col gap-3">
          <div className="min-h-24 flex-1 rounded-lg border border-dashed border-line-strong p-3 text-[13px]" aria-live="polite">
            {parsed.length ? (
              <ul className="space-y-1.5">
                {parsed.slice(0, 6).map((item) => (
                  <li key={item.line} className="flex items-center gap-2">
                    {item.state === "new" ? <Check className="size-3.5 shrink-0 text-ok" /> : item.state === "duplicate" ? <Dot tone="neutral" className="mx-[3px]" /> : <X className="size-3.5 shrink-0 text-alert" />}
                    <span className={cn("truncate", item.state === "invalid" ? "text-alert" : "text-ink-soft")}>{item.slug ?? item.line}</span>
                    <span className="ml-auto shrink-0 text-[12px] text-muted-foreground">{item.state === "duplicate" ? "already added" : item.state === "invalid" ? "not a repo URL" : ""}</span>
                  </li>
                ))}
                {parsed.length > 6 ? <li className="text-muted-foreground">+{parsed.length - 6} more</li> : null}
              </ul>
            ) : <p className="text-muted-foreground">A live preview of what will be added appears here.</p>}
          </div>
          <Button type="submit" disabled={saving || !fresh.length || invalid.length > 0}>
            {saving ? <LoaderCircle className="animate-spin" /> : <Plus />}
            {saving ? "Adding…" : invalid.length ? `Fix ${plural(invalid.length, "invalid line")}` : fresh.length ? `Add ${plural(fresh.length, "repository", "repositories")}` : "Add repositories"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
