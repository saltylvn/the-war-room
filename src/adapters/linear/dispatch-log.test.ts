import { describe, expect, it, vi } from "vitest";
import log from "./__fixtures__/dispatch-log.json";
import ratelimited from "./__fixtures__/ratelimited.json";
import { DISPATCH_LOG_ISSUE } from "@/src/config/dispatch";
import { LinearError } from "./linear-adapter";
import { fetchDispatchLog, parseDispatchComment } from "./dispatch-log";

const KEY = "lin_api_test_secret_value";
const NOW = new Date("2026-12-05T20:00:00.000Z");
const respond = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));

describe("parseDispatchComment", () => {
  it("reads an old 4-field item and a new metric item (tabs or spaces)", () => {
    expect(parseDispatchComment("[Overwatch] Dispatch run 2026-12-05T09:00:00Z\tactions=1\tdeferred=0\tOPS-1:breacher:build:ok")).toEqual({
      kind: "run",
      run: { at: "2026-12-05T09:00:00Z", items: [{ agent: "breacher", action: "build", ok: true, metrics: null, ord: null }] },
    });
    expect(parseDispatchComment("[Overwatch] Dispatch run 2026-12-05T09:00:00Z actions=1 deferred=0 OPS-1:team-bravo:check:failed:dur=12:tok=-:fix=-:round=2")).toEqual({
      kind: "run",
      run: { at: "2026-12-05T09:00:00Z", items: [{ agent: "team-bravo", action: "check", ok: false, metrics: { dur: 12, tok: null, fix: null, round: 2 }, ord: null }] },
    });
  });

  // Real items copied from the Factory's tests (tests/dispatch-budget.test.sh, dispatch-metrics.test.sh, OPS-72/OPS-105).
  const one = (it: string) => {
    const p = parseDispatchComment(`[Overwatch] Dispatch run 2026-12-05T09:00:00Z\tactions=1\tdeferred=0\t${it}`);
    if (p.kind !== "run") throw new Error(`unreadable: ${it}`);
    return p.run.items[0];
  };

  it("reads every item shape the Factory writes today, one test per shape", () => {
    expect(one("OPS-1:sentinel:review:ok")).toEqual({ agent: "sentinel", action: "review", ok: true, metrics: null, ord: null });
    expect(one("OPS-1:breacher:build:ok:dur=420:tok=81234:fix=1:round=-")).toEqual({
      agent: "breacher", action: "build", ok: true, metrics: { dur: 420, tok: 81234, fix: 1, round: null }, ord: null,
    });
    expect(one("OPS-1:breacher:build:ok:dur=60:tok=-:fix=0:round=-:ord=p2.d20261210.t1")).toEqual({
      agent: "breacher", action: "build", ok: true, metrics: { dur: 60, tok: null, fix: 0, round: null },
      ord: { projectPriority: 2, due: "2026-12-10", ticketPriority: 1 },
    });
    expect(one("OPS-2:team-alpha:check:ok:ord=p-.d-.t-")).toEqual({
      agent: "team-alpha", action: "check", ok: true, metrics: null, ord: { projectPriority: null, due: null, ticketPriority: null },
    });
  });

  it("reads intel (old) and research (OPS-72) as the one research action", () => {
    expect(one("OPS-2:recon:intel:ok:dur=10:tok=-:fix=-:round=-")).toMatchObject({ agent: "recon", action: "research", metrics: { dur: 10 } });
    expect(one("OPS-1:recon:research:ok:dur=40:tok=-:fix=-:round=-:ord=p2.d-.t-")).toEqual({
      agent: "recon", action: "research", ok: true, metrics: { dur: 40, tok: null, fix: null, round: null },
      ord: { projectPriority: 2, due: null, ticketPriority: null },
    });
    expect(one("OPS-2:recon:intel:ok")).toMatchObject({ action: "research", metrics: null, ord: null });
  });

  it("flags items the Factory rule rejects (bad ord value or position, partial metrics)", () => {
    for (const bad of [
      "OPS-1:breacher:build:ok:ord=p9.d-.t-",
      "OPS-1:breacher:build:ok:ord=p1.d2026-12-10.t1",
      "OPS-1:breacher:build:ok:ord=p1.d-.t1:dur=1:tok=-:fix=-:round=-",
      "OPS-1:breacher:build:ok:dur=5:tok=1:fix=0:round=1:x=1",
      "OPS-1:team-alpha:review:ok:dur=1:tok=-:fix=-:round=-",
      "OPS-1:recon:resarch:ok",
    ]) {
      expect(parseDispatchComment(`[Overwatch] Dispatch run 2026-12-05T09:00:00Z\tactions=1\tdeferred=0\t${bad}`), bad).toEqual({ kind: "unreadable" });
    }
  });

  it("ignores other comments and cap events; flags malformed lines, never guesses", () => {
    expect(parseDispatchComment("[Sentinel] Round 1/3")).toEqual({ kind: "other" });
    expect(parseDispatchComment("[Overwatch] Dispatch run 2026-12-05T09:00:00Z\tevent=cap-reached")).toEqual({ kind: "other" });
    for (const bad of [
      "[Overwatch] Dispatch run 2026-12-05T09:00:00Z\tactions=2\tdeferred=0\tOPS-1:breacher:build:ok",
      "[Overwatch] Dispatch run 2026-12-05T09:00:00Z\tactions=1\tdeferred=0\tOPS-1:breacher:build:ok:dur=5",
      "[Overwatch] Dispatch run 2026-12-05\tactions=0\tdeferred=0\t-",
      "[Overwatch] Dispatch run 2026-12-05T09:00:00Z\tactions=1\tdeferred=0\tOPS-1:planner:build:ok",
    ]) {
      expect(parseDispatchComment(bad), bad).toEqual({ kind: "unreadable" });
    }
  });
});

