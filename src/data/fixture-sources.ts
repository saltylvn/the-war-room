// Fixture mode (WAR_ROOM_FIXTURES=1): the real adapters read the committed test fixtures
// through a fake fetch, so the page renders without Linear or GitHub tokens or network.
// Used by the Playwright smoke test (npm run test:ui). Never on in a Vercel deployment.
import "server-only";
import { GitHubAdapter } from "@/src/adapters/github/github-adapter";
import mergedHistory from "@/src/adapters/github/__fixtures__/merged-history.json";
import pulls from "@/src/adapters/github/__fixtures__/pulls.json";
import runsPass from "@/src/adapters/github/__fixtures__/runs-pass.json";
import statusEmpty from "@/src/adapters/github/__fixtures__/status-empty.json";
import { LinearAdapter } from "@/src/adapters/linear/linear-adapter";
import linearDashboard from "@/src/adapters/linear/__fixtures__/dashboard.json";
import linearSettings from "@/src/adapters/linear/__fixtures__/settings.json";

/** The one repo with fixture PRs; every other watched repo has none. */
const FIXTURE_REPO = "saltylvn/war-room";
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
  };
}
