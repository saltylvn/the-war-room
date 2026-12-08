// Loads everything the page shows, one source at a time: a failing source becomes an
// inline notice, never a broken page. Cached in memory for 30s to spare the APIs.
import "server-only";
import { GitHubAdapter, GitHubError, type MergedCount, type RepoPullRequests } from "@/src/adapters/github/github-adapter";
import { type FactorySettings, heldRepos } from "@/src/adapters/linear/factory-settings";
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
  /** Merged count, leaving out the repos on hold. */
  merged: (skip: readonly string[]) => Promise<MergedCount>;
  settings: () => Promise<FactorySettings>;
  now?: () => number;
  ttlMs?: number;
  log?: (line: string) => void;
}

export function createLoader({ linear, github, merged, settings, now = Date.now, ttlMs = 30_000, log = (l) => console.error(`[war-room] ${l}`) }: LoaderDeps) {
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
    // The merged count waits for the hold list; unreadable settings skip nothing (never hide a project).
    const held = settle<readonly string[]>("settings", async () => heldRepos(await settings()));
    const mergedCount = held.then((h) => settle("merged", () => merged(h.status === "ok" ? h.data : [])));
    const data = Promise.all([settle("linear", linear), settle("github", github), mergedCount, held]).then(([l, g, m, h]) => ({
      linear: l,
      github: g,
      merged: m,
      held: h,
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
      },
);
