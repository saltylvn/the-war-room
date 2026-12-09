// Loads everything the page shows, one source at a time: a failing source becomes an
// inline notice, never a broken page. Cached in memory for 30s to spare the APIs; merged PR
// history (the Payoff panel, up to 24 GraphQL points a load) for 15 minutes when complete.
import "server-only";
import { GitHubAdapter, GitHubError, type MergedCount, type MergedHistory, type RepoPullRequests } from "@/src/adapters/github/github-adapter";
import { type FactorySettings, heldRepos } from "@/src/adapters/linear/factory-settings";
import { fetchDispatchLog } from "@/src/adapters/linear/dispatch-log";
import { LinearAdapter, LinearError, type LinearDashboard } from "@/src/adapters/linear/linear-adapter";
import { fixtureFlags } from "@/src/config/env";
import type { DispatchLog } from "@/src/domain/run-metrics";
import { fixtureSources, fixturesEnabled } from "./fixture-sources";

export type Source<T> = { status: "ok"; data: T } | { status: "unavailable"; reason: string };

export interface DashboardData {
  linear: Source<LinearDashboard>;
  github: Source<RepoPullRequests[]>;
  /** Merged PRs across watched repos (footer). */
  /** Merged PRs across watched repos not on hold (footer). */
  merged: Source<MergedCount>;
  /** Repos on hold ("off" in the Factory settings doc), or why the doc couldn't be read. */
  held: Source<readonly string[]>;
  /** Merged PR history across watched repos (Payoff panel). */
  history: Source<MergedHistory>;
  /** Dispatch log for the run metrics panel. */
  runs: Source<DispatchLog>;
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
  /** Merged count, leaving out the repos on hold. */
  merged: (skip: readonly string[]) => Promise<MergedCount>;
  settings: () => Promise<FactorySettings>;
  history: () => Promise<MergedHistory>;
  /** The dispatch log (run metrics panel). */
  runs: () => Promise<DispatchLog>;
  now?: () => number;
  ttlMs?: number;
  /** History changes slowly and costs the most: its own, longer cache. */
  historyTtlMs?: number;
  log?: (line: string) => void;
}

export function createLoader({ linear, github, merged, settings, history, runs, now = Date.now, ttlMs = 30_000, historyTtlMs = 15 * 60_000, log = (l) => console.error(`[war-room] ${l}`) }: LoaderDeps) {
  async function settle<T>(name: string, fn: () => Promise<T>): Promise<Source<T>> {
    try {
      return { status: "ok", data: await fn() };
    } catch (e) {
      log(`${name} unavailable: ${e instanceof LinearError || e instanceof GitHubError ? e.kind : "unexpected"}`);
      return { status: "unavailable", reason: reasonOf(e) };
    }
  }

  let cachedHistory: { at: number; data: Promise<Source<MergedHistory>> } | null = null;
  function historySource(t: number): Promise<Source<MergedHistory>> {
    if (cachedHistory && t - cachedHistory.at < historyTtlMs) return cachedHistory.data;
    const data = settle("history", history).then((s) => {
      // Only a complete history is kept for the long TTL. An outage or a repo that couldn't be
      // read is asked again on the next load.
      const incomplete = s.status === "unavailable" || s.data.unreadable.length > 0;
      if (incomplete && cachedHistory?.data === data) cachedHistory = null;
      return s;
    });
    cachedHistory = { at: t, data };
    return data;
  }

  let cached: { at: number; data: Promise<DashboardData> } | null = null;
  return function load(): Promise<DashboardData> {
    const t = now();
    if (cached && t - cached.at < ttlMs) return cached.data;
    // The merged count waits for the hold list; unreadable settings skip nothing (never hide a project).
    const held = settle<readonly string[]>("settings", async () => heldRepos(await settings()));
    const mergedCount = held.then((h) => settle("merged", () => merged(h.status === "ok" ? h.data : [])));
    const data = Promise.all([settle("linear", linear), settle("github", github), mergedCount, held, historySource(t), settle("runs", runs)]).then(([l, g, m, h, hist, r]) => ({
      linear: l,
      github: g,
      merged: m,
      held: h,
      history: hist,
      runs: r,
      fetchedAt: new Date(t).toISOString(),
    }));
    cached = { at: t, data };
    return data;
  };
}

export const loadDashboard = createLoader(
  fixturesEnabled(fixtureFlags())
    ? fixtureSources()
    : {
        linear: () => new LinearAdapter().getDashboard(),
        github: () => new GitHubAdapter().getOpenPullRequests(),
        merged: (skip) => new GitHubAdapter().getMergedCount(skip),
        settings: () => new LinearAdapter().getFactorySettings(),
        history: () => new GitHubAdapter().getMergedHistory(),
        runs: () => fetchDispatchLog(),
      },
);