describe("fetchDispatchLog", () => {
  it("reads the log issue from config, read-only, and counts unreadable lines", async () => {
    const fetchFn = respond(log);
    const result = await fetchDispatchLog({ apiKey: KEY, fetch: fetchFn, now: NOW });

    expect(result.unreadable).toBe(3);
    expect(result.truncated).toBe(false);
    expect(result.runs.map((r) => r.items.length)).toEqual([2, 2, 0]);
    const [, init] = fetchFn.mock.calls[0]!;
    const sent = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, string> };
    expect(sent.query).not.toMatch(/mutation/i);
    expect(sent.variables).toEqual({ issue: DISPATCH_LOG_ISSUE, since: "2026-11-27T20:00:00.000Z" });
    expect((init?.headers as Record<string, string>).authorization).toBe(KEY);
  });

  it("counts unreadable lines only when their comment is inside the 7-day window", async () => {
    const bad = (createdAt: string) => ({ body: "[Overwatch] Dispatch run garbled", createdAt });
    const body = {
      data: {
        issue: {
          comments: {
            pageInfo: { hasNextPage: false },
            nodes: [
              bad("2026-11-28T12:00:00.000Z"), // exactly 7 days old: in
              bad("2026-11-28T11:59:59.000Z"), // a second older: out (fetched only to cover time zones)
              bad("2026-12-05T11:00:00.000Z"),
            ],
          },
        },
      },
    };
    const result = await fetchDispatchLog({ apiKey: KEY, fetch: respond(body), now: new Date("2026-12-05T12:00:00.000Z") });
    expect(result.unreadable).toBe(2);
  });

  it("rejects an unexpected shape and Linear errors as LinearError", async () => {
    await expect(fetchDispatchLog({ apiKey: KEY, fetch: respond({ data: { issue: null } }) })).rejects.toMatchObject({ kind: "invalid_response" });
    await expect(fetchDispatchLog({ apiKey: KEY, fetch: respond(ratelimited) })).rejects.toMatchObject({ kind: "rate_limit" });
    await expect(fetchDispatchLog({ apiKey: KEY, fetch: respond({}, 401) })).rejects.toMatchObject({ kind: "auth" });
    const err = await fetchDispatchLog({ apiKey: KEY, fetch: vi.fn<typeof fetch>(async () => Promise.reject(new Error(`boom ${KEY}`))) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LinearError);
    expect(String((err as LinearError).cause)).not.toContain(KEY);
  });

  it("fails as auth when no key is set", async () => {
    await expect(fetchDispatchLog({ apiKey: "" })).rejects.toMatchObject({ kind: "auth" });
  });
});
