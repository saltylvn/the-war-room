// Loads ticket activity (state moves and signed comment lines, last 37 days) for the Commander
// attention panel: its own source with a 15-minute cache like merged history, never part of the
// 30-second dashboard load (up to 12 Linear pages a read). A failure is an inline notice and is
// asked again on the next load instead of being kept for 15 minutes.
import "server-only";
import { LinearError } from "@/src/adapters/linear/linear-adapter";
import { fetchTicketActivity } from "@/src/adapters/linear/ticket-activity";
import activityFixture from "@/src/adapters/linear/__fixtures__/ticket-activity.json";
import { fixtureFlags } from "@/src/config/env";
import type { TicketActivityLog } from "@/src/domain/ticket-activity";
import { fixturesEnabled } from "./fixture-sources";
import { reasonOf, type Source } from "./load-dashboard";

export const ACTIVITY_TTL_MS = 15 * 60_000;

interface Deps {
  read: () => Promise<TicketActivityLog>;
  now?: () => number;
  ttlMs?: number;
  log?: (line: string) => void;
}

export function createActivityLoader({ read, now = Date.now, ttlMs = ACTIVITY_TTL_MS, log = (l) => console.error(`[war-room] ${l}`) }: Deps) {
  let cached: { at: number; data: Promise<Source<TicketActivityLog>> } | null = null;
  return function load(): Promise<Source<TicketActivityLog>> {
    const t = now();
    if (cached && t - cached.at < ttlMs) return cached.data;
    const data: Promise<Source<TicketActivityLog>> = read().then(
      (d): Source<TicketActivityLog> => ({ status: "ok", data: d }),
      (e: unknown): Source<TicketActivityLog> => {
        log(`activity unavailable: ${e instanceof LinearError ? e.kind : "unexpected"}`);
        if (cached?.data === data) cached = null;
        return { status: "unavailable", reason: reasonOf(e) };
      },
    );
    cached = { at: t, data };
    return data;
  };
}

/** Fixture mode (WAR_ROOM_FIXTURES=1): the real adapter over the committed fixture; no token, no network. */
export const fixtureActivity = (now = new Date()) => {
  const body = JSON.stringify(activityFixture);
  return fetchTicketActivity({ apiKey: "fixture", now, fetch: async () => new Response(body, { status: 200 }) });
};

export const loadTicketActivity = createActivityLoader({
  read: fixturesEnabled(fixtureFlags()) ? () => fixtureActivity() : () => fetchTicketActivity(),
});
