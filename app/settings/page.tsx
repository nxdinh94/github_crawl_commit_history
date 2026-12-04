"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Database, FolderGit2, Info, LoaderCircle, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ThemeSwitcher } from "@/components/workspace/app-shell";
import { PageHeader, Panel, Pill } from "@/components/workspace/ui";
import { errorText, logClientError, useWorkspace } from "@/components/workspace/workspace-provider";
import type { Settings } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function SettingsPage() {
  const { settings, loaded } = useWorkspace();
  return (
    <>
      <PageHeader title="Settings" description="Contribution rules, weekly alerts, and the services Commit Watch connects to." />
      {loaded ? <SettingsForm key={JSON.stringify(settings)} initial={settings} /> : <div className="card h-96 shimmer" aria-busy="true" />}
    </>
  );
}

function Field({ id, label, hint, children, className }: { id: string; label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid gap-2 px-5 py-5 md:grid-cols-[240px_minmax(0,1fr)] md:gap-8", className)}>
      <div>
        <label htmlFor={id} className="text-[14px] font-semibold text-ink">{label}</label>
        {hint ? <p id={`${id}-hint`} className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="max-w-md">{children}</div>
    </div>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const { api, refresh, integrations } = useWorkspace();
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const timezones = useMemo(() => {
    const list = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["UTC", "Asia/Bangkok", "Asia/Singapore", "Australia/Sydney"];
    // Browsers omit the "UTC" alias from supportedValuesOf, but it's a common choice.
    return [...new Set(["UTC", form.timezone, ...list])];
  }, [form.timezone]);
  const emailInvalid = form.alertEmail.trim() !== "" && !/^\S+@\S+\.\S+$/.test(form.alertEmail.trim());
  const thresholdInvalid = !Number.isFinite(form.shallowThreshold) || form.shallowThreshold < 0;

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/settings", { method: "PUT", body: JSON.stringify(form) });
      toast.success("Settings saved");
      await refresh();
    } catch (error) {
      logClientError("Saving settings failed", error);
      toast.error("Couldn't save settings", { description: errorText(error) });
    } finally { setSaving(false); }
  };

  return (
    <form onSubmit={(event) => { event.preventDefault(); if (!emailInvalid && !thresholdInvalid) void save(); }} className="space-y-6">
      <Panel title="Report rules" description="Applied to every weekly report, including saved ones." bodyClassName="divide-y divide-line border-t border-line">
        <Field id="timezone" label="Timezone" hint="Weeks run Monday 00:00 to Sunday 23:59 in this zone.">
          <select id="timezone" className="field-select" value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} aria-describedby="timezone-hint">
            {timezones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}
          </select>
        </Field>
        <Field id="threshold" label="Contribution threshold" hint="Students who change fewer lines (additions + deletions) are flagged “Below threshold”.">
          <div className="flex items-center gap-2">
            <Input id="threshold" type="number" inputMode="numeric" min={0} max={10_000_000} step={1} required value={Number.isFinite(form.shallowThreshold) ? form.shallowThreshold : ""}
              onChange={(event) => setForm({ ...form, shallowThreshold: event.target.value === "" ? Number.NaN : Number(event.target.value) })}
              aria-invalid={thresholdInvalid} aria-describedby="threshold-hint" className="w-32 border-line-strong bg-surface" />
            <span className="text-[14px] text-muted-foreground">changed lines / week</span>
          </div>
          <p className="mt-2 text-[13px] text-muted-foreground">Students with no commits are always flagged, whatever the threshold.</p>
        </Field>
      </Panel>

      <Panel title="Weekly alerts" description="A summary email after each crawl that finds students needing follow-up." bodyClassName="divide-y divide-line border-t border-line">
        <Field id="notifications" label="Send alert emails" hint={integrations.email ? "Delivered through the configured email provider." : "Email delivery isn't configured on the server yet."}>
          <div className="flex items-center gap-3 pt-1">
            <Switch id="notifications" checked={form.notificationsEnabled} onCheckedChange={(checked) => setForm({ ...form, notificationsEnabled: checked })} aria-describedby="notifications-hint" />
            <span className="text-[14px] text-ink-soft">{form.notificationsEnabled ? "On" : "Off"}</span>
          </div>
        </Field>
        <Field id="alert-email" label="Send alerts to" hint="Usually the teacher's address.">
          <Input id="alert-email" type="email" autoComplete="email" placeholder="teacher@school.edu" value={form.alertEmail} disabled={!form.notificationsEnabled}
            onChange={(event) => setForm({ ...form, alertEmail: event.target.value })} aria-invalid={emailInvalid} aria-describedby="alert-email-hint alert-email-error" className="border-line-strong bg-surface" />
          {emailInvalid ? <p id="alert-email-error" className="mt-1.5 text-[13px] text-alert">Enter a valid email address.</p> : null}
        </Field>
      </Panel>

      <Panel title="Appearance" bodyClassName="border-t border-line">
        <div className="grid gap-2 px-5 py-5 md:grid-cols-[240px_minmax(0,1fr)] md:gap-8">
          <div><p id="theme-label" className="text-[14px] font-semibold text-ink">Theme</p><p className="mt-0.5 text-[13px] text-muted-foreground">Light, dark, or follow your device. Saved in this browser.</p></div>
          <div><ThemeSwitcher /></div>
        </div>
      </Panel>

      <Panel title="Connections" description="Configured through environment variables on the server.">
        <ul className="divide-y divide-line border-t border-line">
          {[
            { icon: FolderGit2, title: "GitHub", detail: integrations.githubToken ? "Authenticated — higher API rate limit." : "Public access. Set GITHUB_TOKEN for a higher rate limit.", ok: integrations.github, label: integrations.githubToken ? "Token" : "Public" },
            { icon: Mail, title: "Email delivery", detail: integrations.email ? "Alerts and owner reminders can be sent." : "Set RESEND_API_KEY and EMAIL_FROM to send email.", ok: integrations.email, label: integrations.email ? "Connected" : "Not configured" },
            { icon: Database, title: "Report storage", detail: "Reports are stored in the local SQLite database.", ok: integrations.database, label: integrations.database ? "Connected" : "Unavailable" },
          ].map(({ icon: Icon, title, detail, ok, label }) => (
            <li key={title} className="flex items-center gap-4 px-5 py-4">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", ok ? "bg-ok-soft text-ok" : "bg-sunken text-muted-foreground")}><Icon className="size-[18px]" /></span>
              <div className="min-w-0 flex-1"><p className="font-semibold text-ink">{title}</p><p className="text-[13px] text-muted-foreground">{detail}</p></div>
              <Pill tone={ok ? "ok" : "neutral"}>{label}</Pill>
            </li>
          ))}
        </ul>
      </Panel>

      {/* Save bar: sticks above the mobile tab bar while there are unsaved changes */}
      <div className={cn("sticky bottom-20 z-10 transition-all lg:bottom-4", dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0")} aria-hidden={!dirty}>
        <div className="card flex items-center gap-3 px-4 py-3 shadow-pop">
          <Info className="size-4 shrink-0 text-brand" />
          <p className="flex-1 text-[14px] text-ink-soft">You have unsaved changes.</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setForm(initial)} disabled={saving} tabIndex={dirty ? 0 : -1}>Discard</Button>
          <Button type="submit" size="sm" disabled={saving || emailInvalid || thresholdInvalid} tabIndex={dirty ? 0 : -1}>{saving ? <LoaderCircle className="animate-spin" /> : null}{saving ? "Saving…" : "Save changes"}</Button>
        </div>
      </div>
    </form>
  );
}
