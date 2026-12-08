// Loads the dispatch log for the run metrics panel: its own source, so a failure is an inline
// notice and never takes the rest of the page down. Cached in memory for 30s like the dashboard.
import "server-only";
import { fetchDispatchLog } from "@/src/adapters/linear/dispatch-log";
import { fixtureFlags } from "@/src/config/env";
import dispatchLogFixture from "@/src/adapters/linear/__fixtures__/dispatch-log.json";
import { LinearError } from "@/src/adapters/linear/linear-adapter";
import type { DispatchLog } from "@/src/domain/run-metrics";
import { fixturesEnabled } from "./fixture-sources";
import { reasonOf, type Source } from "./load-dashboard";

interface Deps {
  read: () => Promise<DispatchLog>;
  now?: () => number;
  ttlMs?: number;
  log?: (line: string) => void;
}

export function createRunsLoader({ read, now = Date.now, ttlMs = 30_000, log = (l) => console.error(`[war-room] ${l}`) }: Deps) {
  let cached: { at: number; data: Promise<Source<DispatchLog>> } | null = null;
  return function load(): Promise<Source<DispatchLog>> {
    const t = now();
    if (cached && t - cached.at < ttlMs) return cached.data;
    const data = read().then(
      (d): Source<DispatchLog> => ({ status: "ok", data: d }),
      (e: unknown): Source<DispatchLog> => {
        log(`runs unavailable: ${e instanceof LinearError ? e.kind : "unexpected"}`);
        return { status: "unavailable", reason: reasonOf(e) };
      },
    );
    cached = { at: t, data };
    return data;
  };
}

/** The day every committed fixture run is dated; fixture mode moves it to today. */
const FIXTURE_DAY = "2026-12-05";

/**
 * Fixture mode (WAR_ROOM_FIXTURES=1): the real adapter over the committed fixture; no token, no network.
 * Runs are re-dated to `now`'s day, so the panel keeps showing rows as the real clock moves on.
 */
export const fixtureRuns = (now = new Date()) => {
  const body = JSON.stringify(dispatchLogFixture).replaceAll(FIXTURE_DAY, now.toISOString().slice(0, 10));
  return fetchDispatchLog({ apiKey: "fixture", now, fetch: async () => new Response(body, { status: 200 }) });
};

export const loadRunMetrics = createRunsLoader({ read: fixturesEnabled(fixtureFlags()) ? () => fixtureRuns() : () => fetchDispatchLog() });
