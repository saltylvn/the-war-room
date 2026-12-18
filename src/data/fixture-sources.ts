// Fixture mode (WAR_ROOM_FIXTURES=1): the real adapters read the committed test fixtures
// through a fake fetch, so the page renders without a GitHub token or network.
// Used by the Playwright smoke test (npm run test:ui). Never on in a Vercel deployment.
import "server-only";
import { getBoard } from "@/src/adapters/github/board";
import { getBuildsToday, getDispatchLog, getFactoryConfig, getKillSwitch, getSettings } from "@/src/adapters/github/factory-log";
import { FACTORY_CONFIG_FILES } from "@/src/adapters/github/__fixtures__/factory-config";
import { GitHubAdapter } from "@/src/adapters/github/github-adapter";
import { GitHubHttp } from "@/src/adapters/github/http";
import boardFixture from "@/src/adapters/github/__fixtures__/board.json";
import log188 from "@/src/adapters/github/__fixtures__/log-188.json";
import log189 from "@/src/adapters/github/__fixtures__/log-189.json";
import mergedHistory from "@/src/adapters/github/__fixtures__/merged-history.json";
import pulls from "@/src/adapters/github/__fixtures__/pulls.json";
import reviewsFixture from "@/src/adapters/github/__fixtures__/pr-reviews.json";
import runsPass from "@/src/adapters/github/__fixtures__/runs-pass.json";
import statusEmpty from "@/src/adapters/github/__fixtures__/status-empty.json";
import { CONFIG_PATHS, QUEUE_ISSUES, QUEUE_REPO, SETTINGS_PATH } from "@/src/config/github";
import type { DispatchLog, DispatchRun } from "@/src/domain/run-metrics";

/** The one repo with fixture PRs; every other watched repo has none. */
const FIXTURE_REPO = "saltylvn/the-war-room";
/** Placeholder credential: the fake fetch never sends it anywhere. */
const FAKE_TOKEN = "fixture";
const QUEUE = `/repos/${QUEUE_REPO.full}`;
const PAGE = 100;

/**
 * The settings file as the contents API would serve it. The same document as
 * adapters/github/__fixtures__/settings.md (a test keeps them equal); written here because a markdown
 * file cannot be imported by the app's bundler.
 */
const SETTINGS_DOC = [
  "# Factory settings",
  "",
  "```json",
  JSON.stringify(
    {
      version: 1,
      mode: "guarded",
      repos: {
        "saltylvn/the-factory": "guarded",
        "saltylvn/the-war-room": "guarded",
        "saltylvn/frisco": "off",
        "saltylvn/scope": "off",
        "saltylvn/atlas-optim": "off",
        "saltylvn/benchmark": "off",
        "saltylvn/handoff": "off",
      },
      updatedAt: "2026-12-10T00:00:00Z",
    },
    null,
    2,
  ),
  "```",
  "",
].join("\n");

/**
 * Sample data instead of GitHub, in one of two ways:
 * - local fixture mode, `WAR_ROOM_FIXTURES=1`, never honoured in a Vercel deployment;
 * - the public demo, `WAR_ROOM_DEMO=1`, for a deployment anyone can open. It refuses to start when a GitHub
 *   token is also configured, so a public demo can never sit beside real credentials or serve real data.
 */
