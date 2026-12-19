// Live pipeline for one project: the six loop stages as a funnel (how many tickets sit in each),
// the two Commander gates, and what is moving right now. Built from a floor row, so it shows exactly
// the tickets the floor shows. Pure: no I/O, `now` passed in.
import type { FloorRow, FloorStage } from "./floor";
import { FLOOR_STAGES, splitByHold } from "./floor";
import { STAGE_LABELS, type LoopCard } from "./loop";

/** The stages where the Commander decides: Approve (Backlog → Todo) and Merge. */
export const GATES: ReadonlySet<FloorStage> = new Set<FloorStage>(["green_light", "decide"]);

/** Stages where an agent or the Commander is actively on the ticket. */
const MOVING: readonly FloorStage[] = ["build", "review", "decide"];

/** Ticket chips drawn per stage before "+n more". */
export const STAGE_CARD_CAP = 6;
/** Rows in the "happening now" list. */
export const NOW_CAP = 8;

export interface PipelineStage {
  stage: FloorStage;
  label: string;
  /** 1-based position in the loop. */
  n: number;
  count: number;
  /** count ÷ the busiest stage's count, 0..1: the funnel bar's length. 0 when every stage is empty. */
  share: number;
  gate: boolean;
  cards: LoopCard[];
  more: number;
}

export interface NowItem {
  card: LoopCard;
  stage: FloorStage;
}

export interface Pipeline {
  project: string;
  repo: string | null;
  stages: PipelineStage[];
  /** Tickets not yet Done. */
  open: number;
  /** In Build or Review: an agent holds them. */
  inFlight: number;
  /** At Merge: waiting on the Commander. */
  needsYou: number;
  /** Done inside the Done window. */
  done: number;
  /** Building, in review or at Merge, newest move first. */
  now: NowItem[];
  /** Newest move of any ticket on this pipeline, or null when it has none. */
  lastMove: string | null;
}

const newestFirst = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

export function pipelineOf(row: FloorRow): Pipeline {
  const counts = FLOOR_STAGES.map((s) => row.cells[s].length);
  const max = Math.max(0, ...counts);
  const stages = FLOOR_STAGES.map((stage, i): PipelineStage => {
    const cards = row.cells[stage];
    return {
      stage,
      label: STAGE_LABELS[stage],
      n: i + 1,
      count: cards.length,
      share: max === 0 ? 0 : cards.length / max,
      gate: GATES.has(stage),
      cards: cards.slice(0, STAGE_CARD_CAP),
      more: Math.max(0, cards.length - STAGE_CARD_CAP),
    };
  });
  const now = MOVING.flatMap((stage) => row.cells[stage].map((card) => ({ card, stage })))
    .sort((a, b) => newestFirst(a.card, b.card))
    .slice(0, NOW_CAP);
  const all = FLOOR_STAGES.flatMap((s) => row.cells[s]);
  const lastMove = all.length === 0 ? null : all.map((c) => c.updatedAt).sort().at(-1)!;
  return {
    project: row.project,
    repo: row.repo,
    stages,
    open: row.total - row.cells.done.length,
    inFlight: row.cells.build.length + row.cells.review.length,
    needsYou: row.cells.decide.length,
    done: row.cells.done.length,
    now,
    lastMove,
  };
}

/** Six counts in loop order, for a project's mini funnel in the focus bar. */
export const stageCounts = (row: FloorRow): number[] => FLOOR_STAGES.map((s) => row.cells[s].length);

/** The project name of the all-projects pipeline at the top of the overview. */
export const ALL_PROJECTS = "All projects";

/**
 * Every project not on hold as one floor row, so the overview's pipeline counts what the floor counts
 * (floorCounts). Each stage's tickets are newest move first across projects.
 */
export function allProjectsRow(rows: FloorRow[]): FloorRow {
  const active = splitByHold(rows).active;
  const cells = Object.fromEntries(
    FLOOR_STAGES.map((s) => [s, active.flatMap((r) => r.cells[s]).sort(newestFirst)]),
  ) as unknown as FloorRow["cells"];
  return { project: ALL_PROJECTS, repo: null, url: null, cells, total: active.reduce((n, r) => n + r.total, 0), hold: "active" };
}
