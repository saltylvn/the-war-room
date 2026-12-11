import { describe, expect, it } from "vitest";
import { runMetrics, type DispatchRun } from "@/src/domain/run-metrics";
import { fixtureRuns, fixtureSources, fixturesEnabled, shiftRuns } from "./fixture-sources";

describe("fixturesEnabled", () => {
  it("is on only when WAR_ROOM_FIXTURES=1", () => {
    expect(fixturesEnabled({ WAR_ROOM_FIXTURES: "1" })).toBe(true);
    expect(fixturesEnabled({})).toBe(false);
    expect(fixturesEnabled({ WAR_ROOM_FIXTURES: "true" })).toBe(false);
    expect(fixturesEnabled({ WAR_ROOM_FIXTURES: "0" })).toBe(false);
  });

  it("is never on in a Vercel deployment, even when set", () => {
    expect(fixturesEnabled({ WAR_ROOM_FIXTURES: "1", VERCEL: "1" })).toBe(false);
  });
});

describe("fixtureSources", () => {
  it("reads Linear fixtures through the real adapter, without a key in the env", async () => {
    const linear = await fixtureSources().linear();
    expect(linear.missions.map((m) => m.id)).toEqual(["SLTY-22", "SLTY-18"]);
    expect(linear.missions[0]?.agent).toBe("Breacher");
    expect(linear.activity.length).toBeGreaterThan(0);
  });

  it("reads GitHub fixtures through the real adapter: PRs on war-room, none elsewhere", async () => {
    const repos = await fixtureSources().github();
    const warRoom = repos.find((r) => r.repo === "saltylvn/the-war-room");
    expect(warRoom?.status).toBe("ok");
    if (warRoom?.status !== "ok") return;
    expect(warRoom.pullRequests.map((p) => [p.number, p.ci])).toEqual([
      [7, "pass"],
      [8, "pass"],
    ]);
    const others = repos.filter((r) => r.repo !== "saltylvn/the-war-room");
    expect(others.length).toBeGreaterThan(0);
    for (const r of others) expect(r).toEqual({ repo: r.repo, status: "ok", pullRequests: [] });
  });

  it("reads merged history through the real adapter: 6 Factory and 6 before PRs on war-room", async () => {
    const { prs, unreadable } = await fixtureSources().history();
    expect(unreadable).toEqual([]);
    expect(prs.every((p) => p.repo === "saltylvn/the-war-room")).toBe(true);
    expect(prs.filter((p) => p.branch.startsWith("saltylvn/ops-"))).toHaveLength(6);
    expect(prs).toHaveLength(12);
  });
});

describe("fixtureSources: Factory settings", () => {
  it("reads the settings fixture through the real adapter: benchmark on hold", async () => {
    const settings = await fixtureSources().settings();
    expect(settings.repos["saltylvn/benchmark"]).toBe("off");
  });
});

describe("fixtureSources: dispatch log", () => {
  it("reads the committed fixture through the real adapter (3 unreadable lines)", async () => {
    const log = await fixtureSources().runs();
    expect(log.unreadable).toBe(3);
    expect(log.runs).toHaveLength(3);
  });
});

describe("shiftRuns", () => {
  const run = (at: string): DispatchRun => ({ at, items: [] });

  it("moves the newest run to now's UTC day and keeps the gaps, whatever date the fixture lines carry", () => {
    const runs = [run("2026-11-30T09:00:00-0800"), run("2026-12-02T10:30:00-0800"), run("2026-12-01T08:00:00Z")];
    const shifted = shiftRuns(runs, new Date("2027-03-01T12:00:00.000Z"));
    expect(shifted.map((r) => r.at)).toEqual(["2027-02-27T09:00:00-0800", "2027-03-01T10:30:00-0800", "2027-02-28T08:00:00Z"]);
  });

  it("works for a fixture on a different date than 2026-12-05, and is a no-op for an empty list", () => {
    expect(shiftRuns([run("2025-01-31T23:00:00Z")], new Date("2025-03-01T00:00:00.000Z"))[0]?.at).toBe("2025-03-01T23:00:00Z");
    expect(shiftRuns([], new Date())).toEqual([]);
  });

  it("fixture runs stay inside the window as the clock moves on", async () => {
    const later = new Date("2027-03-01T12:00:00.000Z");
    const log = await fixtureRuns(later);
    expect(runMetrics(log.runs, later).map((r) => r.agent)).toEqual(["breacher", "sentinel", "team-alpha"]);
  });
});
