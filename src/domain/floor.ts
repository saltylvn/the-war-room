// Factory floor: every ticket in a project row (with its repo) × the six loop stages,
// so the view draws rows with no logic of its own. Pure: no I/O.
import { PROJECTS, repoOf } from "@/src/config/projects";
import { LOOP_STAGES, type LoopCard, type LoopLane, type LoopStage } from "./loop";

/** Floor columns are the loop stages, in loop order: Plan, Approve, Build, Review, Merge, Done. */
export const FLOOR_STAGES = LOOP_STAGES;
export type FloorStage = LoopStage;

/** Row for tickets whose project is missing or not in the registry. Just above the Factory row. */
export const UNASSIGNED = "Unassigned";

/**
 * The Factory's own project. Its row goes last: the War Room's focus is the products the Factory builds
 * (the Commander, 2026-12-17), and the Factory itself is the machine, not the product.
 */
export const FACTORY_PROJECT = "Factory";

/** Sort rank: product projects first, then Unassigned, then the Factory. */
const rankOf = (project: string) => (project === FACTORY_PROJECT ? 2 : project === UNASSIGNED ? 1 : 0);

/** Repos on hold (from the Factory settings doc), or why they couldn't be read. Same shape as a data Source. */
export type Holds = { status: "ok"; data: readonly string[] } | { status: "unavailable"; reason: string };
/** held: the Commander put the repo on hold. unknown: settings unreadable, so the row is shown as active. */
export type HoldStatus = "active" | "held" | "unknown";

export interface FloorRow {
  project: string;
  repo: string | null;
  /** The project's repo page on GitHub (from its tickets), or null when none carries one. */
  url: string | null;
  cells: Record<FloorStage, LoopCard[]>;
  total: number;
  hold: HoldStatus;
}

export interface FloorCounts {
  stages: Record<FloorStage, number>;
  /** Tickets waiting on the Commander: the Merge (decide) stage. */
  needsYou: number;
}

const emptyCells = (): Record<FloorStage, LoopCard[]> =>
  Object.fromEntries(FLOOR_STAGES.map((s) => [s, []])) as unknown as Record<FloorStage, LoopCard[]>;

const openCount = (r: FloorRow) => r.total - r.cells.done.length;

const NO_HOLDS: Holds = { status: "ok", data: [] };

/**
 * Rows for every registry project (plus Unassigned when needed), each with its hold status.
 * Order: product projects with open work (busiest first, then total, then name), then the rest by name;
 * then Unassigned, then the Factory's own row last.
 */
export function groupByProject(loopLanes: LoopLane[], holds: Holds = NO_HOLDS): FloorRow[] {
  const holdOf = (repo: string | null): HoldStatus =>
    holds.status === "unavailable" ? "unknown" : repo !== null && holds.data.includes(repo) ? "held" : "active";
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
    const repo = repoOf(project);
    return { project, repo, url, cells: c, total, hold: holdOf(repo) };
  });
  return rows.sort(
    (a, b) =>
      rankOf(a.project) - rankOf(b.project) ||
      openCount(b) - openCount(a) ||
      (openCount(a) > 0 ? b.total - a.total : 0) ||
      a.project.localeCompare(b.project, "en"),
  );
}

export interface HoldSplit {
  /** Rows not on hold, in order (unknown hold status counts as active: never hide a project). */
  active: FloorRow[];
  held: FloorRow[];
  /** The settings doc couldn't be read, so no row could be checked. */
  holdUnknown: boolean;
}

/** Splits rows into the active floor and the Projects on hold section. */
export function splitByHold(rows: FloorRow[]): HoldSplit {
  return {
    active: rows.filter((r) => r.hold !== "held"),
    held: rows.filter((r) => r.hold === "held"),
    holdUnknown: rows.some((r) => r.hold === "unknown"),
  };
}

/** Per-stage totals across rows not on hold, and how many wait on the Commander. */
export function floorCounts(allRows: FloorRow[]): FloorCounts {
  return countRows(splitByHold(allRows).active);
}

/** Per-stage totals over exactly these rows (a focused project counts even when it is on hold). */
export function countRows(rows: FloorRow[]): FloorCounts {
  const stages = Object.fromEntries(
    FLOOR_STAGES.map((s) => [s, rows.reduce((n, r) => n + r.cells[s].length, 0)]),
  ) as unknown as Record<FloorStage, number>;
  return { stages, needsYou: stages.decide };
}
