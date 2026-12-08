import { describe, expect, it, vi } from "vitest";
import { LinearError } from "@/src/adapters/linear/linear-adapter";
import { runMetrics, type DispatchLog } from "@/src/domain/run-metrics";
import { createRunsLoader, fixtureRuns } from "./load-run-metrics";

const log: DispatchLog = { runs: [], unreadable: 0, truncated: false };

describe("createRunsLoader", () => {
  it("returns the log as an ok source and caches it for the TTL", async () => {
    let t = 0;
    const read = vi.fn(async () => log);
    const load = createRunsLoader({ read, now: () => t, ttlMs: 30_000 });
    expect(await load()).toEqual({ status: "ok", data: log });
    t = 29_999;
    await load();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("a failing read is unavailable with a safe reason; logs only the kind", async () => {
    const logFn = vi.fn();
    const load = createRunsLoader({ read: async () => Promise.reject(new LinearError("rate_limit", "secret detail")), log: logFn });
    expect(await load()).toEqual({ status: "unavailable", reason: "rate limited" });
    expect(logFn).toHaveBeenCalledWith("runs unavailable: rate_limit");
  });

  it("fixture mode reads the committed fixture through the real adapter", async () => {
    const data = await fixtureRuns();
    expect(data.unreadable).toBe(3);
  });

  it("fixture runs are dated relative to now, so fixture mode never goes empty with time", async () => {
    const later = new Date("2027-03-01T12:00:00.000Z");
    const data = await fixtureRuns(later);
    expect(data.runs.every((r) => r.at.startsWith("2027-03-01"))).toBe(true);
    expect(runMetrics(data.runs, later).map((r) => r.agent)).toEqual(["breacher", "sentinel", "team-alpha"]);
  });
});
