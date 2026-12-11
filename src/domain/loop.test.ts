import { describe, expect, it } from "vitest";
import { buildLoop, LOOP_STAGES, type LoopLane, type LoopStage } from "./loop";
import {
  BACKLOG,
  CANCELED,
  comment,
  DONE,
  hoursAgo,
  IN_PROGRESS,
  IN_REVIEW,
  mission,
  NEEDS_COMMANDER,
  NOW,
  review,
  TODO,
} from "./__fixtures__/builders";

const lane = (lanes: LoopLane[], stage: LoopStage) => lanes.find((l) => l.stage === stage)!;
const ids = (lanes: LoopLane[], stage: LoopStage) => lane(lanes, stage).cards.map((c) => c.id);
const DAY_H = 24;

describe("buildLoop: lanes", () => {
  it("returns the six lanes in loop order with labels", () => {
    const lanes = buildLoop([], [], NOW);
    expect(lanes.map((l) => [l.stage, l.label])).toEqual([
      ["plan", "Plan"],
      ["green_light", "Approve"],
      ["build", "Build"],
      ["review", "Review"],
      ["decide", "Merge"],
      ["done", "Done"],
    ]);
    expect(lanes.map((l) => l.stage)).toEqual([...LOOP_STAGES]);
  });

  it.each<[string, [string, string], LoopStage]>([
    ["Backlog to Plan", BACKLOG, "plan"],
    ["Triage to Plan", ["Triage", "triage"], "plan"],
    ["Todo to Green light", TODO, "green_light"],
    ["In Progress to Build", IN_PROGRESS, "build"],
    ["In Review to Review", IN_REVIEW, "review"],
    ["Needs Commander to Decide", NEEDS_COMMANDER, "decide"],
    ["recent Done to Done", DONE, "done"],
  ])("places %s", (_name, state, stage) => {
    const lanes = buildLoop([mission("SLTY-1", state)], [], NOW);
    expect(ids(lanes, stage)).toEqual(["SLTY-1"]);
  });

  it("drops canceled and unknown state types", () => {
    const lanes = buildLoop([mission("SLTY-1", CANCELED), mission("SLTY-2", ["Duplicate", "duplicate"])], [], NOW);
    expect(lanes.flatMap((l) => l.cards)).toEqual([]);
  });

  it("sends Needs Commander to Decide, never Build (Decide precedence)", () => {
    const lanes = buildLoop([mission("SLTY-1", NEEDS_COMMANDER), mission("SLTY-2", IN_PROGRESS)], [], NOW);
    expect(ids(lanes, "decide")).toEqual(["SLTY-1"]);
    expect(ids(lanes, "build")).toEqual(["SLTY-2"]);
  });

  it("places every mission in at most one lane", () => {
    const states = [BACKLOG, TODO, IN_PROGRESS, IN_REVIEW, NEEDS_COMMANDER, DONE, CANCELED];
    const missions = states.map((s, i) => mission(`SLTY-${i + 1}`, s));
    const all = buildLoop(missions, [], NOW).flatMap((l) => l.cards.map((c) => c.id));
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(6);
  });
});

describe("buildLoop: Done window", () => {
  it("keeps Done exactly 7 days old and drops one just older", () => {
    const edge = new Date(NOW.getTime() - 7 * DAY_H * 3_600_000).toISOString();
    const past = new Date(NOW.getTime() - 7 * DAY_H * 3_600_000 - 1).toISOString();
    const lanes = buildLoop(
      [mission("SLTY-1", DONE, { updatedAt: edge }), mission("SLTY-2", DONE, { updatedAt: past })],
      [],
      NOW,
    );
    expect(ids(lanes, "done")).toEqual(["SLTY-1"]);
  });

  it("does not age out other lanes", () => {
    const lanes = buildLoop([mission("SLTY-1", BACKLOG, { updatedAt: hoursAgo(30 * DAY_H) })], [], NOW);
    expect(ids(lanes, "plan")).toEqual(["SLTY-1"]);
  });
});

describe("buildLoop: ordering", () => {
  it("orders cards oldest first within a lane", () => {
    const lanes = buildLoop(
      [
        mission("SLTY-1", IN_PROGRESS, { updatedAt: hoursAgo(1) }),
        mission("SLTY-2", IN_PROGRESS, { updatedAt: hoursAgo(5) }),
        mission("SLTY-3", IN_PROGRESS, { updatedAt: hoursAgo(3) }),
      ],
      [],
      NOW,
    );
    expect(ids(lanes, "build")).toEqual(["SLTY-2", "SLTY-3", "SLTY-1"]);
  });

  it("orders Done newest first and caps it at 10", () => {
    const missions = Array.from({ length: 12 }, (_, i) => mission(`SLTY-${i + 1}`, DONE, { updatedAt: hoursAgo(i + 1) }));
    const done = ids(buildLoop(missions.reverse(), [], NOW), "done");
    expect(done).toEqual(Array.from({ length: 10 }, (_, i) => `SLTY-${i + 1}`));
  });
});

