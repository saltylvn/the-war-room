import { describe, expect, it } from "vitest";
import { NOW } from "./__fixtures__/builders";
import { canonicalAction, inWindow, runMetrics, windowStart, type DispatchRun, type RunItem } from "./run-metrics";

const item = (agent: string, action: string, metrics: RunItem["metrics"] = null, ok = true): RunItem => ({ agent, action, ok, metrics, ord: null });
const m = (dur: number, tok: number | null, fix: number | null, round: number | null) => ({ dur, tok, fix, round });
const run = (at: string, ...items: RunItem[]): DispatchRun => ({ at, items });

describe("runMetrics (last 7 days, per agent)", () => {
  it("is empty when there are no runs", () => {
    expect(runMetrics([], NOW)).toEqual([]);
  });

  it("counts old 4-field items as actions with no metrics (n/a, never guessed)", () => {
    const rows = runMetrics([run("2026-12-05T09:00:00-0800", item("breacher", "build"), item("breacher", "fix", null, false))], NOW);
    expect(rows).toEqual([{ agent: "breacher", actions: 2, durMedian: null, tokTotal: null, fixMean: null, roundMean: null }]);
  });

  it("computes median duration, token total and means from new metric items", () => {
    const rows = runMetrics(
      [
        run("2026-12-04T09:00:00-0800", item("breacher", "build", m(100, 5000, 1, null)), item("sentinel", "review", m(40, null, null, 2))),
        run("2026-12-05T09:00:00-0800", item("breacher", "fix", m(300, null, 2, 1)), item("breacher", "build", m(200, 7000, 0, null))),
        run("2026-12-05T10:00:00-0800", item("breacher", "build"), item("team-alpha", "check", m(30, 900, null, 1))),
      ],
      NOW,
    );
    expect(rows).toEqual([
      { agent: "breacher", actions: 4, durMedian: 200, tokTotal: 12000, fixMean: 1, roundMean: 1 },
      { agent: "sentinel", actions: 1, durMedian: 40, tokTotal: null, fixMean: null, roundMean: 2 },
      { agent: "team-alpha", actions: 1, durMedian: 30, tokTotal: 900, fixMean: null, roundMean: 1 },
    ]);
  });

  it("averages the two middle durations for an even count", () => {
    const rows = runMetrics([run("2026-12-05T09:00:00Z", item("recon", "intel", m(10, 1, 0, null)), item("recon", "intel", m(15, 2, 1, null)))], NOW);
    expect(rows[0]).toMatchObject({ durMedian: 12.5, tokTotal: 3, fixMean: 0.5 });
  });

  it("shows research and intel as one action (one recon row, ord does not change the metrics)", () => {
    const ordered: RunItem = { ...item("recon", "research", m(30, null, null, null)), ord: { projectPriority: 2, due: null, ticketPriority: null } };
    const rows = runMetrics([run("2026-12-05T09:00:00Z", item("recon", "intel", m(10, null, null, null)), ordered)], NOW);
    expect(rows).toEqual([{ agent: "recon", actions: 2, durMedian: 20, tokTotal: null, fixMean: null, roundMean: null }]);
    expect(canonicalAction("intel")).toBe("research");
    expect(canonicalAction("research")).toBe("research");
    expect(canonicalAction("build")).toBe("build");
  });

  // The window is one rolling span in one time zone (UTC instants): from now minus 7 days onward.
  it("keeps a run exactly 7 days old and drops one a second older (boundary, any offset)", () => {
    const edge = "2026-11-28T12:00:00Z";
    expect(runMetrics([run(edge, item("breacher", "build"))], NOW).map((r) => r.agent)).toEqual(["breacher"]);
    expect(runMetrics([run("2026-11-28T11:59:59Z", item("breacher", "build"))], NOW)).toEqual([]);
    // The same instant written with the dispatcher's offset is in; one second earlier is out.
    expect(runMetrics([run("2026-11-28T04:00:00-0800", item("breacher", "build"))], NOW)).toHaveLength(1);
    expect(runMetrics([run("2026-11-28T03:59:59-0800", item("breacher", "build"))], NOW)).toEqual([]);
  });

  it("windowStart is now minus 7 days; inWindow includes the start instant", () => {
    expect(windowStart(NOW).toISOString()).toBe("2026-11-28T12:00:00.000Z");
    expect(inWindow(Date.parse("2026-11-28T12:00:00Z"), NOW)).toBe(true);
    expect(inWindow(Date.parse("2026-11-28T11:59:59Z"), NOW)).toBe(false);
    expect(inWindow(Number.NaN, NOW)).toBe(false);
  });
});
