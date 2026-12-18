import type { FactoryConfig } from "@/src/domain/guardrails";
import { describe, expect, it, vi } from "vitest";
import { GitHubError } from "@/src/adapters/github/github-adapter";
import { GitHubHttpError, type GitHubHttpErrorKind } from "@/src/adapters/github/http";
import { KILL_SWITCH_UNKNOWN, killSwitchState, type KillSwitch } from "@/src/domain/model";
import type { FactorySettings } from "@/src/domain/settings";
import { createLoader, reasonOf, type Tickets } from "./load-dashboard";

const board: Tickets = { missions: [], activity: [], truncated: false, skipped: 0 };
const merged = async () => ({ status: "ok" as const, total: 7 });
const factorySettings: FactorySettings = {
  version: 1,
  mode: "guarded",
  repos: { "saltylvn/the-war-room": "guarded", "saltylvn/scope": "off", "saltylvn/benchmark": "off" },
  updatedAt: "2026-12-08T18:22:00Z",
};
const settings = async () => factorySettings;
const history = async () => ({ prs: [], unreadable: [] });
const dispatchLog = { runs: [], unreadable: 0, truncated: false };
const runs = async () => dispatchLog;
const buildsToday = async () => 2;
const off: KillSwitch = { on: false, reason: null, since: "2026-12-08T11:40:00Z", reportedAt: "2026-12-08T11:40:20Z" };
const killSwitch = async () => off;
const tickets = async () => board;
const factoryConfig: FactoryConfig = {
  mergeGateEnabled: false,
  identityMode: "legacy",
  normalCaps: { dailyBreacher: 6, dailyActions: 20, runBreacher: 2, runActions: 5 },
  sprint: null,
  stages: { build: { agent: "breacher", model: "sonnet", timeLimitMin: 60 } },
  risky: [{ category: "rails", globs: 3 }],
};
const config = async () => factoryConfig;
const base = { tickets, github: async () => [], merged, settings, buildsToday, killSwitch, history, runs, config, log: () => {} };

const http = (kind: GitHubHttpErrorKind, status?: number) => new GitHubHttpError(kind, "secret-token-4711 in the message", status === undefined ? {} : { status });

describe("createLoader", () => {
  it("returns every source, the kill switch and the fetch time", async () => {
    const load = createLoader({ ...base, now: () => Date.parse("2026-12-05T12:00:00Z") });
    expect(await load()).toEqual({
      tickets: { status: "ok", data: board },
      github: { status: "ok", data: [] },
      merged: { status: "ok", data: { status: "ok", total: 7 } },
      held: { status: "ok", data: ["saltylvn/benchmark", "saltylvn/scope"] },
      settings: { status: "ok", data: factorySettings },
      buildsToday: 2,
      killSwitch: off,
      history: { status: "ok", data: { prs: [], unreadable: [] } },
      runs: { status: "ok", data: dispatchLog },
      config: { status: "ok", data: factoryConfig },
      fetchedAt: "2026-12-05T12:00:00.000Z",
    });
  });

  it("isolates a failing source: the other still loads", async () => {
    const load = createLoader({
      ...base,
      tickets: async () => {
        throw http("unauthorized", 401);
      },
    });
    const data = await load();
    expect(data.tickets.status).toBe("unavailable");
    expect(data.github.status).toBe("ok");
    expect(data.killSwitch).toEqual(off);
  });

  it("caches for the TTL (a minute unless told otherwise), then fetches again", async () => {
    let t = 0;
    const ticketsFn = vi.fn(tickets);
    const load = createLoader({ ...base, tickets: ticketsFn, now: () => t, ttlMs: 30_000 });
    await load();
    t = 29_999;
    await load();
    expect(ticketsFn).toHaveBeenCalledTimes(1);
    t = 30_000;
    await load();
    expect(ticketsFn).toHaveBeenCalledTimes(2);

    const slow = vi.fn(tickets);
    const byDefault = createLoader({ ...base, tickets: slow, now: () => t });
    await byDefault();
    t += 59_999;
    await byDefault();
    expect(slow).toHaveBeenCalledTimes(1);
    t += 1;
    await byDefault();
    expect(slow).toHaveBeenCalledTimes(2);
  });

  it("logs only the error kind, never the message", async () => {
    const log = vi.fn();
    const load = createLoader({
      ...base,
      github: async () => {
        throw new GitHubError("network", "request failed for secret-token");
      },
      tickets: async () => {
        throw http("forbidden", 403);
      },
      log,
    });
    await load();
    expect(log).toHaveBeenCalledWith("github unavailable: network");
    expect(log).toHaveBeenCalledWith("tickets unavailable: forbidden");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-token");
  });
});

