// Fixture mode (WAR_ROOM_FIXTURES=1): the real adapters read the committed test fixtures
// through a fake fetch, so the page renders without Linear or GitHub tokens or network.
// Used by the Playwright smoke test (npm run test:ui). Never on in a Vercel deployment.
import "server-only";
import { GitHubAdapter } from "@/src/adapters/github/github-adapter";
import { fetchDispatchLog } from "@/src/adapters/linear/dispatch-log";
import dispatchLogFixture from "@/src/adapters/linear/__fixtures__/dispatch-log.json";
import type { DispatchLog, DispatchRun } from "@/src/domain/run-metrics";
import mergedHistory from "@/src/adapters/github/__fixtures__/merged-history.json";
import pulls from "@/src/adapters/github/__fixtures__/pulls.json";
import runsPass from "@/src/adapters/github/__fixtures__/runs-pass.json";
import statusEmpty from "@/src/adapters/github/__fixtures__/status-empty.json";
import { LinearAdapter } from "@/src/adapters/linear/linear-adapter";
import linearDashboard from "@/src/adapters/linear/__fixtures__/dashboard.json";
import linearSettings from "@/src/adapters/linear/__fixtures__/settings.json";

/** The one repo with fixture PRs; every other watched repo has none. */
const FIXTURE_REPO = "saltylvn/the-war-room";
/** Placeholder credential: the fake fetch never sends it anywhere. */
const FAKE_TOKEN = "fixture";

export function fixturesEnabled(env: Record<string, string | undefined>): boolean {
  return env.WAR_ROOM_FIXTURES === "1" && !env.VERCEL;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Serves the fixtures by URL; anything unexpected is a 404 so it fails loudly in the adapter, never reaches the network. */
const fixtureFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  // The settings query (benchmark on hold) or the dashboard query.
  if (url.hostname === "api.linear.app") return json(String(init?.body).includes("FactorySettings") ? linearSettings : linearDashboard);
  if (url.hostname === "api.github.com") {
    const path = url.pathname;
    if (path.endsWith("/pulls")) return json(path === `/repos/${FIXTURE_REPO}/pulls` ? pulls : []);
    if (path.endsWith("/actions/runs")) return json(runsPass);
    if (/\/commits\/[^/]+\/status$/.test(path)) return json(statusEmpty);
    // Merged-PR history (GraphQL): the war-room page; every other repo has none.
    if (path === "/graphql") {
      const { variables } = JSON.parse(String(init?.body)) as { variables: { owner: string; name: string } };
      const empty = { data: { repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } } };
      return json(`${variables.owner}/${variables.name}` === FIXTURE_REPO ? mergedHistory : empty);
    }
    // Merged-PR search: 3 per repo, so the footer shows a stable fixture total.
    if (path === "/search/issues") return json({ total_count: 3, incomplete_results: false, items: [] });
  }
  return json({ message: "Not Found" }, 404);
};

export function fixtureSources() {
  return {
    linear: () => new LinearAdapter({ apiKey: FAKE_TOKEN, fetch: fixtureFetch }).getDashboard(),
    github: () => new GitHubAdapter({ token: FAKE_TOKEN, fetch: fixtureFetch }).getOpenPullRequests(),
    merged: (skip: readonly string[]) => new GitHubAdapter({ token: FAKE_TOKEN, fetch: fixtureFetch }).getMergedCount(skip),
    settings: () => new LinearAdapter({ apiKey: FAKE_TOKEN, fetch: fixtureFetch }).getFactorySettings(),
    history: () => new GitHubAdapter({ token: FAKE_TOKEN, fetch: fixtureFetch }).getMergedHistory(),
    runs: () => fixtureRuns(),
  };
}

const DAY_MS = 86_400_000;
/** A run line's instant: the dispatcher writes offsets as +HHMM, which Date.parse wants as +HH:MM. */
const instantOf = (at: string) => Date.parse(at.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));

/** `at` with its calendar date moved by whole days; the time and offset stay as written. */
function moveDays(at: string, days: number): string {
  const day = new Date(Date.parse(`${at.slice(0, 10)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
  return day + at.slice(10);
}

/**
 * Shifts fixture runs by whole days so the newest run falls on `now`'s UTC date and the gaps
 * between runs stay as committed. Relative to the fixture's own newest run, so it does not matter
 * which dates the fixture lines carry.
 */
export function shiftRuns(runs: DispatchRun[], now: Date): DispatchRun[] {
  if (runs.length === 0) return runs;
  const newest = Math.max(...runs.map((r) => instantOf(r.at)));
  const newestDay = Date.parse(new Date(newest).toISOString().slice(0, 10));
  const today = Date.parse(now.toISOString().slice(0, 10));
  const days = Math.round((today - newestDay) / DAY_MS);
  return runs.map((r) => ({ ...r, at: moveDays(r.at, days) }));
}

/** The fixture's own clock: its newest comment. The adapter reads the log as of then; the runs are then moved to `now`. */
const FIXTURE_CLOCK = new Date(Math.max(...dispatchLogFixture.data.issue.comments.nodes.map((n) => Date.parse(n.createdAt))));

/**
 * The real dispatch-log adapter over the committed fixture (no token, no network), with the runs
 * shifted to `now` so the panel keeps showing rows as the real clock moves on.
 */
export async function fixtureRuns(now = new Date()): Promise<DispatchLog> {
  const log = await fetchDispatchLog({ apiKey: FAKE_TOKEN, now: FIXTURE_CLOCK, fetch: async () => json(dispatchLogFixture) });
  return { ...log, runs: shiftRuns(log.runs, now) };
}
