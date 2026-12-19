// Loads everything the page shows, one source at a time: a failing source becomes an
// inline notice, never a broken page. Cached in memory for a minute to spare the APIs; merged PR
// history (the Payoff panel, up to 24 GraphQL points a load) for 15 minutes when complete.
//
// The ticket board is the one source with a fallback: when GitHub is unreachable (network, 5xx, rate
// limit) the last good board stays on the page and `staleSince` says since when. It lives in this
// module's memory, so it is per server instance (a cold instance has none and shows the notice). A
// 401, 403 or 404 is a configuration error and is never hidden behind old data.
import "server-only";
import { getBoard } from "@/src/adapters/github/board";
import { getBuildsToday, getDispatchLog, getFactoryConfig, getKillSwitch, getSettings } from "@/src/adapters/github/factory-log";
import type { FactoryConfig } from "@/src/domain/guardrails";
import { GitHubAdapter, GitHubError, type MergedCount, type MergedHistory, type RepoPullRequests } from "@/src/adapters/github/github-adapter";
import { GitHubHttp, GitHubHttpError } from "@/src/adapters/github/http";
import { fixtureFlags } from "@/src/config/env";
import { KILL_SWITCH_UNKNOWN, type KillSwitch, type TicketBoard } from "@/src/domain/model";
import type { DispatchLog } from "@/src/domain/run-metrics";
import { type FactorySettings, heldRepos } from "@/src/domain/settings";
import { fixtureSources, fixturesEnabled } from "./fixture-sources";

export type Source<T> = { status: "ok"; data: T } | { status: "unavailable"; reason: string };

/** The ticket board plus how many open issues were left off for breaking the queue's label rules. */
export type Tickets = TicketBoard & { skipped: number };

export interface DashboardData {
  tickets: Source<Tickets>;
  /** ISO time GitHub became unreachable. Set only when `tickets` is the last good board, not a fresh one. */
  staleSince?: string;
  /** The kill switch as last reported to the queue; `{ on: null }` (unknown) when it cannot be read, never off. */
  killSwitch: KillSwitch;
  github: Source<RepoPullRequests[]>;
  /** Merged PRs across watched repos not on hold (footer). */
  merged: Source<MergedCount>;
  /** Repos on hold ("off" in the Factory settings file), or why the file couldn't be read. */
  held: Source<readonly string[]>;
  /** The Factory settings file (mode and every repo's setting), for the read-only Settings view. */
  settings: Source<FactorySettings>;
  /** Breacher builds in today's dispatch runs; null when the log couldn't be read or counted. */
  buildsToday: number | null;
  /** Merged PR history across watched repos (Payoff panel). */
  history: Source<MergedHistory>;
  /** Dispatch log for the run metrics panel. */
  runs: Source<DispatchLog>;
  /** The Factory's guardrail config (caps, merge gate, identity, risky paths, stage models), for the Guardrails panel. */
  config: Source<FactoryConfig>;
  fetchedAt: string;
}

const REASONS = {
  auth: "token missing or rejected",
  rate_limit: "rate limited",
  network: "unreachable",
  invalid_response: "unexpected response",
  api: "API error",
} as const;

/**
 * A short, safe reason for the page: fixed text per error kind, never the error's message. A 401 or
 * 403 says which token permission to fix (the queue repo needs Issues read and Contents read; the
 * pull request panels need Pull requests read).
 */
export function reasonOf(e: unknown): string {
  if (e instanceof GitHubHttpError) return httpReason(e);
  return e instanceof GitHubError ? REASONS[e.kind] : "unexpected error";
}

function httpReason(e: GitHubHttpError): string {
  switch (e.kind) {
    case "unauthorized":
      return "GitHub rejected the token (401): set a valid GITHUB_TOKEN";
    case "forbidden":
      return "the token lacks permission (403): it needs Issues read and Contents read on the queue repo";
    case "not-found":
      return "not found (404): the token may lack Issues read and Contents read on the queue repo";
    case "rate-limited":
      return "rate limited";
    case "network":
      return "unreachable";
    case "bad-response":
      return e.status !== null && e.status >= 500 ? `GitHub server error (HTTP ${e.status})` : "unexpected response";
  }
}

/** Only the error's kind goes to the log: never its message, which could carry text from GitHub. */
function kindOf(e: unknown): string {
  return e instanceof GitHubHttpError || e instanceof GitHubError ? e.kind : "unexpected";
}

/** GitHub itself could not answer: the connection failed, it answered 5xx, or the rate limit is hit. Not a rejected token or a changed shape. */
function unreachable(e: unknown): boolean {
  if (!(e instanceof GitHubHttpError)) return false;
  return e.kind === "network" || e.kind === "rate-limited" || (e.kind === "bad-response" && e.status !== null && e.status >= 500);
}

