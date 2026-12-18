import { describe, expect, it } from "vitest";
import { PROJECTS } from "@/src/config/projects";
import { floorCounts, FLOOR_STAGES, groupByProject, splitByHold, UNASSIGNED, type FloorRow } from "./floor";
import { buildLoop, type LoopLane } from "./loop";
import { BACKLOG, DONE, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, TODO } from "./__fixtures__/builders";

const row = (rows: FloorRow[], project: string) => rows.find((r) => r.project === project)!;
const lanesOf = (...ms: Parameters<typeof buildLoop>[0]): LoopLane[] => buildLoop(ms, [], NOW);

describe("floor stages", () => {
  it("are the six loop stages in order with the floor labels", () => {
    const lanes = lanesOf();
    expect(FLOOR_STAGES).toEqual(["plan", "green_light", "build", "review", "decide", "done"]);
    expect(lanes.map((l) => l.label)).toEqual(["Plan", "Approve", "Build", "Review", "Merge", "Done"]);
  });

  it("keeps approval its own stage, not folded into Plan", () => {
    const rows = groupByProject(lanesOf(mission("SLTY-1", BACKLOG), mission("SLTY-2", TODO)));
    const wr = row(rows, "War Room");
    expect(wr.cells.plan.map((c) => c.id)).toEqual(["SLTY-1"]);
    expect(wr.cells.green_light.map((c) => c.id)).toEqual(["SLTY-2"]);
  });
});

describe("groupByProject", () => {
  it("gives every registry project a row with its repo and all six cells", () => {
    const rows = groupByProject(lanesOf());
    expect(rows.map((r) => r.project).sort()).toEqual(PROJECTS.map((p) => p.project).sort());
    for (const r of rows) {
      expect(Object.keys(r.cells)).toEqual([...FLOOR_STAGES]);
      expect(r.total).toBe(0);
      expect(r).not.toHaveProperty("quiet");
    }
    expect(row(rows, "atlas").repo).toBe("saltylvn/atlas-optim");
  });

  it("puts tickets with an unknown or missing project in an Unassigned row, just above the Factory", () => {
    const rows = groupByProject(
      lanesOf(
        mission("SLTY-1", IN_PROGRESS, { project: null }),
        mission("SLTY-2", IN_PROGRESS, { project: "Somewhere else" }),
        mission("SLTY-3", IN_PROGRESS, { project: "frisco" }),
      ),
    );
    expect(rows.at(-1)!.project).toBe("Factory");
    const last = rows.at(-2)!;
    expect(last.project).toBe(UNASSIGNED);
    expect(last.repo).toBeNull();
    expect(last.cells.build.map((c) => c.id).sort()).toEqual(["SLTY-1", "SLTY-2"]);
    expect(last.total).toBe(2);
    expect(row(rows, "frisco").cells.build.map((c) => c.id)).toEqual(["SLTY-3"]);
  });

  it("omits the Unassigned row when every ticket has a known project", () => {
    const rows = groupByProject(lanesOf(mission("SLTY-1", TODO)));
    expect(rows.some((r) => r.project === UNASSIGNED)).toBe(false);
  });

  it("keeps a row for a project with zero tickets, and one with only Done", () => {
    const rows = groupByProject(lanesOf(mission("SLTY-1", DONE, { project: "mesa" })));
    expect(row(rows, "mesa").total).toBe(1);
    expect(row(rows, "handoff").total).toBe(0);
  });

  it("sorts product projects with open work first (open, then total, then name), the rest by name; then Unassigned, then the Factory", () => {
    const rows = groupByProject(
      lanesOf(
        mission("SLTY-1", IN_PROGRESS, { project: "scope" }),
        mission("SLTY-2", TODO, { project: "frisco" }),
        mission("SLTY-3", IN_REVIEW, { project: "frisco" }),
        mission("SLTY-4", DONE, { project: "mesa" }),
        mission("SLTY-5", DONE, { project: "mesa" }),
        mission("SLTY-6", BACKLOG, { project: "benchmark" }),
        mission("SLTY-7", IN_PROGRESS, { project: null }),
        mission("SLTY-8", TODO, { project: null }),
        mission("SLTY-9", BACKLOG, { project: null }),
        // The Factory's own work never pushes it up: it is the machine, the products come first.
        mission("SLTY-10", IN_PROGRESS, { project: "Factory" }),
        mission("SLTY-11", IN_PROGRESS, { project: "Factory" }),
        mission("SLTY-12", IN_PROGRESS, { project: "Factory" }),
      ),
    );
    expect(rows.map((r) => r.project)).toEqual([
      "frisco",
      "benchmark",
      "scope",
      "atlas",
      "handoff",
      "mesa",
      "War Room",
      UNASSIGNED,
      "Factory",
    ]);
  });

  it("keeps the lane order of cards within a cell", () => {
    const lanes = lanesOf(
      mission("SLTY-1", IN_PROGRESS, { updatedAt: "2026-12-05T10:00:00.000Z" }),
      mission("SLTY-2", IN_PROGRESS, { updatedAt: "2026-12-05T08:00:00.000Z" }),
    );
    const wr = row(groupByProject(lanes), "War Room");
    expect(wr.cells.build.map((c) => c.id)).toEqual(lanes.find((l) => l.stage === "build")!.cards.map((c) => c.id));
  });
});

