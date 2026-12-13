"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BookUser, ChevronRight, FolderGit2, LoaderCircle, Plus, Save, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StudentSheet } from "@/components/workspace/contributor-table";
import { Avatar, EmptyState, PageHeader, Panel, Pill, SkeletonRows, StatusBadge } from "@/components/workspace/ui";
import { errorText, logClientError, useWorkspace } from "@/components/workspace/workspace-provider";
import { formatNumber, normalizeUsername, plural, statusMeta } from "@/lib/format";
import type { ContributorSummary, Repository } from "@/lib/types";
import { cn } from "@/lib/utils";

function parseUsernames(value: string) {
  return [...new Set(value.split(/\r?\n|,|;|\s+/)
    .map((item) => normalizeUsername(item.replace(/^https?:\/\/(www\.)?github\.com\//i, "").split(/[/?#]/)[0] ?? ""))
    .filter(Boolean))];
}
const VALID = /^[a-z0-9](?:[a-z0-9-]{0,38})$/i;

export default function StudentsPage() {
  const { roster, repositories, report, settings, loaded, loading } = useWorkspace();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ContributorSummary | null>(null);
  const byName = useMemo(() => new Map((report?.contributors ?? []).map((item) => [normalizeUsername(item.githubUsername), item])), [report]);
  // A student's repositories are the tracked repositories their GitHub account owns.
  const reposByOwner = useMemo(() => {
    const map = new Map<string, Repository[]>();
    for (const repo of repositories) {
      const key = normalizeUsername(repo.owner);
      map.set(key, [...(map.get(key) ?? []), repo]);
    }
    return map;
  }, [repositories]);
  const rosterSet = useMemo(() => new Set(roster.map((member) => normalizeUsername(member.githubUsername))), [roster]);
  const outsiders = (report?.contributors ?? []).filter((item) => !rosterSet.has(normalizeUsername(item.githubUsername)) && item.commitCount > 0);

  const needle = query.trim().toLowerCase();
  const members = roster
    .map((member) => {
      const key = normalizeUsername(member.githubUsername);
      return { member, activity: byName.get(key), repos: reposByOwner.get(key) ?? [] };
    })
    .filter(({ member, repos }) => `${member.githubUsername} ${repos.map((repo) => repo.name).join(" ")}`.toLowerCase().includes(needle))
    .sort((a, b) => (a.activity ? statusMeta[a.activity.status].rank : 9) - (b.activity ? statusMeta[b.activity.status].rank : 9) || a.member.githubUsername.localeCompare(b.member.githubUsername));

  return (
    <>
      <PageHeader title="Students" description="Your class roster, matched to GitHub usernames. Students on the roster are flagged even when they make zero commits." />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel title={loaded ? plural(roster.length, "student") : "Students"} description={report ? "Status from the latest weekly report" : "Statuses appear after the first crawl"}
          actions={roster.length > 6 ? (
            <label className="relative hidden items-center sm:flex">
              <Search className="pointer-events-none absolute left-2.5 size-4 text-faint" aria-hidden="true" />
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter" aria-label="Filter students or repositories"
                className="h-8 w-44 rounded-md border border-line-strong bg-surface pr-2 pl-8 text-[13px] placeholder:text-faint focus-visible:border-brand focus-visible:outline-none" />
            </label>
          ) : null}>
          {!loaded && loading ? <SkeletonRows rows={5} /> : roster.length ? (
            members.length ? (
              <ul className="divide-y divide-line border-t border-line">
                {members.map(({ member, activity, repos }) => (
                  // The row-wide button is stretched behind the content so the repository links can sit inside the row without nesting in it.
                  <li key={member.id} className={cn("relative flex items-center gap-3 px-5 py-3", activity && "hover:bg-sunken")}>
                    {activity ? (
                      <button type="button" onClick={() => setSelected(activity)} aria-haspopup="dialog" aria-label={`Show ${member.githubUsername}'s activity`}
                        className="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand" />
                    ) : null}
                    <Avatar username={member.githubUsername} />
                    <span className="pointer-events-none min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">{member.githubUsername}</span>
                      <span className="tabular block text-[13px] text-muted-foreground">{activity ? `${plural(activity.commitCount, "commit")} · ${activity.additions === null ? "lines n/a" : `${formatNumber((activity.additions ?? 0) + (activity.deletions ?? 0))} lines`}` : member.displayName || "Not in a report yet"}</span>
                      {repos.length ? (
                        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                          {repos.map((repo) => (
                            <Link key={repo.id} href={`/repositories/${encodeURIComponent(repo.id)}`}
                              className="pointer-events-auto relative inline-flex max-w-full items-center gap-1 text-[13px] text-brand hover:underline">
                              <FolderGit2 className="size-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">{repo.name}</span>
                            </Link>
                          ))}
                        </span>
                      ) : <span className="mt-1 block text-[13px] text-faint">No repository linked</span>}
                    </span>
                    <span className="pointer-events-none flex items-center gap-3">
                      {activity ? <StatusBadge status={activity.status} /> : <Pill tone="neutral">Pending</Pill>}
                      {activity ? <ChevronRight className="size-4 text-faint" aria-hidden="true" /> : <span className="w-4" />}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="border-t border-line px-5 py-8 text-center text-muted-foreground">No students match “{query}”.</p>
          ) : <EmptyState compact icon={BookUser} title="No students yet">Paste your class&apos;s GitHub usernames in the roster editor. Anyone missing from this week&apos;s commits will be flagged.</EmptyState>}
        </Panel>

        <div className="space-y-6 xl:sticky xl:top-20">
          <RosterEditor key={roster.map((member) => member.githubUsername).join(",")} />
          {outsiders.length ? <OutsidersPanel outsiders={outsiders} /> : null}
        </div>
      </div>

      <StudentSheet contributor={selected} threshold={report?.threshold || settings.shallowThreshold} onClose={() => setSelected(null)} />
    </>
  );
}

function RosterEditor() {
  const { roster, api, refresh } = useWorkspace();
  const saved = useMemo(() => roster.map((member) => normalizeUsername(member.githubUsername)), [roster]);
  const [value, setValue] = useState(saved.join("\n"));
  const [saving, setSaving] = useState(false);
  const names = parseUsernames(value);
  const invalid = names.filter((name) => !VALID.test(name));
  const valid = names.filter((name) => VALID.test(name));
  const added = valid.filter((name) => !saved.includes(name));
  const removed = saved.filter((name) => !valid.includes(name));
  const dirty = added.length > 0 || removed.length > 0;

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/roster", { method: "PUT", body: JSON.stringify({ usernames: valid }) });
      toast.success("Roster saved", { description: `${plural(valid.length, "student")} on the roster.` });
      await refresh();
    } catch (error) {
      logClientError("Saving class roster failed", error);
      toast.error("Couldn't save the roster", { description: errorText(error) });
    } finally { setSaving(false); }
  };

  return (
    <Panel title="Roster editor" description="One GitHub username per line. Profile URLs and @handles work too.">
      <form className="space-y-3 border-t border-line p-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label htmlFor="roster-usernames" className="sr-only">GitHub usernames</label>
        <Textarea id="roster-usernames" value={value} onChange={(event) => setValue(event.target.value)} rows={10} spellCheck={false}
          placeholder={"student-one\nstudent-two\n@student-three"} aria-describedby="roster-diff" aria-invalid={invalid.length > 0}
          className="min-h-52 border-line-strong bg-surface font-mono text-[13px]" />
        <div id="roster-diff" aria-live="polite" className="flex min-h-5 flex-wrap gap-x-3 gap-y-1 text-[13px]">
          {added.length ? <span className="text-ok">+{added.length} new</span> : null}
          {removed.length ? <span className="text-alert">−{removed.length} removed</span> : null}
          {invalid.length ? <span className="text-alert">Invalid: {invalid.slice(0, 3).join(", ")}{invalid.length > 3 ? "…" : ""}</span> : null}
          {!dirty && !invalid.length ? <span className="text-muted-foreground">{saved.length ? "No unsaved changes" : "Start typing usernames"}</span> : null}
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={saving || !dirty} className="flex-1">{saving ? <LoaderCircle className="animate-spin" /> : <Save />}{saving ? "Saving…" : dirty ? `Save roster (${valid.length})` : "Saved"}</Button>
          {dirty ? <Button type="button" variant="outline" onClick={() => setValue(saved.join("\n"))} disabled={saving}>Discard</Button> : null}
        </div>
      </form>
    </Panel>
  );
}

function OutsidersPanel({ outsiders }: { outsiders: ContributorSummary[] }) {
  const { roster, api, refresh } = useWorkspace();
  const [busy, setBusy] = useState<string | null>(null);
  const add = async (usernames: string[]) => {
    setBusy(usernames.length > 1 ? "*" : usernames[0]);
    try {
      await api("/api/roster", { method: "PUT", body: JSON.stringify({ usernames: [...roster.map((member) => member.githubUsername), ...usernames] }) });
      toast.success(`Added ${plural(usernames.length, "student")} to the roster`);
      await refresh();
    } catch (error) {
      logClientError("Adding committers to roster failed", error);
      toast.error("Couldn't update the roster", { description: errorText(error) });
    } finally { setBusy(null); }
  };
  return (
    <Panel title="Committers not on the roster" description="Seen in the latest report"
      actions={outsiders.length > 1 ? <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => void add(outsiders.map((item) => item.githubUsername))}>{busy === "*" ? <LoaderCircle className="animate-spin" /> : <Plus />}Add all</Button> : null}>
      <ul className="divide-y divide-line border-t border-line">
        {outsiders.map((item) => (
          <li key={item.githubUsername} className="flex items-center gap-3 px-5 py-2.5">
            <Avatar username={item.githubUsername} size={28} />
            <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{item.githubUsername}</span>
            <span className="tabular text-[13px] text-muted-foreground">{plural(item.commitCount, "commit")}</span>
            <Button variant="outline" size="icon-sm" disabled={!!busy} onClick={() => void add([item.githubUsername])} aria-label={`Add ${item.githubUsername} to roster`} title="Add to roster" className={cn(busy === item.githubUsername && "opacity-60")}>
              {busy === item.githubUsername ? <LoaderCircle className="animate-spin" /> : <UserPlus />}
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
