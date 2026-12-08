// Factory floor: every ticket in a project row (with its repo) × the six loop stages,
// so the view draws rows with no logic of its own. Pure: no I/O.
import { PROJECTS, repoOf } from "@/src/config/projects";
import { LOOP_STAGES, type LoopCard, type LoopLane, type LoopStage } from "./loop";

/** Floor columns are the loop stages, in loop order: Plan, Approve, Build, Review, Merge, Done. */
export const FLOOR_STAGES = LOOP_STAGES;
export type FloorStage = LoopStage;

/** Row for tickets whose project is missing or not in the registry. Always last. */
export const UNASSIGNED = "Unassigned";

export interface FloorRow {
  project: string;
  repo: string | null;
  /** The project's Linear page (from its tickets), or null when none carries one. */
  url: string | null;
  cells: Record<FloorStage, LoopCard[]>;
  total: number;
  /** No open work: only Done tickets, or none. */
  quiet: boolean;
}

export interface FloorCounts {
  stages: Record<FloorStage, number>;
  /** Tickets waiting on the Commander: the Merge (decide) stage. */
  needsYou: number;
}

const emptyCells = (): Record<FloorStage, LoopCard[]> =>
  Object.fromEntries(FLOOR_STAGES.map((s) => [s, []])) as unknown as Record<FloorStage, LoopCard[]>;

const openCount = (r: FloorRow) => r.total - r.cells.done.length;

/** Rows for every registry project (plus Unassigned when needed), busiest first. */
export function groupByProject(loopLanes: LoopLane[]): FloorRow[] {
  const cells = new Map<string, Record<FloorStage, LoopCard[]>>(PROJECTS.map((p) => [p.project, emptyCells()]));
  for (const lane of loopLanes) {
    for (const card of lane.cards) {
      const key = repoOf(card.project) === null ? UNASSIGNED : card.project!;
      if (!cells.has(key)) cells.set(key, emptyCells());
      cells.get(key)![lane.stage].push(card);
    }
  }
  const rows: FloorRow[] = [...cells].map(([project, c]) => {
    const total = FLOOR_STAGES.reduce((n, s) => n + c[s].length, 0);
    const url = FLOOR_STAGES.flatMap((s) => c[s]).find((card) => card.projectUrl !== null)?.projectUrl ?? null;
    return { project, repo: repoOf(project), url, cells: c, total, quiet: total === c.done.length };
  });
  return rows.sort(
    (a, b) =>
      Number(a.project === UNASSIGNED) - Number(b.project === UNASSIGNED) ||
      openCount(b) - openCount(a) ||
      b.total - a.total ||
      a.project.localeCompare(b.project, "en"),
  );
}

/** Per-stage totals across all rows, and how many wait on the Commander. */
export function floorCounts(rows: FloorRow[]): FloorCounts {
  const stages = Object.fromEntries(
    FLOOR_STAGES.map((s) => [s, rows.reduce((n, r) => n + r.cells[s].length, 0)]),
  ) as unknown as Record<FloorStage, number>;
  return { stages, needsYou: stages.decide };
}
