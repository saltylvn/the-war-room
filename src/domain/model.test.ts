import { describe, expect, expectTypeOf, it } from "vitest";
import { mission, TODO } from "./__fixtures__/builders";
import { type ActivityItem, KILL_SWITCH_UNKNOWN, killSwitchState, type KillSwitch, type Mission, type TicketBoard } from "./model";

describe("TicketBoard", () => {
  it("has the shape of today's Linear dashboard result, built from the same Mission and ActivityItem types", () => {
    expectTypeOf<TicketBoard>().toEqualTypeOf<{ missions: Mission[]; activity: ActivityItem[]; truncated: boolean }>();
    const board: TicketBoard = { missions: [mission("GH-1", TODO)], activity: [], truncated: false };
    expect(board.missions).toHaveLength(1);
  });
});

describe("Mission.holdReason", () => {
  it("is a string or null, and optional so builders that predate it still compile", () => {
    expectTypeOf<Mission["holdReason"]>().toEqualTypeOf<string | null | undefined>();
    expect(mission("GH-1", TODO).holdReason).toBeNull();
    expect(mission("GH-1", TODO, { holdReason: "needs-decision" }).holdReason).toBe("needs-decision");
  });
});

describe("KillSwitch", () => {
  const on: KillSwitch = { on: true, reason: "runaway spend", since: "2026-12-11T10:00:00Z", reportedAt: "2026-12-11T10:00:05Z" };
  const off: KillSwitch = { on: false, reason: null, since: null, reportedAt: "2026-12-11T11:00:00Z" };

  it("is known (on or off, with its report) or unknown ({ on: null })", () => {
    expectTypeOf(KILL_SWITCH_UNKNOWN).toEqualTypeOf<KillSwitch>();
    expect(KILL_SWITCH_UNKNOWN).toEqual({ on: null });
  });

  it("narrows on `on`: null is unknown, never off", () => {
    expect(killSwitchState(on)).toBe("on");
    expect(killSwitchState(off)).toBe("off");
    expect(killSwitchState(KILL_SWITCH_UNKNOWN)).toBe("unknown");
    expect(killSwitchState({ on: null })).not.toBe("off");
  });
});
