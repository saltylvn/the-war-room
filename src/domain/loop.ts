// Agent loop: every mission at its stage, so the view draws lanes with no logic of its own. Pure: no I/O.
import type { ActivityItem, Mission } from "@/src/domain/model";
import { DONE_WINDOW_MS } from "./ops-board";

export const LOOP_STAGES = ["plan", "green_light", "build", "review", "decide", "done"] as const;
export type LoopStage = (typeof LOOP_STAGES)[number];

/** Display names (the floor's SDLC wording); keys stay. */
export const STAGE_LABELS: Record<LoopStage, string> = {
  plan: "Plan",
  green_light: "Approve",
  build: "Build",
  review: "Review",
  decide: "Merge",
  done: "Done",
};

/** Most recent Done missions shown. */
export const DONE_CAP = 10;
const NEEDS_COMMANDER = "Needs Commander";
const IN_REVIEW = "In Review";
/** Sentinel's review header (agent-comms protocol). Anchored: quoted, unsigned or mid-text mentions don't count. */
const ROUND_RE = /^\[Sentinel\] Round ([1-3])\/3/;

export type Round = 1 | 2 | 3;

export interface LoopCard {
  id: string;
  title: string;
  project: string | null;
  projectUrl: string | null;
  agent: string | null;
  url: string;
  updatedAt: string;
  /** Why a held (Needs Commander) ticket is held: its reason slug, or `unexplained`. Null when the ticket is not held. */
  holdReason: string | null;
  /** Review lane only: latest Sentinel round, or null when none is found (view shows "R?"). */
  round?: Round | null;
}

export interface LoopLane {
  stage: LoopStage;
  label: string;
  cards: LoopCard[];
}

/** Stage by state type; Needs Commander (a started state) goes to Decide before anything else. */
function stageOf(m: Mission, now: number): LoopStage | null {
  if (m.state.name === NEEDS_COMMANDER) return "decide";
  switch (m.state.type) {
    case "backlog":
    case "triage":
      return "plan";
    case "unstarted":
      return "green_light";
    case "started":
      return m.state.name === IN_REVIEW ? "review" : "build";
    case "completed":
      return now - Date.parse(m.updatedAt) <= DONE_WINDOW_MS ? "done" : null;
    default:
      return null; // canceled, duplicate, unknown: off the loop
  }
}

/** Latest Sentinel round per mission id, from the newest matching review by createdAt. Only a verified review counts: a typed comment line is not Sentinel. */
function roundsByMission(activity: ActivityItem[]): Map<string, Round> {
  const latest = new Map<string, { round: Round; createdAt: string }>();
  for (const a of activity) {
    if (a.issue === null || a.verified !== true) continue;
    const match = ROUND_RE.exec(a.excerpt);
    if (!match) continue;
    const prev = latest.get(a.issue);
    if (prev && prev.createdAt >= a.createdAt) continue;
    latest.set(a.issue, { round: Number(match[1]) as Round, createdAt: a.createdAt });
  }
  return new Map([...latest].map(([id, v]) => [id, v.round]));
}

const toCard = (m: Mission): LoopCard => ({
  id: m.id,
  title: m.title,
  project: m.project,
  projectUrl: m.projectUrl,
  agent: m.agent,
  url: m.url,
  updatedAt: m.updatedAt,
  // Only a held ticket carries a reason: an adapter that leaves a stale one on another state cannot make a chip appear.
  holdReason: m.state.name === NEEDS_COMMANDER ? m.holdReason : null,
});

export function buildLoop(missions: Mission[], activity: ActivityItem[], now: Date): LoopLane[] {
  const t = now.getTime();
  const rounds = roundsByMission(activity);
  const lanes = new Map<LoopStage, LoopCard[]>(LOOP_STAGES.map((s) => [s, []]));
  for (const m of missions) {
    const stage = stageOf(m, t);
    if (stage === null) continue;
    const card = toCard(m);
    if (stage === "review") card.round = rounds.get(m.id) ?? null;
    lanes.get(stage)!.push(card);
  }
  return LOOP_STAGES.map((stage) => {
    const cards = lanes.get(stage)!;
    if (stage === "done") {
      cards.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return { stage, label: STAGE_LABELS[stage], cards: cards.slice(0, DONE_CAP) };
    }
    cards.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
    return { stage, label: STAGE_LABELS[stage], cards };
  });
}
