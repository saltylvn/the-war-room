import { describe, expect, it } from "vitest";
import { BACKLOG, DONE, hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, TODO } from "./__fixtures__/builders";
import { groupByProject } from "./floor";
import { buildLoop } from "./loop";
import { ALL_PROJECTS, allProjectsRow, NOW_CAP, pipelineOf, STAGE_CARD_CAP, stageCounts } from "./pipeline";

const frisco = (id: string, state: [string, string], over = {}) =>
  mission(id, state, { project: "frisco", projectUrl: "https://github.com/saltylvn/frisco", ...over });
const rowOf = (...ms: ReturnType<typeof mission>[]) =>
  groupByProject(buildLoop(ms, [], NOW)).find((r) => r.project === "frisco")!;

describe("pipelineOf", () => {
  const row = rowOf(
    ...Array.from({ length: 8 }, (_, i) => frisco(`GH-${200 + i}`, BACKLOG, { updatedAt: hoursAgo(10 + i) })),
    frisco("GH-210", TODO),
    frisco("GH-211", IN_PROGRESS, { agent: "Breacher", updatedAt: hoursAgo(3) }),
    frisco("GH-212", IN_REVIEW, { agent: "Sentinel", updatedAt: hoursAgo(1) }),
    frisco("GH-213", NEEDS_COMMANDER, { updatedAt: hoursAgo(2) }),
    frisco("GH-214", DONE, { updatedAt: hoursAgo(5) }),
  );
  const p = pipelineOf(row);

  it("has the six stages in loop order, with Approve and Merge as the gates", () => {
    expect(p.stages.map((s) => s.label)).toEqual(["Plan", "Approve", "Build", "Review", "Merge", "Done"]);
    expect(p.stages.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(p.stages.filter((s) => s.gate).map((s) => s.label)).toEqual(["Approve", "Merge"]);
  });

  it("counts each stage and sizes the funnel against the busiest stage", () => {
    expect(p.stages.map((s) => s.count)).toEqual([8, 1, 1, 1, 1, 1]);
    expect(p.stages[0]!.share).toBe(1);
    expect(p.stages[1]!.share).toBe(1 / 8);
  });

  it("caps the ticket chips per stage and says how many more", () => {
    expect(p.stages[0]!.cards).toHaveLength(STAGE_CARD_CAP);
    expect(p.stages[0]!.more).toBe(8 - STAGE_CARD_CAP);
  });

  it("sums open, in flight, needs you and done", () => {
    expect(p).toMatchObject({ project: "frisco", repo: "saltylvn/frisco", open: 12, inFlight: 2, needsYou: 1, done: 1 });
  });

  it("happening now: Build, Review and Merge tickets, newest move first", () => {
    expect(p.now.map((n) => [n.card.id, n.stage])).toEqual([
      ["GH-212", "review"],
      ["GH-213", "decide"],
      ["GH-211", "build"],
    ]);
    expect(p.lastMove).toBe(hoursAgo(1));
  });

  it("an empty project: zero shares, nothing happening, no last move", () => {
    const empty = pipelineOf(rowOf());
    expect(empty.stages.every((s) => s.count === 0 && s.share === 0)).toBe(true);
    expect(empty.now).toEqual([]);
    expect(empty.lastMove).toBeNull();
  });

  it("caps the happening-now list", () => {
    const busy = pipelineOf(rowOf(...Array.from({ length: NOW_CAP + 3 }, (_, i) => frisco(`GH-${300 + i}`, IN_PROGRESS))));
    expect(busy.now).toHaveLength(NOW_CAP);
  });

  it("stageCounts gives the six counts for the focus bar's mini funnel", () => {
    expect(stageCounts(row)).toEqual([8, 1, 1, 1, 1, 1]);
  });
});

describe("allProjectsRow", () => {
  const lanes = buildLoop(
    [
      frisco("GH-300", IN_PROGRESS, { updatedAt: hoursAgo(4) }),
      mission("GH-301", IN_PROGRESS, { project: "atlas", updatedAt: hoursAgo(1) }),
      mission("GH-302", BACKLOG, { project: "atlas" }),
      mission("GH-303", IN_PROGRESS, { project: "benchmark" }),
    ],
    [],
    NOW,
  );

  it("merges every project not on hold, newest move first in each stage", () => {
    const rows = groupByProject(lanes, { status: "ok", data: ["saltylvn/benchmark"] });
    const all = allProjectsRow(rows);
    expect(all.project).toBe(ALL_PROJECTS);
    expect(all.cells.build.map((c) => c.id)).toEqual(["GH-301", "GH-300"]);
    expect(all.cells.plan.map((c) => c.id)).toEqual(["GH-302"]);
    expect(pipelineOf(all).open).toBe(3);
  });
});