describe("createLoader: the last good board (stale)", () => {
  const down = (e: unknown) => {
    let fail: unknown = null;
    const fn = vi.fn(async () => {
      if (fail !== null) throw fail;
      return board;
    });
    return { fn, set: (v: unknown) => (fail = v ?? null), down: () => (fail = e) };
  };
  const newer: Tickets = { ...board, skipped: 3 };

  it.each([
    ["a network failure", http("network")],
    ["a 502", http("bad-response", 502)],
    ["a 500", http("bad-response", 500)],
    ["a 503", http("bad-response", 503)],
    ["the rate limit", http("rate-limited", 403)],
  ])("%s: the last good board stays up, with the time GitHub went away", async (_name, err) => {
    let t = Date.parse("2026-12-11T10:00:00Z");
    const src = down(err);
    const load = createLoader({ ...base, tickets: src.fn, now: () => t, ttlMs: 60_000 });
    const first = await load();
    expect(first.tickets).toEqual({ status: "ok", data: board });
    expect(first.staleSince).toBeUndefined();

    t += 60_000;
    src.down();
    const second = await load();
    expect(second.tickets).toEqual({ status: "ok", data: board });
    expect(second.staleSince).toBe("2026-12-11T10:01:00.000Z");
    expect(second.fetchedAt).toBe("2026-12-11T10:01:00.000Z");
  });

  it("keeps the first failure time while GitHub stays away, serves what was last good, and clears when it comes back", async () => {
    let t = Date.parse("2026-12-11T10:00:00Z");
    let answer: Tickets | Error = board;
    const load = createLoader({
      ...base,
      tickets: async () => {
        if (answer instanceof Error) throw answer;
        return answer;
      },
      now: () => t,
      ttlMs: 60_000,
    });
    expect((await load()).staleSince).toBeUndefined();

    answer = http("network");
    t += 60_000;
    expect((await load()).staleSince).toBe("2026-12-11T10:01:00.000Z");
    t += 60_000;
    const still = await load();
    expect(still.staleSince).toBe("2026-12-11T10:01:00.000Z");
    expect(still.tickets).toEqual({ status: "ok", data: board });

    answer = newer;
    t += 60_000;
    const back = await load();
    expect(back.tickets).toEqual({ status: "ok", data: newer });
    expect(back.staleSince).toBeUndefined();

    // the next outage serves the board that was last good, with its own start time
    answer = http("network");
    t += 60_000;
    const again = await load();
    expect(again.tickets).toEqual({ status: "ok", data: newer });
    expect(again.staleSince).toBe("2026-12-11T10:04:00.000Z");
  });

  it("with no good board yet, an outage is the existing 'couldn't load' notice", async () => {
    const load = createLoader({
      ...base,
      tickets: async () => {
        throw http("network");
      },
    });
    const data = await load();
    expect(data.tickets).toEqual({ status: "unavailable", reason: "unreachable" });
    expect(data.staleSince).toBeUndefined();
  });

  it.each([
    ["401", http("unauthorized", 401)],
    ["403", http("forbidden", 403)],
    ["404", http("not-found", 404)],
    ["a shape error", http("bad-response")],
    ["a 4xx the client did not map", http("bad-response", 422)],
  ])("%s is not an outage: it is shown, never hidden behind the last good board", async (_name, err) => {
    let t = 0;
    const src = down(err);
    const load = createLoader({ ...base, tickets: src.fn, now: () => t, ttlMs: 1 });
    await load();
    t += 1000;
    src.down();
    const data = await load();
    expect(data.tickets.status).toBe("unavailable");
    expect(data.staleSince).toBeUndefined();
  });

  it("a configuration error in the middle of an outage ends the stale claim", async () => {
    let t = Date.parse("2026-12-11T10:00:00Z");
    let err: GitHubHttpError | null = null;
    const load = createLoader({
      ...base,
      tickets: async () => {
        if (err) throw err;
        return board;
      },
      now: () => t,
      ttlMs: 1,
    });
    await load();
    err = http("network");
    t += 1000;
    expect((await load()).staleSince).toBeDefined();
    err = http("forbidden", 403);
    t += 1000;
    expect((await load()).staleSince).toBeUndefined();
    err = http("network");
    t += 1000;
    expect((await load()).staleSince).toBe("2026-12-11T10:00:03.000Z");
  });

  it("an outage of another source (pull requests) does not make the board stale", async () => {
    const data = await createLoader({
      ...base,
      github: async () => {
        throw new GitHubError("network", "x");
      },
    })();
    expect(data.staleSince).toBeUndefined();
    expect(data.tickets.status).toBe("ok");
  });
});

