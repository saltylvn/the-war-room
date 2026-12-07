// Mission-control derivations: header counts, the Commander rail order, PR age. Pure: no I/O.
import type { Mission } from "@/src/adapters/linear/linear-adapter";
import type { Roster } from "./agents";
import type { PrHealth } from "./pr-health";

export interface HeaderCounts {
  /** null when the source is unavailable (the view shows it as unknown). */
  activeAgents: number | null;
  openPrs: number | null;
  redCi: number | null;
  needsCommander: number | null;
  /** Something waits on the Commander, CI is red, or a source is down. */
  attention: boolean;
}

/** Header counts from the roster (Linear) and PR health (GitHub); either may be unavailable (null). */
export function headerCounts(roster: Roster | null, prs: PrHealth | null): HeaderCounts {
  const activeAgents = roster ? roster.agents.filter((a) => a.activity.kind === "on_mission" || a.activity.kind === "reviewing").length : null;
  const needsCommander = roster ? roster.commanderQueue.length : null;
  const openPrs = prs ? prs.totals.open : null;
  const redCi = prs ? prs.totals.failing : null;
  const attention = roster === null || prs === null || (needsCommander ?? 0) > 0 || (redCi ?? 0) > 0;
  return { activeAgents, openPrs, redCi, needsCommander, attention };
}

/** The Commander queue for the rail: oldest first, so the longest wait is on top. Returns a new array. */
export function commanderRail(queue: readonly Mission[]): Mission[] {
  return [...queue].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
}

const HOUR_MS = 3_600_000;

/** Compact age: "<1h", "5h", "3d". Future timestamps (clock skew) read as "<1h". */
export function ageLabel(iso: string, now: Date): string {
  const hours = Math.floor((now.getTime() - Date.parse(iso)) / HOUR_MS);
  if (hours < 1) return "<1h";
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}