describe("floorCounts", () => {
  const rows = groupByProject(
    lanesOf(
      mission("SLTY-1", BACKLOG),
      mission("SLTY-2", TODO, { project: "mesa" }),
      mission("SLTY-3", IN_PROGRESS, { project: null }),
      mission("SLTY-4", IN_REVIEW),
      mission("SLTY-5", NEEDS_COMMANDER, { project: "frisco" }),
      mission("SLTY-6", NEEDS_COMMANDER),
      mission("SLTY-7", DONE),
    ),
  );
  const counts = floorCounts(rows);

  it("gives per-stage totals that match the sum of the cells", () => {
    for (const s of FLOOR_STAGES) {
      expect(counts.stages[s]).toBe(rows.reduce((n, r) => n + r.cells[s].length, 0));
    }
    expect(counts.stages).toEqual({ plan: 1, green_light: 1, build: 1, review: 1, decide: 2, done: 1 });
    expect(Object.values(counts.stages).reduce((a, b) => a + b, 0)).toBe(rows.reduce((n, r) => n + r.total, 0));
  });

  it("sets needsYou to the Merge (decide) count", () => {
    expect(counts.needsYou).toBe(2);
    expect(floorCounts(groupByProject(lanesOf())).needsYou).toBe(0);
  });
});

describe("row url", () => {
  it("is the project's repo page from its tickets, or null with none", () => {
    const rows = groupByProject(lanesOf(mission("GH-1", IN_PROGRESS, { projectUrl: "https://github.com/saltylvn/the-war-room" })));
    expect(row(rows, "War Room").url).toBe("https://github.com/saltylvn/the-war-room");
    expect(row(rows, "atlas").url).toBeNull();
  });
});

describe("projects on hold", () => {
  const lanes = lanesOf(
    mission("SLTY-1", IN_PROGRESS, { project: "scope" }),
    mission("SLTY-2", NEEDS_COMMANDER, { project: "scope" }),
    mission("SLTY-3", TODO, { project: "frisco" }),
    mission("SLTY-4", IN_PROGRESS, { project: null }),
  );
  const held = { status: "ok" as const, data: ["saltylvn/scope", "saltylvn/benchmark"] };

  it("marks rows whose repo is on hold, and every other row active (Unassigned too)", () => {
    const rows = groupByProject(lanes, held);
    expect(row(rows, "scope").hold).toBe("held");
    expect(row(rows, "benchmark").hold).toBe("held");
    expect(row(rows, "frisco").hold).toBe("active");
    expect(row(rows, UNASSIGNED).hold).toBe("active");
  });

  it("defaults to no holds", () => {
    expect(groupByProject(lanes).every((r) => r.hold === "active")).toBe(true);
  });

  it("unreadable settings: every row is unknown (shown as active), none is held", () => {
    const rows = groupByProject(lanes, { status: "unavailable", reason: "unexpected response" });
    expect(rows.every((r) => r.hold === "unknown")).toBe(true);
    expect(rows).toHaveLength(PROJECTS.length + 1);
  });

  it("splitByHold: held rows apart, the rest in order; unknown status counts as active and is flagged", () => {
    const rows = groupByProject(lanes, held);
    const split = splitByHold(rows);
    expect(split.held.map((r) => r.project)).toEqual(["scope", "benchmark"]);
    expect(split.active.map((r) => r.project)).toEqual(rows.filter((r) => r.hold === "active").map((r) => r.project));
    expect(split.holdUnknown).toBe(false);
    const down = splitByHold(groupByProject(lanes, { status: "unavailable", reason: "x" }));
    expect(down).toMatchObject({ held: [], holdUnknown: true });
    expect(down.active).toHaveLength(PROJECTS.length + 1);
  });

  it("leaves held rows out of the build-loop counts", () => {
    const counts = floorCounts(groupByProject(lanes, held));
    expect(counts.stages.build).toBe(1);
    expect(counts.stages.green_light).toBe(1);
    expect(counts.needsYou).toBe(0);
    expect(floorCounts(groupByProject(lanes, { status: "unavailable", reason: "x" })).stages.build).toBe(2);
  });
});
