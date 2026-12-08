import { describe, expect, it, vi } from "vitest";
import dashboard from "./__fixtures__/dashboard.json";
import invalid from "./__fixtures__/invalid.json";
import ratelimited from "./__fixtures__/ratelimited.json";
import unauthenticated from "./__fixtures__/unauthenticated.json";
import { LinearAdapter, LinearError } from "./linear-adapter";

const KEY = "lin_api_test_secret_value";

function respond(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status, headers }));
}

async function failure(adapter: LinearAdapter): Promise<LinearError> {
  const err = await adapter.getDashboard().catch((e: unknown) => e);
  expect(err).toBeInstanceOf(LinearError);
  return err as LinearError;
}

describe("LinearAdapter.getDashboard", () => {
  it("returns validated missions and activity for the Factory team", async () => {
    const fetchFn = respond(dashboard);
    const result = await new LinearAdapter({ apiKey: KEY, fetch: fetchFn }).getDashboard();

    expect(result.truncated).toBe(false);
    expect(result.missions).toHaveLength(2);
    expect(result.missions[0]).toEqual({
      id: "SLTY-22",
      title: "Linear adapter: read missions, agent labels and activity",
      state: { name: "In Progress", type: "started" },
      project: "War Room",
      projectUrl: "https://linear.app/saltylvn/project/war-room-6d384966febd",
      labels: ["Breacher", "agent-ok", "Feature"],
      agent: "Breacher",
      assignee: "Tyler",
      updatedAt: "2026-12-05T00:16:30.465Z",
      startedAt: "2026-12-05T00:10:00.000Z",
      url: "https://linear.app/saltylvn/issue/SLTY-22",
    });
    expect(result.missions[1]).toMatchObject({ startedAt: null, project: null, projectUrl: null, assignee: null, agent: null });

    expect(result.activity[0]).toEqual({
      issue: "SLTY-22",
      author: "Tyler",
      excerpt: "Breacher on mission. Branch `saltylvn/sal-22-linear-adapter-read-missions-agent-labels`.",
      createdAt: "2026-12-05T00:16:31.000Z",
    });
    expect(result.activity[1]?.author).toBe("Integration");
  });

  it("sends the key as a raw Authorization header to Linear's GraphQL endpoint, scoped to the team ID (not its renameable key)", async () => {
    const fetchFn = respond(dashboard);
    await new LinearAdapter({ apiKey: KEY, fetch: fetchFn }).getDashboard();

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe("https://api.linear.app/graphql");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("authorization")).toBe(KEY);
    const body = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> };
    expect(body.variables).toEqual({ team: "1efec575-6135-407b-8d49-464ddfd09230", comments: 20 });
    expect(body.query).toContain("team: { id: { eq: $team } }");
    expect(body.query).not.toContain("key:");
    expect(body.query).toContain("comments(first: $comments");
  });

  it("caps comment excerpts at 200 characters", async () => {
    const long = structuredClone(dashboard);
    long.data.comments.nodes[0]!.body = "x".repeat(500);
    const result = await new LinearAdapter({ apiKey: KEY, fetch: respond(long) }).getDashboard();
    expect(result.activity[0]?.excerpt).toHaveLength(200);
    expect(result.activity[0]?.excerpt.endsWith("…")).toBe(true);
  });

  it("flags a truncated mission list instead of hiding it", async () => {
    const more = structuredClone(dashboard);
    more.data.issues.pageInfo.hasNextPage = true;
    const result = await new LinearAdapter({ apiKey: KEY, fetch: respond(more) }).getDashboard();
    expect(result.truncated).toBe(true);
  });

  it("rejects an invalid payload with a typed error", async () => {
    const err = await failure(new LinearAdapter({ apiKey: KEY, fetch: respond(invalid) }));
    expect(err.kind).toBe("invalid_response");
  });

  it("maps 401 to an auth error", async () => {
    const err = await failure(new LinearAdapter({ apiKey: KEY, fetch: respond(unauthenticated, 401) }));
    expect(err.kind).toBe("auth");
  });

  it("maps 429 to a rate-limit error with Retry-After", async () => {
    const fetchFn = respond(ratelimited, 429, { "retry-after": "30" });
    const err = await failure(new LinearAdapter({ apiKey: KEY, fetch: fetchFn }));
    expect(err.kind).toBe("rate_limit");
    expect(err.retryAfterSeconds).toBe(30);
  });

  it("maps RATELIMITED in a GraphQL error body to a rate-limit error", async () => {
    const err = await failure(new LinearAdapter({ apiKey: KEY, fetch: respond(ratelimited, 400) }));
    expect(err.kind).toBe("rate_limit");
  });

  it("maps a thrown fetch to a network error", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    const err = await failure(new LinearAdapter({ apiKey: KEY, fetch: fetchFn }));
    expect(err.kind).toBe("network");
  });

  it("maps any other GraphQL error to an api error", async () => {
    const body = { errors: [{ message: "Something broke", extensions: { code: "INTERNAL" } }] };
    const err = await failure(new LinearAdapter({ apiKey: KEY, fetch: respond(body, 200) }));
    expect(err.kind).toBe("api");
  });

  it("never puts the key in an error message", async () => {
    for (const fetchFn of [respond(unauthenticated, 401), respond(invalid), respond({ errors: [{ message: KEY }] })]) {
      const err = await failure(new LinearAdapter({ apiKey: KEY, fetch: fetchFn }));
      expect(`${err.message} ${String(err.cause ?? "")}`).not.toContain(KEY);
    }
  });

  it("refuses to start without a key", () => {
    expect(() => new LinearAdapter({ apiKey: "" })).toThrow(LinearError);
  });
});