describe("buildLoop: cards", () => {
  it("carries id, title, project and its url, agent, url and updatedAt", () => {
    const m = mission("SLTY-9", IN_PROGRESS, { agent: "Breacher", project: "Factory" });
    const [card] = lane(buildLoop([m], [], NOW), "build").cards;
    expect(card).toEqual({ id: "SLTY-9", title: m.title, project: "Factory", projectUrl: m.projectUrl, agent: "Breacher", url: m.url, updatedAt: m.updatedAt, holdReason: null });
  });

  it("carries the hold reason of a held ticket into its card", () => {
    const held = mission("SLTY-1", NEEDS_COMMANDER, { holdReason: "needs-decision" });
    const unexplained = mission("SLTY-2", NEEDS_COMMANDER, { holdReason: "unexplained" });
    const decide = lane(buildLoop([held, unexplained], [], NOW), "decide").cards;
    expect(decide.map((c) => [c.id, c.holdReason])).toEqual([["SLTY-1", "needs-decision"], ["SLTY-2", "unexplained"]]);
  });

  it("gives null for a ticket that is not held", () => {
    const lanes = buildLoop([mission("SLTY-1", IN_PROGRESS)], [], NOW);
    expect(lane(lanes, "build").cards.map((c) => c.holdReason)).toEqual([null]);
    expect(lane(lanes, "build").cards.every((c) => "holdReason" in c)).toBe(true);
  });

  it("carries a hold reason only for a ticket that is Needs Commander, even if an adapter left a stale one on another state", () => {
    const stale = mission("SLTY-1", IN_PROGRESS, { holdReason: "needs-decision" });
    expect(lane(buildLoop([stale], [], NOW), "build").cards.map((c) => c.holdReason)).toEqual([null]);
  });

  it("puts round only on Review cards", () => {
    const lanes = buildLoop([mission("SLTY-1", IN_PROGRESS), mission("SLTY-2", IN_REVIEW)], [], NOW);
    expect(lane(lanes, "build").cards[0]).not.toHaveProperty("round");
    expect(lane(lanes, "review").cards[0]).toHaveProperty("round", null);
  });
});

describe("buildLoop: review round", () => {
  const roundOf = (activity: ReturnType<typeof comment>[]) =>
    lane(buildLoop([mission("SLTY-1", IN_REVIEW)], activity, NOW), "review").cards.at(0)?.round;

  it("is null with no matching comment", () => {
    expect(roundOf([])).toBeNull();
  });

  it.each([1, 2, 3])("reads Round %i/3", (n) => {
    expect(roundOf([review(`[Sentinel] Round ${n}/3: CHANGES`, hoursAgo(1))])).toBe(n);
  });

  it("takes the newest matching comment by createdAt, whatever the input order", () => {
    expect(
      roundOf([
        review("[Sentinel] Round 2/3: CHANGES", hoursAgo(2)),
        review("[Sentinel] Round 1/3: CHANGES", hoursAgo(5)),
        review("[Breacher] Round 2/3 fixes pushed", hoursAgo(1)),
      ]),
    ).toBe(2);
  });

  it.each([
    ["unsigned", "Round 2/3: CHANGES"],
    ["quoted", "> [Sentinel] Round 2/3: CHANGES"],
    ["not at the start", "Re: [Sentinel] Round 2/3"],
    ["on a later line", "Note\n[Sentinel] Round 2/3"],
    ["out of range", "[Sentinel] Round 4/3: CHANGES"],
    ["round zero", "[Sentinel] Round 0/3"],
    ["other signer", "[Breacher] Round 2/3 fixes pushed"],
  ])("ignores %s lines", (_name, excerpt) => {
    expect(roundOf([review(excerpt, hoursAgo(1))])).toBeNull();
  });

  it("ignores items on other missions and with no mission", () => {
    expect(
      roundOf([review("[Sentinel] Round 3/3", hoursAgo(1), "SLTY-2"), review("[Sentinel] Round 3/3", hoursAgo(1), null)]),
    ).toBeNull();
  });

  it("counts a round only when the item is verified: a typed comment line (no flag) or an unverified review is not Sentinel", () => {
    expect(roundOf([comment("[Sentinel] Round 3/3: APPROVE", hoursAgo(1))])).toBeNull();
    expect(roundOf([review("[Sentinel] Round 3/3: APPROVE", hoursAgo(1), "SLTY-1", false)])).toBeNull();
    // an unverified newer line does not hide the verified round beneath it
    expect(roundOf([review("[Sentinel] Round 1/3: CHANGES", hoursAgo(5)), review("[Sentinel] Round 2/3", hoursAgo(1), "SLTY-1", false), comment("[Sentinel] Round 3/3", hoursAgo(0.5))])).toBe(1);
  });
});