interface LoaderDeps {
  tickets: () => Promise<Tickets>;
  github: () => Promise<RepoPullRequests[]>;
  /** Merged count, leaving out the repos on hold. */
  merged: (skip: readonly string[]) => Promise<MergedCount>;
  settings: () => Promise<FactorySettings>;
  /** Breacher builds in today's dispatch runs, or null when the log is too long to count. */
  buildsToday: () => Promise<number | null>;
  killSwitch: () => Promise<KillSwitch>;
  history: () => Promise<MergedHistory>;
  /** The dispatch log (run metrics panel). */
  runs: () => Promise<DispatchLog>;
  /** The guardrail config files. */
  config: () => Promise<FactoryConfig>;
  now?: () => number;
  ttlMs?: number;
  /** History changes slowly and costs the most: its own, longer cache. */
  historyTtlMs?: number;
  log?: (line: string) => void;
}

export function createLoader({ tickets, github, merged, settings, buildsToday, killSwitch, history, runs, config, now = Date.now, ttlMs = 60_000, historyTtlMs = 15 * 60_000, log = (l) => console.error(`[war-room] ${l}`) }: LoaderDeps) {
  async function settle<T>(name: string, fn: () => Promise<T>): Promise<Source<T>> {
    try {
      return { status: "ok", data: await fn() };
    } catch (e) {
      log(`${name} unavailable: ${kindOf(e)}`);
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

  // The last good board and, during an outage, when the first failed read after it happened.
  let lastGood: Tickets | null = null;
  let failingSince: number | null = null;
  async function ticketsSource(t: number): Promise<{ source: Source<Tickets>; staleSince?: string }> {
    try {
      const data = await tickets();
      lastGood = data;
      failingSince = null;
      return { source: { status: "ok", data } };
    } catch (e) {
      log(`tickets unavailable: ${kindOf(e)}`);
      if (lastGood !== null && unreachable(e)) {
        failingSince ??= t;
        return { source: { status: "ok", data: lastGood }, staleSince: new Date(failingSince).toISOString() };
      }
      failingSince = null; // not an outage (or nothing to fall back to): no claim of staleness
      return { source: { status: "unavailable", reason: reasonOf(e) } };
    }
  }

  /** The kill switch reader never throws; if it does anyway, that is unknown, never off. */
  const killSwitchSource = (): Promise<KillSwitch> =>
    killSwitch().catch((e: unknown) => {
      log(`killSwitch unavailable: ${kindOf(e)}`);
      return KILL_SWITCH_UNKNOWN;
    });

  const buildsTodaySource = (): Promise<number | null> =>
    buildsToday().catch((e: unknown) => {
      log(`buildsToday unavailable: ${kindOf(e)}`);
      return null;
    });

  let cached: { at: number; data: Promise<DashboardData> } | null = null;
  return function load(): Promise<DashboardData> {
    const t = now();
    if (cached && t - cached.at < ttlMs) return cached.data;
    // One read of the settings file serves the hold list, the Settings view and (through the hold
    // list) the merged count. Unreadable settings skip nothing (never hide a project).
    const settingsSource = settle("settings", settings);
    const held = settingsSource.then((s): Source<readonly string[]> => (s.status === "ok" ? { status: "ok", data: heldRepos(s.data) } : s));
    const mergedCount = held.then((h) => settle("merged", () => merged(h.status === "ok" ? h.data : [])));
    const data = Promise.all([ticketsSource(t), killSwitchSource(), settle("github", github), mergedCount, held, settingsSource, buildsTodaySource(), historySource(t), settle("runs", runs), settle("config", config)]).then(
      ([tk, ks, g, m, h, s, builds, hist, r, c]): DashboardData => ({
        tickets: tk.source,
        ...(tk.staleSince !== undefined ? { staleSince: tk.staleSince } : {}),
        killSwitch: ks,
        github: g,
        merged: m,
        held: h,
        settings: s,
        buildsToday: builds,
        history: hist,
        runs: r,
        config: c,
        fetchedAt: new Date(t).toISOString(),
      }),
    );
    cached = { at: t, data };
    return data;
  };
}

/** One read-only client for the whole War Room: its ETag cache is shared by every read, so a quiet file or log is a free 304. */
const http = new GitHubHttp();

export const loadDashboard = createLoader(
  fixturesEnabled(fixtureFlags())
    ? fixtureSources()
    : {
        tickets: () => getBoard({ http }),
        github: () => new GitHubAdapter().getOpenPullRequests(),
        merged: (skip) => new GitHubAdapter().getMergedCount(skip),
        settings: () => getSettings({ http }),
        buildsToday: () => getBuildsToday({ http }),
        killSwitch: () => getKillSwitch({ http, log: (l) => console.error(`[war-room] ${l}`) }),
        history: () => new GitHubAdapter().getMergedHistory(),
        runs: () => getDispatchLog({ http }),
        config: () => getFactoryConfig({ http }),
      },
);
