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

/** One-line label for a roster chip, e.g. "on mission SLTY-24" or "planned SLTY-29, SLTY-30". */
export function describeActivity(a: AgentActivity): string {
  switch (a.kind) {
    case "idle":
      return "idle";
    case "on_mission":
      return `on mission ${a.missions.join(", ")}`;
    case "reviewing":
      return `reviewing ${a.missions.join(", ")}`;
    case "planned":
      return `planned ${a.missions.join(", ")}`;
  }
}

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