describe("createLoader: kill switch", () => {
  it("passes the report through", async () => {
    const on: KillSwitch = { on: true, reason: "runaway", since: "2026-12-11T09:00:00Z", reportedAt: "2026-12-11T09:00:05Z" };
    expect((await createLoader({ ...base, killSwitch: async () => on })()).killSwitch).toEqual(on);
  });

  it("is unknown, never off, when the reader fails or throws", async () => {
    const log = vi.fn();
    const data = await createLoader({
      ...base,
      killSwitch: async () => {
        throw http("network");
      },
      log,
    })();
    expect(data.killSwitch).toEqual(KILL_SWITCH_UNKNOWN);
    expect(killSwitchState(data.killSwitch)).toBe("unknown");
    expect(log).toHaveBeenCalledWith("killSwitch unavailable: network");
  });

  it("is still read while the board is down (it never takes the page down)", async () => {
    const data = await createLoader({
      ...base,
      tickets: async () => {
        throw http("network");
      },
    })();
    expect(data.killSwitch).toEqual(off);
  });
});

describe("createLoader: merged count", () => {
  it("a failing merged count is its own source: the rest still loads", async () => {
    const load = createLoader({
      ...base,
      merged: async () => {
        throw new GitHubError("rate_limit", "x");
      },
    });
    const data = await load();
    expect(data.merged).toEqual({ status: "unavailable", reason: "rate limited" });
    expect(data.github.status).toBe("ok");
  });
});

describe("createLoader: settings, projects on hold and builds today", () => {
  it("leaves held repos out of the merged count", async () => {
    const mergedFn = vi.fn(merged);
    await createLoader({ ...base, merged: mergedFn })();
    expect(mergedFn).toHaveBeenCalledWith(["saltylvn/benchmark", "saltylvn/scope"]);
  });

  it("reads the settings once for the hold list and the Settings view", async () => {
    const settingsFn = vi.fn(settings);
    const data = await createLoader({ ...base, settings: settingsFn })();
    expect(settingsFn).toHaveBeenCalledTimes(1);
    expect(data.settings).toEqual({ status: "ok", data: factorySettings });
  });

  it("unreadable settings: hold status and the view are unavailable, nothing is skipped, the rest still loads", async () => {
    const mergedFn = vi.fn(merged);
    const log = vi.fn();
    const data = await createLoader({
      ...base,
      merged: mergedFn,
      settings: async () => {
        throw http("bad-response");
      },
      log,
    })();
    expect(data.held).toEqual({ status: "unavailable", reason: "unexpected response" });
    expect(data.settings).toEqual({ status: "unavailable", reason: "unexpected response" });
    expect(mergedFn).toHaveBeenCalledWith([]);
    expect(data.tickets.status).toBe("ok");
    expect(data.merged.status).toBe("ok");
    expect(log).toHaveBeenCalledWith("settings unavailable: bad-response");
  });

  it("builds today that cannot be read is null (shown as n/a), logged by kind, and does not touch the rest", async () => {
    const log = vi.fn();
    const data = await createLoader({
      ...base,
      buildsToday: async () => {
        throw http("rate-limited", 403);
      },
      log,
    })();
    expect(data.buildsToday).toBeNull();
    expect(log).toHaveBeenCalledWith("buildsToday unavailable: rate-limited");
    expect(data.settings.status).toBe("ok");
  });

  it("builds today that the dispatch log is too long to count stays null", async () => {
    expect((await createLoader({ ...base, buildsToday: async () => null })()).buildsToday).toBeNull();
  });
});

