"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Repository, Settings, WeeklyReport } from "@/lib/types";

export type RosterMember = { id: string; githubUsername: string; displayName: string | null };
export type Integrations = { github: boolean; githubToken: boolean; email: boolean; database: boolean };

type WorkspaceData = {
  repositories: Repository[];
  roster: RosterMember[];
  settings: Settings;
  integrations: Integrations;
  report: WeeklyReport | null;
  reports: WeeklyReport[];
};

type WorkspaceContextValue = WorkspaceData & {
  loading: boolean;
  loaded: boolean;
  crawling: boolean;
  refresh: () => Promise<void>;
  runCrawl: () => Promise<void>;
  api: <T = unknown>(path: string, options?: RequestInit) => Promise<T>;
};

export const defaultSettings: Settings = { timezone: "Asia/Bangkok", shallowThreshold: 20, alertEmail: "", notificationsEnabled: true };

const emptyData: WorkspaceData = {
  repositories: [],
  roster: [],
  settings: defaultSettings,
  integrations: { github: true, githubToken: false, email: false, database: false },
  report: null,
  reports: [],
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function logClientError(context: string, error: unknown, details: Record<string, unknown> = {}) {
  const loggedError = error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : error;
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  console.error(`[Commit Watch] ${context}${message ? `: ${message}` : ""}`, { ...details, error: loggedError });
}

export function errorText(error: unknown) { return error instanceof Error ? error.message : "Something went wrong."; }

export async function apiRequest<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  let status: number | undefined;
  try {
    const response = await fetch(path, { ...options, headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) } });
    status = response.status;
    const payload = await response.json().catch((error) => { logClientError("Failed to parse API response", error, { path, status }); return null; }) as unknown;
    if (!response.ok) {
      const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string" ? payload.error : `Request failed (${status}).`;
      throw new Error(message);
    }
    return payload as T;
  } catch (error) {
    logClientError("API request failed", error, { path, method: options?.method ?? "GET", status });
    throw error;
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<WorkspaceData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [crawling, setCrawling] = useState(false);
  const inFlight = useRef<Promise<void> | null>(null);

  useEffect(() => {
    const onError = (event: ErrorEvent) => logClientError("Unhandled browser error", event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => logClientError("Unhandled promise rejection", event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => { window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onRejection); };
  }, []);

  const refresh = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    setLoading(true);
    const task = (async () => {
      try {
        const [repositoryResult, rosterResult, settingsResult, currentResult, reportResult] = await Promise.all([
          apiRequest<{ repositories: Repository[] }>("/api/repositories?includeOwnerEmail=true"),
          apiRequest<{ roster: RosterMember[] }>("/api/roster"),
          apiRequest<{ settings: Settings; integrations: Integrations }>("/api/settings"),
          apiRequest<{ report: WeeklyReport | null }>("/api/reports/current"),
          apiRequest<{ reports: WeeklyReport[] }>("/api/reports"),
        ]);
        setData({
          repositories: repositoryResult.repositories ?? [],
          roster: rosterResult.roster ?? [],
          settings: settingsResult.settings ?? defaultSettings,
          integrations: settingsResult.integrations ?? emptyData.integrations,
          report: currentResult.report ?? null,
          reports: reportResult.reports ?? [],
        });
        setLoaded(true);
      } catch (error) {
        logClientError("Workspace refresh failed", error);
        toast.error("Couldn't load the workspace", { description: errorText(error) });
      } finally {
        setLoading(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = task;
    return task;
  }, []);

  // Load persisted workspace data once the client mounts.
  useEffect(() => { void refresh(); }, [refresh]);

  const runCrawl = useCallback(async () => {
    setCrawling(true);
    const id = toast.loading("Crawling GitHub…", { description: "Reading last week's commits from every monitored repository." });
    try {
      await apiRequest("/api/jobs/run", { method: "POST", body: JSON.stringify({}) });
      await refresh();
      toast.success("Weekly report updated", { id, description: "The latest snapshot is ready to review." });
    } catch (error) {
      logClientError("Weekly crawl failed", error);
      toast.error("Crawl failed", { id, description: errorText(error) });
    } finally {
      setCrawling(false);
    }
  }, [refresh]);

  const value = useMemo<WorkspaceContextValue>(() => ({ ...data, loading, loaded, crawling, refresh, runCrawl, api: apiRequest }), [data, loading, loaded, crawling, refresh, runCrawl]);
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useWorkspace must be used inside <WorkspaceProvider>.");
  return context;
}
