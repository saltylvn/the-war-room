import { describe, expect, it } from "vitest";
import { fixtureSources, fixturesEnabled } from "./fixture-sources";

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
    const warRoom = repos.find((r) => r.repo === "saltylvn/war-room");
    expect(warRoom?.status).toBe("ok");
    if (warRoom?.status !== "ok") return;
    expect(warRoom.pullRequests.map((p) => [p.number, p.ci])).toEqual([
      [7, "pass"],
      [8, "pass"],
    ]);
    const others = repos.filter((r) => r.repo !== "saltylvn/war-room");
    expect(others.length).toBeGreaterThan(0);
    for (const r of others) expect(r).toEqual({ repo: r.repo, status: "ok", pullRequests: [] });
  });

  it("reads merged history through the real adapter: 6 Factory and 6 before PRs on war-room", async () => {
    const { prs, unreadable } = await fixtureSources().history();
    expect(unreadable).toEqual([]);
    expect(prs.every((p) => p.repo === "saltylvn/war-room")).toBe(true);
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
