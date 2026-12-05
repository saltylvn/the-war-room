import { describe, expect, it } from "vitest";
import { opsBoard, type Column } from "./ops-board";
import { BACKLOG, CANCELED, DONE, hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, TODO } from "./__fixtures__/builders";

const ids = (board: ReturnType<typeof opsBoard>, col: Column) => board[col].map((m) => m.id);

describe("opsBoard", () => {
  it.each<[string, [string, string], Column | null]>([
    ["Backlog → Backlog", BACKLOG, "Backlog"],
    ["Triage → Backlog", ["Triage", "triage"], "Backlog"],
    ["Todo → Todo", TODO, "Todo"],
    ["In Progress → In Progress", IN_PROGRESS, "In Progress"],
    ["Needs Commander → In Progress", NEEDS_COMMANDER, "In Progress"],
    ["In Review → In Review", IN_REVIEW, "In Review"],
    ["recent Done → Done", DONE, "Done"],
    ["Canceled → off the board", CANCELED, null],
    ["Duplicate → off the board", ["Duplicate", "duplicate"], null],
  ])("%s", (_, state, column) => {
    const board = opsBoard([mission("SLTY-1", state)], NOW);
    const found = (Object.keys(board) as Column[]).filter((c) => board[c].length > 0);
    expect(found).toEqual(column ? [column] : []);
  });

  it("drops Done older than 7 days and keeps the boundary", () => {
    const board = opsBoard(
      [mission("SLTY-1", DONE, { updatedAt: hoursAgo(7 * 24) }), mission("SLTY-2", DONE, { updatedAt: hoursAgo(7 * 24 + 1) })],
      NOW,
    );
    expect(ids(board, "Done")).toEqual(["SLTY-1"]);
  });

  it("sorts each column newest first and always has all five columns", () => {
    const board = opsBoard(
      [mission("SLTY-1", TODO, { updatedAt: hoursAgo(5) }), mission("SLTY-2", TODO, { updatedAt: hoursAgo(1) })],
      NOW,
    );
    expect(ids(board, "Todo")).toEqual(["SLTY-2", "SLTY-1"]);
    expect(Object.keys(board)).toEqual(["Backlog", "Todo", "In Progress", "In Review", "Done"]);
  });
});