export function fixturesEnabled(env: Record<string, string | undefined>): boolean {
  if (env.WAR_ROOM_DEMO === "1") {
    if (env.GITHUB_TOKEN_SET) {
      throw new Error("WAR_ROOM_DEMO=1 is set together with GITHUB_TOKEN: refusing to start. The demo serves sample data only; remove one of them.");
    }
    return true;
  }
  return env.WAR_ROOM_FIXTURES === "1" && !env.VERCEL;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
/** Page `n` (from the `page` query) of a comment list, 100 to a page, as the REST API serves it. */
const pageOf = (all: readonly unknown[], url: URL) => {
  const n = Number(url.searchParams.get("page") ?? 1);
  return all.slice((n - 1) * PAGE, n * PAGE);
};

/** Serves the fixtures by URL; anything unexpected is a 404 so it fails loudly in the adapter, never reaches the network. */
const fixtureFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.hostname === "api.github.com") {
    const path = url.pathname;
    // The queue repo: the Factory's own files and its log issues.
    if (path === `${QUEUE}/contents/${SETTINGS_PATH}`) return new Response(SETTINGS_DOC, { status: 200 });
    for (const [key, file] of Object.entries(CONFIG_PATHS)) {
      if (path === `${QUEUE}/contents/${file}`) return new Response(FACTORY_CONFIG_FILES[key as keyof typeof CONFIG_PATHS], { status: 200 });
    }
    if (path === `${QUEUE}/issues/${QUEUE_ISSUES.dispatchLog}/comments`) return json(pageOf(log188, url));
    if (path === `${QUEUE}/issues/${QUEUE_ISSUES.decisionLog}`) return json({ comments: log189.length });
    if (path === `${QUEUE}/issues/${QUEUE_ISSUES.decisionLog}/comments`) return json(pageOf(log189, url));
    if (path.endsWith("/pulls")) return json(path === `/repos/${FIXTURE_REPO}/pulls` ? pulls : []);
    if (path.endsWith("/actions/runs")) return json(runsPass);
    if (/\/commits\/[^/]+\/status$/.test(path)) return json(statusEmpty);
    // GraphQL, by operation name: the board, Sentinel's reviews, or merged-PR history (the war-room page; every other repo has none).
    if (path === "/graphql") {
      const { query, variables } = JSON.parse(String(init?.body)) as { query: string; variables: { owner: string; name: string } };
      if (query.includes("query WarRoomBoard")) return json(boardFixture);
      if (query.includes("query WarRoomReviews")) return json(reviewsFixture);
      const empty = { data: { repository: { pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } } };
      return json(`${variables.owner}/${variables.name}` === FIXTURE_REPO ? mergedHistory : empty);
    }
    // Merged-PR search: 3 per repo, so the footer shows a stable fixture total.
    if (path === "/search/issues") return json({ total_count: 3, incomplete_results: false, items: [] });
  }
  return json({ message: "Not Found" }, 404);
};

/** The fixture's own clocks: the board as of the day it was recorded, and the dispatch log as of its newest comment. */
const FIXTURE_BOARD_CLOCK = Date.parse("2026-12-11T12:00:00Z");
const FIXTURE_CLOCK = new Date(Math.max(...log188.map((c) => Date.parse(c.created_at))));

const fixtureHttp = () => new GitHubHttp({ getToken: () => FAKE_TOKEN, fetch: fixtureFetch });

export function fixtureSources() {
  const http = fixtureHttp();
  return {
    tickets: () => getBoard({ http, now: () => FIXTURE_BOARD_CLOCK }),
    github: () => new GitHubAdapter({ token: FAKE_TOKEN, fetch: fixtureFetch }).getOpenPullRequests(),
    merged: (skip: readonly string[]) => new GitHubAdapter({ token: FAKE_TOKEN, fetch: fixtureFetch }).getMergedCount(skip),
    settings: () => getSettings({ http }),
    buildsToday: () => getBuildsToday({ http }, FIXTURE_CLOCK),
    killSwitch: () => getKillSwitch({ http }),
    history: () => new GitHubAdapter({ token: FAKE_TOKEN, fetch: fixtureFetch }).getMergedHistory(),
    runs: () => fixtureRuns(),
    // The board's own clock, so the recorded sprint end date reads the same way on every run.
    config: () => getFactoryConfig({ http }, new Date(FIXTURE_BOARD_CLOCK)),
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

/**
 * The real dispatch-log adapter over the committed fixture (no token, no network), read as of the
 * fixture's own clock and then shifted so the runs fall on `now`, so the panel keeps showing rows as the
 * real clock moves on.
 */
export async function fixtureRuns(now = new Date()): Promise<DispatchLog> {
  const log = await getDispatchLog({ http: fixtureHttp() }, FIXTURE_CLOCK);
  return { ...log, runs: shiftRuns(log.runs, now) };
}
