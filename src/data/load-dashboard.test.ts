import { describe, expect, it, vi } from "vitest";
import { GitHubError } from "@/src/adapters/github/github-adapter";
import type { FactorySettings } from "@/src/adapters/linear/factory-settings";
import { LinearError, type LinearDashboard } from "@/src/adapters/linear/linear-adapter";
import { createLoader, reasonOf } from "./load-dashboard";

const linearData: LinearDashboard = { missions: [], activity: [], truncated: false };
const merged = async () => ({ status: "ok" as const, total: 7 });
const factorySettings: FactorySettings = {
  version: 1,
  mode: "guarded",
  repos: { "saltylvn/war-room": "guarded", "saltylvn/scope": "off", "saltylvn/benchmark": "off" },
  updatedAt: "2026-12-08T18:22:00Z",
};
const settings = async () => factorySettings;
const history = async () => ({ prs: [], unreadable: [] });
const dispatchLog = { runs: [], unreadable: 0, truncated: false };
const runs = async () => dispatchLog;

describe("createLoader", () => {
  it("returns both sources and the fetch time", async () => {
    const load = createLoader({ linear: async () => linearData, github: async () => [], merged, settings, history, runs, now: () => Date.parse("2026-12-05T12:00:00Z") });
    expect(await load()).toEqual({
      linear: { status: "ok", data: linearData },
      github: { status: "ok", data: [] },
      merged: { status: "ok", data: { status: "ok", total: 7 } },
      held: { status: "ok", data: ["saltylvn/benchmark", "saltylvn/scope"] },
      history: { status: "ok", data: { prs: [], unreadable: [] } },
      runs: { status: "ok", data: dispatchLog },
      fetchedAt: "2026-12-05T12:00:00.000Z",
    });
  });

  it("isolates a failing source: the other still loads", async () => {
    const load = createLoader({
      linear: async () => {
        throw new LinearError("auth", "LINEAR_API_KEY is not set");
      },
      github: async () => [],
      merged,
      settings,
      history,
      runs,
      log: () => {},
    });
    const data = await load();
    expect(data.linear).toEqual({ status: "unavailable", reason: "token missing or rejected" });
    expect(data.github.status).toBe("ok");
  });

  it("caches for the TTL, then fetches again", async () => {
    let t = 0;
    const linear = vi.fn(async () => linearData);
    const load = createLoader({ linear, github: async () => [], merged, settings, history, runs, now: () => t, ttlMs: 30_000 });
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
      merged,
      settings,
      history,
      runs,
      log,
    });
    await load();
    expect(log).toHaveBeenCalledWith("github unavailable: network");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-token");
  });
});

describe("createLoader: merged count", () => {
  it("a failing merged count is its own source: the rest still loads", async () => {
    const load = createLoader({
      linear: async () => linearData,
      github: async () => [],
      merged: async () => {
        throw new GitHubError("rate_limit", "x");
      },
      settings,
      history,
      runs,
      log: () => {},
    });
    const data = await load();
    expect(data.merged).toEqual({ status: "unavailable", reason: "rate limited" });
    expect(data.github.status).toBe("ok");
  });
});

describe("createLoader: projects on hold", () => {
  it("leaves held repos out of the merged count", async () => {
    const mergedFn = vi.fn(merged);
    await createLoader({ linear: async () => linearData, github: async () => [], merged: mergedFn, settings, history, runs })();
    expect(mergedFn).toHaveBeenCalledWith(["saltylvn/benchmark", "saltylvn/scope"]);
  });

  it("unreadable settings: hold status is unavailable, nothing is skipped, the rest still loads", async () => {
    const mergedFn = vi.fn(merged);
    const log = vi.fn();
    const data = await createLoader({
      linear: async () => linearData,
      github: async () => [],
      merged: mergedFn,
      settings: async () => {
        throw new LinearError("invalid_response", "Factory settings: bad JSON");
      },
      history,
      runs,
      log,
    })();
    expect(data.held).toEqual({ status: "unavailable", reason: "unexpected response" });
    expect(mergedFn).toHaveBeenCalledWith([]);
    expect(data.linear.status).toBe("ok");
    expect(data.merged.status).toBe("ok");
    expect(log).toHaveBeenCalledWith("settings unavailable: invalid_response");
  });
});

describe("createLoader: merged history (Payoff)", () => {
  const base = { linear: async () => linearData, github: async () => [], merged, settings, runs, log: () => {} };

  it("keeps a complete history for its own, longer TTL while the rest refreshes", async () => {
    let t = 0;
    const hist = vi.fn(history);
    const linear = vi.fn(async () => linearData);
    const load = createLoader({ ...base, linear, history: hist, now: () => t, ttlMs: 30_000, historyTtlMs: 600_000 });
    await load();
    t = 30_000;
    await load();
    expect(linear).toHaveBeenCalledTimes(2);
    expect(hist).toHaveBeenCalledTimes(1);
    t = 600_000;
    await load();
    expect(hist).toHaveBeenCalledTimes(2);
  });

  it("an outage is not kept: the next load asks GitHub again, and the panel says unavailable meanwhile", async () => {
    let t = 0;
    const hist = vi.fn(async () => {
      throw new GitHubError("network", "x");
    });
    const load = createLoader({ ...base, history: hist, now: () => t, ttlMs: 30_000, historyTtlMs: 600_000 });
    expect((await load()).history).toEqual({ status: "unavailable", reason: "unreachable" });
    t = 30_000;
    await load();
    expect(hist).toHaveBeenCalledTimes(2);
  });

  it("a partial history (a repo unreadable) is not kept for the long TTL: the next load fetches again", async () => {
    let t = 0;
    const hist = vi.fn(async () => ({ prs: [], unreadable: ["saltylvn/mesa"] }));
    const load = createLoader({ ...base, history: hist, now: () => t, ttlMs: 30_000, historyTtlMs: 600_000 });
    expect((await load()).history).toEqual({ status: "ok", data: { prs: [], unreadable: ["saltylvn/mesa"] } });
    t = 30_000;
    await load();
    expect(hist).toHaveBeenCalledTimes(2);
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

describe("createLoader: dispatch log (run metrics)", () => {
  const base = { linear: async () => linearData, github: async () => [], merged, settings, history };

  it("a failing dispatch log is an unavailable source (inline notice); the other panels are unaffected", async () => {
    const log = vi.fn();
    const data = await createLoader({
      ...base,
      runs: async () => {
        throw new LinearError("rate_limit", "secret detail");
      },
      log,
    })();
    expect(data.runs).toEqual({ status: "unavailable", reason: "rate limited" });
    expect(data.linear.status).toBe("ok");
    expect(data.github.status).toBe("ok");
    expect(data.merged.status).toBe("ok");
    expect(data.history.status).toBe("ok");
    expect(log).toHaveBeenCalledWith("runs unavailable: rate_limit");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret detail");
  });

  it("a failing Linear dashboard does not take the dispatch log down", async () => {
    const data = await createLoader({
      ...base,
      linear: async () => {
        throw new LinearError("auth", "x");
      },
      runs,
      log: () => {},
    })();
    expect(data.linear.status).toBe("unavailable");
    expect(data.runs).toEqual({ status: "ok", data: dispatchLog });
  });
});
