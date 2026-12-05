import { describe, expect, it, vi } from "vitest";
import { GitHubError } from "@/src/adapters/github/github-adapter";
import { LinearError, type LinearDashboard } from "@/src/adapters/linear/linear-adapter";
import { createLoader, reasonOf } from "./load-dashboard";

const linearData: LinearDashboard = { missions: [], activity: [], truncated: false };

describe("createLoader", () => {
  it("returns both sources and the fetch time", async () => {
    const load = createLoader({ linear: async () => linearData, github: async () => [], now: () => Date.parse("2026-12-05T12:00:00Z") });
    expect(await load()).toEqual({
      linear: { status: "ok", data: linearData },
      github: { status: "ok", data: [] },
      fetchedAt: "2026-12-05T12:00:00.000Z",
    });
  });

  it("isolates a failing source: the other still loads", async () => {
    const load = createLoader({
      linear: async () => {
        throw new LinearError("auth", "LINEAR_API_KEY is not set");
      },
      github: async () => [],
      log: () => {},
    });
    const data = await load();
    expect(data.linear).toEqual({ status: "unavailable", reason: "token missing or rejected" });
    expect(data.github.status).toBe("ok");
  });

  it("caches for the TTL, then fetches again", async () => {
    let t = 0;
    const linear = vi.fn(async () => linearData);
    const load = createLoader({ linear, github: async () => [], now: () => t, ttlMs: 30_000 });
    await load();
    t = 29_999;
    await load();
    expect(linear).toHaveBeenCalledTimes(1);
    t = 30_000;
    await load();
    expect(linear).toHaveBeenCalledTimes(2);
  });

  it("logs only the error kind, never the message", async () => {
    const log = vi.fn();
    const load = createLoader({
      linear: async () => linearData,
      github: async () => {
        throw new GitHubError("network", "request failed for secret-token");
      },
      log,
    });
    await load();
    expect(log).toHaveBeenCalledWith("github unavailable: network");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-token");
  });
});

describe("reasonOf", () => {
  it.each([
    [new LinearError("auth", "x"), "token missing or rejected"],
    [new GitHubError("rate_limit", "x"), "rate limited"],
    [new LinearError("network", "x"), "unreachable"],
    [new GitHubError("invalid_response", "x"), "unexpected response"],
    [new LinearError("api", "x"), "API error"],
    [new Error("boom"), "unexpected error"],
  ])("%s → %s", (err, reason) => {
    expect(reasonOf(err)).toBe(reason);
  });
});
