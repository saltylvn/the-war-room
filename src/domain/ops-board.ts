// Ops board columns from the ticket missions. Pure: no I/O.
import { DONE_WINDOW_DAYS } from "@/src/config/github";
import type { Mission } from "@/src/domain/model";

export const COLUMNS = ["Backlog", "Todo", "In Progress", "In Review", "Done"] as const;
export type Column = (typeof COLUMNS)[number];
export type OpsBoard = Record<Column, Mission[]>;

/** Done missions older than this drop off the board. */
export const DONE_WINDOW_MS = DONE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

/** Column by state type, with In Review split out of "started" (Needs Commander stays In Progress). */
function columnOf(m: Mission): Column | null {
  switch (m.state.type) {
    case "backlog":
    case "triage":
      return "Backlog";
    case "unstarted":
      return "Todo";
    case "started":
      return m.state.name === "In Review" ? "In Review" : "In Progress";
    case "completed":
      return "Done";
    default:
      return null; // canceled, duplicate, unknown: off the board
  }
}

export function opsBoard(missions: Mission[], now: Date): OpsBoard {
  const board: OpsBoard = { Backlog: [], Todo: [], "In Progress": [], "In Review": [], Done: [] };
  for (const m of missions) {
    const col = columnOf(m);
    if (col === null) continue;
    if (col === "Done" && now.getTime() - Date.parse(m.updatedAt) > DONE_WINDOW_MS) continue;
    board[col].push(m);
  }
  for (const col of COLUMNS) board[col].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return board;
}
