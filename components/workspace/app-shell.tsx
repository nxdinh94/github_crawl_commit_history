"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { BookUser, FolderGit2, History, LayoutDashboard, LoaderCircle, Monitor, Moon, Play, RefreshCw, Settings2, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useWorkspace } from "./workspace-provider";

type NavItem = { href: string; label: string; short: string; icon: typeof LayoutDashboard; match: (path: string) => boolean };

const navItems: NavItem[] = [
  { href: "/", label: "Overview", short: "Overview", icon: LayoutDashboard, match: (path) => path === "/" },
  { href: "/students", label: "Students", short: "Students", icon: BookUser, match: (path) => path.startsWith("/students") },
  { href: "/repositories", label: "Repositories", short: "Repos", icon: FolderGit2, match: (path) => path.startsWith("/repositories") },
  { href: "/reports", label: "Reports", short: "Reports", icon: History, match: (path) => path.startsWith("/reports") },
  { href: "/settings", label: "Settings", short: "Settings", icon: Settings2, match: (path) => path.startsWith("/settings") },
];

const legacyHashes: Record<string, string> = { overview: "/", repositories: "/repositories", roster: "/students", history: "/reports", settings: "/settings" };

function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" className="fill-brand" />
      <path d="M10 9v14M10 16h6a6 6 0 0 0 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="text-white dark:text-[#0e1117]" />
      <circle cx="10" cy="9" r="2.6" className="fill-white dark:fill-[#0e1117]" />
      <circle cx="10" cy="23" r="2.6" className="fill-white dark:fill-[#0e1117]" />
      <circle cx="22" cy="10" r="2.6" className="fill-white dark:fill-[#0e1117]" />
    </svg>
  );
}

export function ThemeSwitcher({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // next-themes only knows the stored theme after hydration.
  useEffect(() => setMounted(true), []); // eslint-disable-line react-hooks/set-state-in-effect
  const options = [
    { value: "light", label: "Light theme", icon: Sun },
    { value: "system", label: "System theme", icon: Monitor },
    { value: "dark", label: "Dark theme", icon: Moon },
  ];
  return (
    <div role="radiogroup" aria-label="Color theme" className={cn("inline-flex rounded-lg border border-line bg-sunken p-0.5", className)}>
      {options.map(({ value, label, icon: Icon }) => {
        const active = mounted && theme === value;
        return (
          <button key={value} type="button" role="radio" aria-checked={active} aria-label={label} title={label} onClick={() => setTheme(value)}
            className={cn("grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:text-ink", active && "bg-surface text-ink shadow-card")}>
            <Icon className="size-3.5" />
          </button>
        );
      })}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { report, roster, repositories, reports, loading, refresh, runCrawl, crawling, integrations, loaded } = useWorkspace();
  const followUp = report?.contributors.filter((item) => item.status !== "ok").length ?? 0;
  const counts: Record<string, number | undefined> = { "/": followUp || undefined, "/students": roster.length || undefined, "/repositories": repositories.length || undefined, "/reports": reports.length || undefined };
  const active = navItems.find((item) => item.match(pathname)) ?? navItems[0];

  // Old bookmarks used hash navigation (/#repositories); send them to the real routes.
  useEffect(() => {
    const redirect = () => {
      const target = legacyHashes[window.location.hash.slice(1)];
      if (window.location.pathname === "/" && target && target !== "/") router.replace(target);
    };
    redirect();
    window.addEventListener("hashchange", redirect);
    return () => window.removeEventListener("hashchange", redirect);
  }, [pathname, router]);

  const crawlButton = (
    <Button size="sm" onClick={() => void runCrawl()} disabled={crawling || !integrations.github || !repositories.length} title={!repositories.length ? "Add a repository first" : "Crawl last week's commits"}>
      {crawling ? <LoaderCircle className="animate-spin" /> : <Play />}
      {crawling ? "Crawling…" : "Run crawl"}
    </Button>
  );

  return (
    <div className="min-h-screen">
      <a className="skip-link" href="#main">Skip to content</a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface lg:flex" aria-label="Sidebar">
        <Link href="/" className="flex items-center gap-2.5 px-5 pt-5 pb-6">
          <BrandMark className="size-8" />
          <span>
            <span className="block text-[15px] leading-tight font-semibold text-ink">Commit Watch</span>
            <span className="block text-[12px] text-muted-foreground">Class activity monitor</span>
          </span>
        </Link>
        <nav aria-label="Main navigation" className="flex flex-col gap-0.5 px-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.match(pathname);
            const count = counts[item.href];
            return (
              <Link key={item.href} href={item.href} aria-current={isActive ? "page" : undefined}
                className={cn("group flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] font-medium text-ink-soft transition-colors hover:bg-sunken hover:text-ink", isActive && "bg-brand-soft text-brand-ink hover:bg-brand-soft hover:text-brand-ink")}>
                <Icon className="size-[18px] shrink-0" strokeWidth={1.9} />
                <span className="flex-1">{item.label}</span>
                {count !== undefined ? (
                  <span className={cn("tabular min-w-6 rounded-md px-1.5 text-center text-[12px] font-semibold", item.href === "/" ? "bg-alert-soft text-alert" : "bg-sunken text-muted-foreground group-aria-[current=page]:bg-surface/70")}
                    aria-label={item.href === "/" ? `${count} need follow-up` : `${count}`}>{count}</span>
                ) : null}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3 border-t border-line px-5 py-4">
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <span className={cn("size-2 rounded-full", !loaded ? "bg-faint" : integrations.database ? "bg-ok" : "bg-alert")} aria-hidden="true" />
            <span>{!loaded ? "Connecting…" : integrations.database ? "Workspace connected" : "Database unavailable"}</span>
          </div>
          <ThemeSwitcher />
        </div>
      </aside>

      <div className="lg:pl-60">
        {/* Top bar */}
        <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur supports-[backdrop-filter]:bg-canvas/70">
          <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Link href="/" className="flex items-center gap-2 lg:hidden" aria-label="Commit Watch home"><BrandMark className="size-7" /></Link>
            <p className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink lg:font-medium lg:text-muted-foreground">
              <span className="lg:hidden">{active.label}</span>
              <span className="hidden lg:inline">{report?.completedAt ? <>Last crawl <span className="text-ink">{formatRelative(report.completedAt)}</span></> : loaded ? "No crawl yet" : ""}</span>
            </p>
            <Button variant="outline" size="icon-sm" onClick={() => void refresh()} disabled={loading} aria-label="Reload workspace data" title="Reload workspace data">
              <RefreshCw className={cn(loading && "animate-spin")} />
            </Button>
            {crawlButton}
          </div>
        </header>

        <main id="main" tabIndex={-1} className="mx-auto max-w-[1400px] px-4 pt-6 pb-28 outline-none sm:px-6 lg:px-8 lg:pt-8 lg:pb-16">
          {children}
        </main>
      </div>

      {/* Mobile tab bar */}
      <nav aria-label="Main navigation" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.match(pathname);
            const count = counts[item.href];
            return (
              <li key={item.href}>
                <Link href={item.href} aria-current={isActive ? "page" : undefined} aria-label={item.label}
                  className={cn("relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted-foreground", isActive && "text-brand")}>
                  <Icon className="size-5" strokeWidth={isActive ? 2.2 : 1.8} />
                  {item.short}
                  {item.href === "/" && count ? <span className="absolute top-1 left-1/2 ml-2 min-w-4 rounded-full bg-alert px-1 text-center text-[10px] leading-4 font-semibold text-white dark:text-[#0e1117]">{count}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