describe("createLoader: merged history (Payoff)", () => {
  it("keeps a complete history for its own, longer TTL while the rest refreshes", async () => {
    let t = 0;
    const hist = vi.fn(history);
    const ticketsFn = vi.fn(tickets);
    const load = createLoader({ ...base, tickets: ticketsFn, history: hist, now: () => t, ttlMs: 30_000, historyTtlMs: 600_000 });
    await load();
    t = 30_000;
    await load();
    expect(ticketsFn).toHaveBeenCalledTimes(2);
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
    [new GitHubError("auth", "x"), "token missing or rejected"],
    [new GitHubError("rate_limit", "x"), "rate limited"],
    [new GitHubError("network", "x"), "unreachable"],
    [new GitHubError("invalid_response", "x"), "unexpected response"],
    [new GitHubError("api", "x"), "API error"],
    [http("rate-limited", 403), "rate limited"],
    [http("network"), "unreachable"],
    [http("bad-response"), "unexpected response"],
    [http("bad-response", 502), "GitHub server error (HTTP 502)"],
    [new Error("boom"), "unexpected error"],
  ])("%s → %s", (err, reason) => {
    expect(reasonOf(err)).toBe(reason);
  });

  it("a 401 and a 403 are configuration errors that say what to fix, without the token or GitHub's text", () => {
    const unauthorized = reasonOf(http("unauthorized", 401));
    expect(unauthorized).toContain("GITHUB_TOKEN");
    expect(unauthorized).toContain("401");

    for (const e of [http("forbidden", 403), http("not-found", 404)]) {
      const reason = reasonOf(e);
      expect(reason).toContain("Issues read");
      expect(reason).toContain("Contents read");
    }
    expect(reasonOf(http("forbidden", 403))).toContain("403");
    for (const e of [http("unauthorized", 401), http("forbidden", 403), http("not-found", 404)]) {
      expect(reasonOf(e)).not.toContain("secret-token");
    }
  });
});

describe("createLoader: dispatch log (run metrics)", () => {
  it("a failing dispatch log is an unavailable source (inline notice); the other panels are unaffected", async () => {
    const log = vi.fn();
    const data = await createLoader({
      ...base,
      runs: async () => {
        throw http("rate-limited", 403);
      },
      log,
    })();
    expect(data.runs).toEqual({ status: "unavailable", reason: "rate limited" });
    expect(data.tickets.status).toBe("ok");
    expect(data.github.status).toBe("ok");
    expect(data.merged.status).toBe("ok");
    expect(data.history.status).toBe("ok");
    expect(log).toHaveBeenCalledWith("runs unavailable: rate-limited");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-token");
  });

  it("a failing board does not take the dispatch log down", async () => {
    const data = await createLoader({
      ...base,
      tickets: async () => {
        throw http("unauthorized", 401);
      },
    })();
    expect(data.tickets.status).toBe("unavailable");
    expect(data.runs).toEqual({ status: "ok", data: dispatchLog });
  });
});
