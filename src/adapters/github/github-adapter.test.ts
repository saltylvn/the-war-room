import { describe, expect, it, vi } from "vitest";
import runsPass from "./__fixtures__/runs-pass.json";
import runsRunning from "./__fixtures__/runs-running.json";
import notFound from "./__fixtures__/not-found.json";
import pulls from "./__fixtures__/pulls.json";
import statusEmpty from "./__fixtures__/status-empty.json";
import { ciState, GitHubAdapter, GitHubError, latestPerWorkflow } from "./github-adapter";

const TOKEN = "github_pat_test_secret_value";
type Route = { status?: number; body: unknown; headers?: Record<string, string> };

/** Mock fetch that answers by URL suffix; unmatched URLs are a test bug. */
function router(routes: Record<string, Route>) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    const hit = Object.entries(routes).find(([suffix]) => url.endsWith(suffix));
    if (!hit) throw new Error(`unrouted ${url}`);
    const { status = 200, body, headers = {} } = hit[1];
    return new Response(JSON.stringify(body), { status, headers });
  });
}

const run = (status: string, conclusion: string | null) => ({ name: "c", status, conclusion });
const st = (state: string) => ({ context: "ci", state });

describe("latestPerWorkflow", () => {
  it("keeps only the newest run of each workflow (re-runs replace older results)", () => {
    const wr = (id: number, conclusion: string, at: string) => ({ workflow_id: id, status: "completed", conclusion, created_at: at });
    expect(
      latestPerWorkflow([wr(1, "failure", "2026-12-05T18:00:00Z"), wr(1, "success", "2026-12-05T18:05:00Z"), wr(2, "skipped", "2026-12-05T18:00:00Z")]),
    ).toEqual([wr(1, "success", "2026-12-05T18:05:00Z"), wr(2, "skipped", "2026-12-05T18:00:00Z")]);
  });
});

describe("ciState (same rules as sitrep-github.sh)", () => {
  it.each([
    ["none when nothing reports", [], [], "none"],
    ["pass when all succeed or skip", [run("completed", "success"), run("completed", "skipped")], [], "pass"],
    ["FAIL when any run fails", [run("completed", "success"), run("completed", "failure")], [], "FAIL"],
    ["FAIL beats pending", [run("in_progress", null), run("completed", "timed_out")], [], "FAIL"],
    ["pending while running", [run("in_progress", null)], [], "pending"],
    ["pending when queued", [run("queued", null)], [], "pending"],
    ["FAIL on action_required", [run("completed", "action_required")], [], "FAIL"],
    ["FAIL on a legacy ERROR status", [], [st("error")], "FAIL"],
    ["pending on a legacy pending status", [run("completed", "success")], [st("pending")], "pending"],
    ["pass on a legacy success status", [], [st("success")], "pass"],
  ] as const)("%s", (_, runs, statuses, expected) => {
    expect(ciState([...runs], [...statuses])).toBe(expected);
  });
});

