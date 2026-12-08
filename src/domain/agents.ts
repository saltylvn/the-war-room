// Agent roster: who is doing what, derived from the ops board. Pure: no I/O.
import type { ActivityItem, Mission } from "@/src/adapters/linear/linear-adapter";
import type { LoopStage } from "./loop";

export const CALL_SIGNS = ["Overwatch", "Planner", "Breacher", "Sentinel", "Recon"] as const;
export type CallSign = (typeof CALL_SIGNS)[number];

/** How recent a Planner mission must be to show as "planned". */
export const PLANNED_WINDOW_MS = 24 * 60 * 60 * 1000;
const NEEDS_COMMANDER = "Needs Commander";
const IN_REVIEW = "In Review";

export type AgentActivity =
  | { kind: "idle" }
  | { kind: "on_mission"; missions: string[] }
  | { kind: "reviewing"; missions: string[] }
  | { kind: "planned"; missions: string[] };

export interface AgentStatus {
  callSign: CallSign;
  activity: AgentActivity;
  /** Latest comment signed `[Call sign]` (agent-comms protocol), if any. */
  lastSeen: string | null;
}

export interface Roster {
  agents: AgentStatus[];
  /** What waits on the Commander: `human` missions in Todo, and anything in Needs Commander. */
  commanderQueue: Mission[];
}

const byNewest = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

function activityFor(callSign: CallSign, missions: Mission[], now: number): AgentActivity {
  const mine = missions.filter((m) => m.agent === callSign).sort(byNewest);
  const active = mine.filter((m) => m.state.type === "started" && m.state.name !== NEEDS_COMMANDER);
  const working = active.filter((m) => m.state.name !== IN_REVIEW).map((m) => m.id);
  if (working.length > 0) return { kind: "on_mission", missions: working };
  const reviewing = active.map((m) => m.id);
  if (reviewing.length > 0) return { kind: "reviewing", missions: reviewing };
  const planned = mine
    .filter((m) => (m.state.type === "backlog" || m.state.type === "unstarted") && now - Date.parse(m.updatedAt) <= PLANNED_WINDOW_MS)
    .map((m) => m.id);
  if (planned.length > 0) return { kind: "planned", missions: planned };
  return { kind: "idle" };
}

function lastSeenFor(callSign: CallSign, activity: ActivityItem[]): string | null {
  const signed = activity.filter((a) => a.excerpt.startsWith(`[${callSign}]`)).map((a) => a.createdAt);
  return signed.length > 0 ? signed.sort().at(-1)! : null;
}

export function agentStatus(missions: Mission[], activity: ActivityItem[], now: Date): Roster {
  const t = now.getTime();
  return {
    agents: CALL_SIGNS.map((callSign) => ({
      callSign,
      activity: activityFor(callSign, missions, t),
      lastSeen: lastSeenFor(callSign, activity),
    })),
    commanderQueue: missions
      .filter((m) => m.state.name === NEEDS_COMMANDER || (m.state.name === "Todo" && m.labels.includes("human")))
      .sort(byNewest),
  };
}

/** An agent card's live line: the newest ticket (with its repo while working), how many more, or idle. */
export type LiveStatus =
  | { kind: "idle" }
  | { kind: "on" | "reviewing" | "planned"; ticket: string; repo: string | null; more: number };

const VERB = { on_mission: "on", reviewing: "reviewing", planned: "planned" } as const;

/** `repoOfTicket` maps a ticket id to its repo's short name (OPS-78 project map), or null. */
export function liveStatus(a: AgentActivity, repoOfTicket: (id: string) => string | null): LiveStatus {
  if (a.kind === "idle") return a;
  const [ticket, ...rest] = a.missions;
  if (ticket === undefined) return { kind: "idle" };
  // Planned work has no repo yet worth showing: the line stays short ("planned OPS-76 +3").
  const repo = a.kind === "planned" ? null : repoOfTicket(ticket);
  return { kind: VERB[a.kind], ticket, repo, more: rest.length };
}

