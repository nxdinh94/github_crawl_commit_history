import type { LucideIcon } from "lucide-react";
import { avatarHue, initials, statusMeta } from "@/lib/format";
import type { ContributorStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, meta, actions }: { title: string; description?: React.ReactNode; meta?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {meta ? <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">{meta}</div> : null}
        <h1 className="text-[26px] leading-tight font-semibold text-ink sm:text-[30px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-[65ch] text-[15px] text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Panel({ title, description, actions, children, className, bodyClassName, id }: { title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string; id?: string }) {
  return (
    <section id={id} className={cn("card min-w-0 overflow-hidden", className)}>
      {title || actions ? (
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0">
            {title ? <h2 className="text-base font-semibold text-ink">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

const toneClass = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  alert: "bg-alert-soft text-alert",
  neutral: "bg-neutral-soft text-neutral",
  brand: "bg-brand-soft text-brand-ink",
} as const;
export type Tone = keyof typeof toneClass;

export function Pill({ tone, children, className, dot = true }: { tone: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap", toneClass[tone], className)}>
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: ContributorStatus; className?: string }) {
  const meta = statusMeta[status];
  return <Pill tone={meta.tone} className={className}>{meta.label}</Pill>;
}

export function Dot({ tone, className }: { tone: Tone; className?: string }) {
  const color = { ok: "bg-ok", warn: "bg-warn", alert: "bg-alert", neutral: "bg-faint", brand: "bg-brand" }[tone];
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", color, className)} aria-hidden="true" />;
}

export function Avatar({ username, src, size = 32 }: { username: string; src?: string | null; size?: number }) {
  const hue = avatarHue(username);
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full bg-sunken" style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-hidden="true"
      className="inline-grid shrink-0 place-items-center rounded-full bg-[oklch(0.93_0.045_var(--h))] font-semibold text-[oklch(0.42_0.12_var(--h))] dark:bg-[oklch(0.33_0.07_var(--h))] dark:text-[oklch(0.88_0.08_var(--h))]"
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.36), "--h": hue } as React.CSSProperties}
    >
      {initials(username)}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, children, action, compact }: { icon: LucideIcon; title: string; children?: React.ReactNode; action?: React.ReactNode; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", compact ? "px-6 py-10" : "px-6 py-16")}>
      <span className="mb-4 grid size-11 place-items-center rounded-full bg-brand-soft text-brand-ink"><Icon className="size-5" /></span>
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {children ? <p className="mt-1 max-w-[46ch] text-[14px] text-muted-foreground">{children}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-5 py-4">
          <span className="shimmer size-8 rounded-full" />
          <span className="flex-1 space-y-2"><span className="shimmer block h-3 w-1/3" /><span className="shimmer block h-2.5 w-1/5" /></span>
          <span className="shimmer h-5 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function Callout({ tone = "brand", icon: Icon, title, children, action }: { tone?: Tone; icon: LucideIcon; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  const border = { ok: "border-ok/30", warn: "border-warn/30", alert: "border-alert/30", neutral: "border-line", brand: "border-brand/25" }[tone];
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border p-4", border, toneClass[tone].split(" ")[0])} role="status">
      <Icon className={cn("mt-0.5 size-5 shrink-0", toneClass[tone].split(" ")[1])} />
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-ink">{title}</p>
          {children ? <p className="text-[13px] text-ink-soft">{children}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 gap-2">{action}</div> : null}
      </div>
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line-strong bg-sunken px-1.5 py-px font-mono text-[11px] text-muted-foreground">{children}</kbd>;
}
