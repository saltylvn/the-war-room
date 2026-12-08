// Loads everything the page shows, one source at a time: a failing source becomes an
// inline notice, never a broken page. Cached in memory for 30s to spare the APIs.
import "server-only";
import { GitHubAdapter, GitHubError, type MergedCount, type RepoPullRequests } from "@/src/adapters/github/github-adapter";
import { LinearAdapter, LinearError, type LinearDashboard } from "@/src/adapters/linear/linear-adapter";
import type { DispatchLog } from "@/src/domain/run-metrics";
import { fixtureSources, fixturesEnabled } from "./fixture-sources";

export type Source<T> = { status: "ok"; data: T } | { status: "unavailable"; reason: string };

export interface DashboardData {
  linear: Source<LinearDashboard>;
  github: Source<RepoPullRequests[]>;
  /** Merged PRs across watched repos (footer). */
  merged: Source<MergedCount>;
  /** Dispatch log for the run metrics panel; its own loader (load-run-metrics.ts). */
  runs?: Source<DispatchLog>;
  fetchedAt: string;
}

const REASONS = {
  auth: "token missing or rejected",
  rate_limit: "rate limited",
  network: "unreachable",
  invalid_response: "unexpected response",
  api: "API error",
} as const;

/** A short, safe reason for the page: the error kind only, never its message. */
export function reasonOf(e: unknown): string {
  return e instanceof LinearError || e instanceof GitHubError ? REASONS[e.kind] : "unexpected error";
}

interface LoaderDeps {
  linear: () => Promise<LinearDashboard>;
  github: () => Promise<RepoPullRequests[]>;
  merged: () => Promise<MergedCount>;
  now?: () => number;
  ttlMs?: number;
  log?: (line: string) => void;
}

export function createLoader({ linear, github, merged, now = Date.now, ttlMs = 30_000, log = (l) => console.error(`[war-room] ${l}`) }: LoaderDeps) {
  async function settle<T>(name: string, fn: () => Promise<T>): Promise<Source<T>> {
    try {
      return { status: "ok", data: await fn() };
    } catch (e) {
      log(`${name} unavailable: ${e instanceof LinearError || e instanceof GitHubError ? e.kind : "unexpected"}`);
      return { status: "unavailable", reason: reasonOf(e) };
    }
  }

  let cached: { at: number; data: Promise<DashboardData> } | null = null;
  return function load(): Promise<DashboardData> {
    const t = now();
    if (cached && t - cached.at < ttlMs) return cached.data;
    const data = Promise.all([settle("linear", linear), settle("github", github), settle("merged", merged)]).then(([l, g, m]) => ({
      linear: l,
      github: g,
      merged: m,
      fetchedAt: new Date(t).toISOString(),
    }));
    cached = { at: t, data };
    return data;
  };
}

export const loadDashboard = createLoader(
  fixturesEnabled(process.env)
    ? fixtureSources()
    : {
        linear: () => new LinearAdapter().getDashboard(),
        github: () => new GitHubAdapter().getOpenPullRequests(),
        merged: () => new GitHubAdapter().getMergedCount(),
      },
);