/** The live line as text, e.g. "on OPS-56 · war-room", "planned OPS-76 +3" or "idle". */
export function liveLine(a: AgentActivity, repoOfTicket: (id: string) => string | null): string {
  const l = liveStatus(a, repoOfTicket);
  if (l.kind === "idle") return "idle";
  return `${l.kind} ${l.ticket}${l.repo ? ` · ${l.repo}` : ""}${l.more > 0 ? ` +${l.more}` : ""}`;
}

/** The agent grid (factory.png), one card per agent in floor order. One source for the copy. */
export interface AgentCard {
  /** Agent key: names its colour (stage-color.ts). */
  agent: string;
  name: string;
  /** Short role label, shown in mono caps. */
  role: string;
  /** What it does, in SDLC words. */
  description: string;
  /** What it never does (or, for the Commander, what only it does). */
  boundary: string;
  /** Where its live line comes from: a tracked call sign, the Commander queue, or not tracked. */
  live: CallSign | "queue" | null;
}

export const AGENT_CARDS: readonly AgentCard[] = [
  { agent: "Commander", name: "Commander", role: "Me · the human", description: "Brings ideas, approves tickets and releases each change.", boundary: "Approves and merges", live: "queue" },
  { agent: "Overwatch", name: "Overwatch", role: "Chief of staff", description: "Dispatches the build loop every 20 minutes and reports status.", boundary: "Never writes code or merges", live: "Overwatch" },
  { agent: "Planner", name: "Planner", role: "Architect", description: "Turns an idea into requirements, a design doc and tickets.", boundary: "Never starts work on its own", live: "Planner" },
  { agent: "Recon", name: "Recon", role: "Scout", description: "Researches open questions and audits tools before adoption.", boundary: "Never installs anything", live: "Recon" },
  { agent: "Breacher", name: "Breacher", role: "Builder", description: "Implements one ticket test-first and opens the pull request.", boundary: "Never touches main", live: "Breacher" },
  { agent: "Teams", name: "Teams", role: "Subagents · Alpha, Bravo", description: "Run parallel subtasks and review checks.", boundary: "Gone when the task ends", live: null },
  { agent: "Sentinel", name: "Sentinel", role: "Inspector", description: "Tests and code-reviews each pull request against its criteria.", boundary: "Never edits what it reviews", live: "Sentinel" },
  { agent: "Operators", name: "Operators", role: "Product agents", description: "Run inside the products the Factory ships, after release.", boundary: "Only use their app's tools", live: null },
];

/** Who works in each build-loop stage, in the order shown (design doc "Build loop" table). */
export interface LoopAgent {
  /** Agent key: names its colour (stage-color.ts). */
  agent: string;
  /** Shown name, e.g. "Commander (you)". */
  name: string;
  role: string;
  /** Team Alpha and Team Bravo work in parallel under this agent. */
  teams?: string;
}

const COMMANDER = { agent: "Commander", name: "Commander (you)" } as const;

export const TEAMS = ["Team Alpha", "Team Bravo"] as const;

export const LOOP_AGENTS: Readonly<Record<LoopStage, readonly LoopAgent[]>> = {
  plan: [
    { ...COMMANDER, role: "brings the idea, answers questions" },
    { agent: "Planner", name: "Planner", role: "writes the design doc and tickets" },
    { agent: "Recon", name: "Recon", role: "researches open questions" },
  ],
  green_light: [{ ...COMMANDER, role: "approves tickets: Backlog → Todo" }],
  build: [{ agent: "Breacher", name: "Breacher", role: "builds test-first, opens the PR", teams: "parallel subtask" }],
  review: [
    { agent: "Sentinel", name: "Sentinel", role: "reviews against the criteria", teams: "parallel review check" },
    { agent: "Breacher", name: "Breacher", role: "fixes the findings" },
  ],
  decide: [{ ...COMMANDER, role: "merges, or decides" }],
  done: [{ agent: "Overwatch", name: "Overwatch", role: "closes the ticket, reports status" }],
};