describe("GitHubAdapter.getOpenPullRequests", () => {
  const happy = {
    "/repos/saltylvn/war-room/pulls?state=open&per_page=50": { body: pulls },
    "/actions/runs?head_sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&per_page=100": { body: runsPass },
    "/commits/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/status": { body: statusEmpty },
    "/actions/runs?head_sha=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb&per_page=100": { body: runsRunning },
    "/commits/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/status": { body: statusEmpty },
    "/repos/saltylvn/gone/pulls?state=open&per_page=50": { status: 404, body: notFound },
  } satisfies Record<string, Route>;

  it("returns PRs with CI and bot flags, and reports an unreadable repo", async () => {
    const fetchFn = router(happy);
    const adapter = new GitHubAdapter({ token: TOKEN, fetch: fetchFn, repos: ["saltylvn/war-room", "saltylvn/gone"] });
    const result = await adapter.getOpenPullRequests();

    expect(result).toEqual([
      {
        repo: "saltylvn/war-room",
        status: "ok",
        pullRequests: [
          { repo: "saltylvn/war-room", number: 7, title: "Add the GitHub adapter", url: "https://github.com/saltylvn/war-room/pull/7", draft: false, bot: false, ci: "pass", createdAt: "2026-12-05T09:00:00Z" },
          { repo: "saltylvn/war-room", number: 8, title: "Bump next from 16.5.0 to 16.5.1", url: "https://github.com/saltylvn/war-room/pull/8", draft: true, bot: true, ci: "pending", createdAt: "2026-12-03T12:00:00Z" },
        ],
      },
      { repo: "saltylvn/gone", status: "unavailable", reason: "HTTP 404" },
    ]);
  });

  it("calls the REST API with a bearer token and API version", async () => {
    const fetchFn = router(happy);
    await new GitHubAdapter({ token: TOKEN, fetch: fetchFn, repos: ["saltylvn/war-room"] }).getOpenPullRequests();
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://api.github.com/repos/saltylvn/war-room/pulls?state=open&per_page=50");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(headers.get("x-github-api-version")).toBe("2022-11-28");
    expect(headers.get("accept")).toBe("application/vnd.github+json");
  });

  it("degrades a PR to ci none when the token can't read CI (403), keeping the repo available", async () => {
    const fetchFn = router({
      ...happy,
      "/actions/runs?head_sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa&per_page=100": { status: 403, body: { message: "Resource not accessible by personal access token" } },
      "/commits/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/status": { status: 403, body: { message: "Resource not accessible by personal access token" } },
    });
    const [repo] = await new GitHubAdapter({ token: TOKEN, fetch: fetchFn, repos: ["saltylvn/war-room"] }).getOpenPullRequests();
    expect(repo?.status).toBe("ok");
    expect(repo?.status === "ok" && repo.pullRequests.map((p) => p.ci)).toEqual(["none", "pending"]);
  });

  it("still uses workflow runs when only the legacy status call is forbidden", async () => {
    const fetchFn = router({ ...happy, "/commits/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/status": { status: 403, body: { message: "nope" } } });
    const [repo] = await new GitHubAdapter({ token: TOKEN, fetch: fetchFn, repos: ["saltylvn/war-room"] }).getOpenPullRequests();
    expect(repo?.status === "ok" && repo.pullRequests[0]?.ci).toBe("pass");
  });

  it("defaults to the Factory repo list", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response("[]", { status: 200 }));
    const result = await new GitHubAdapter({ token: TOKEN, fetch: fetchFn }).getOpenPullRequests();
    expect(result.map((r) => r.repo)).toContain("saltylvn/war-room");
    expect(result.every((r) => r.status === "ok")).toBe(true);
  });

  it("rejects an invalid payload with a typed error", async () => {
    const fetchFn = router({ "/pulls?state=open&per_page=50": { body: [{ number: "seven" }] } });
    const err = await new GitHubAdapter({ token: TOKEN, fetch: fetchFn, repos: ["saltylvn/war-room"] }).getOpenPullRequests().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GitHubError);
    expect((err as GitHubError).kind).toBe("invalid_response");
  });

  it("maps 401 to an auth error for the whole run", async () => {
    const fetchFn = router({ "/pulls?state=open&per_page=50": { status: 401, body: { message: "Bad credentials" } } });
    const err = await new GitHubAdapter({ token: TOKEN, fetch: fetchFn, repos: ["saltylvn/war-room"] }).getOpenPullRequests().catch((e: unknown) => e);
    expect((err as GitHubError).kind).toBe("auth");
  });

  it("maps 429 and an exhausted 403 to a rate-limit error", async () => {
    for (const route of <Route[]>[
      { status: 429, body: { message: "slow down" }, headers: { "retry-after": "60" } },
      { status: 403, body: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0" } },
    ]) {
      const fetchFn = router({ "/pulls?state=open&per_page=50": route });
      const err = await new GitHubAdapter({ token: TOKEN, fetch: fetchFn, repos: ["saltylvn/war-room"] }).getOpenPullRequests().catch((e: unknown) => e);
      expect((err as GitHubError).kind).toBe("rate_limit");
    }
  });

  it("maps a thrown fetch to a network error, without the token", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError(`fetch failed for ${TOKEN}`);
    });
    const err = (await new GitHubAdapter({ token: TOKEN, fetch: fetchFn, repos: ["saltylvn/war-room"] })
      .getOpenPullRequests()
      .catch((e: unknown) => e)) as GitHubError;
    expect(err.kind).toBe("network");
    expect(`${err.message} ${String(err.cause ?? "")}`).not.toContain(TOKEN);
  });

  it("refuses to start without a token", () => {
    expect(() => new GitHubAdapter({ token: "" })).toThrow(GitHubError);
  });
});

describe("GitHubAdapter.getMergedCount", () => {
  const repos = ["saltylvn/factory", "saltylvn/war-room"];
  const search = (repo: string) => `/search/issues?q=repo:${repo}+is:pr+is:merged&per_page=1`;
  const count = (n: number) => ({ body: { total_count: n, incomplete_results: false, items: [] } });

  it("asks GitHub search once per repo with the merged-PR query and sums total_count", async () => {
    const fetchFn = router({ [search(repos[0]!)]: count(21), [search(repos[1]!)]: count(23) });
    const result = await new GitHubAdapter({ token: TOKEN, repos, fetch: fetchFn }).getMergedCount();
    expect(result).toEqual({ status: "ok", total: 44 });
    expect(fetchFn.mock.calls.map(([u]) => String(u))).toEqual(repos.map((r) => `https://api.github.com${search(r)}`));
    expect(fetchFn.mock.calls[0]![1]!.headers).toMatchObject({ authorization: `Bearer ${TOKEN}` });
  });

  it("never sums a partial total: one unreadable repo names it instead", async () => {
    const fetchFn = router({ [search(repos[0]!)]: count(21), [search(repos[1]!)]: { status: 404, body: notFound } });
    expect(await new GitHubAdapter({ token: TOKEN, repos, fetch: fetchFn }).getMergedCount()).toEqual({ status: "partial", failed: ["saltylvn/war-room"] });
  });

  it("a malformed response counts as that repo failing", async () => {
    const fetchFn = router({ [search(repos[0]!)]: { body: { total_count: "lots" } }, [search(repos[1]!)]: count(2) });
    expect(await new GitHubAdapter({ token: TOKEN, repos, fetch: fetchFn }).getMergedCount()).toEqual({ status: "partial", failed: ["saltylvn/factory"] });
  });

  it("skips repos on hold: not asked, not counted, never named as failed", async () => {
    const fetchFn = router({ [search(repos[0]!)]: count(21), [search(repos[1]!)]: { status: 404, body: notFound } });
    const result = await new GitHubAdapter({ token: TOKEN, repos, fetch: fetchFn }).getMergedCount(["saltylvn/war-room"]);
    expect(result).toEqual({ status: "ok", total: 21 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("auth and rate-limit errors still fail the whole call", async () => {
    const fetchFn = router({ [search(repos[0]!)]: { status: 401, body: {} }, [search(repos[1]!)]: count(2) });
    await expect(new GitHubAdapter({ token: TOKEN, repos, fetch: fetchFn }).getMergedCount()).rejects.toMatchObject({ kind: "auth" });
  });
});
