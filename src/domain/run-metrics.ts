// Run metrics: how the team is running (speed, cost, rework) from the dispatch log.
// Same maths as the Factory's skills/dispatch/scripts/metrics.sh, grouped per agent. Pure: no I/O.

/** One dispatched action (an item of a dispatch run line). Old 4-field items have no metrics. */
export interface RunItem {
  /** breacher, sentinel, recon, none, team-alpha or team-bravo. */
  agent: string;
  action: string;
  ok: boolean;
  /** Seconds, tokens, fix attempts, review rounds; null = not reported (never estimated). */
  metrics: { dur: number; tok: number | null; fix: number | null; round: number | null } | null;
  /** The priority order key dispatch routed by (OPS-105): project priority, due date (YYYY-MM-DD), ticket priority; null parts = unset. Null when the item has no ord. */
  ord: { projectPriority: number | null; due: string | null; ticketPriority: number | null } | null;
}

/** Recon's action was renamed intel -> research (OPS-72); old log lines keep intel. Both count as one action. */
export const canonicalAction = (action: string): string => (action === "intel" ? "research" : action);

export interface DispatchRun {
  /** The run's own timestamp, ISO with the dispatcher's local offset. */
  at: string;
  items: RunItem[];
}

/** The dispatch log as read: valid runs, plus a count of lines that could not be read. */
export interface DispatchLog {
  runs: DispatchRun[];
  unreadable: number;
  /** True when the dispatch log had more comments than were read. */
  truncated: boolean;
}

export interface AgentRunMetrics {
  agent: string;
  actions: number;
  durMedian: number | null;
  tokTotal: number | null;
  fixMean: number | null;
  roundMean: number | null;
}

export const WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]): number | null => (xs.length ? sum(xs) / xs.length : null);
const present = (xs: (number | null | undefined)[]): number[] => xs.filter((x): x is number => typeof x === "number");

/**
 * The one window definition (OPS-126): instants, so no time zone is involved. It starts exactly
 * `days` x 24h before `now` and includes that instant (a run exactly 7 days old is in).
 */
export const windowStart = (now: Date, days = WINDOW_DAYS): Date => new Date(now.getTime() - days * DAY_MS);
export const inWindow = (instantMs: number, now: Date, days = WINDOW_DAYS): boolean => instantMs >= windowStart(now, days).getTime();

/** Per agent over the last `days` x 24h. A run's instant is its own timestamp, offset included. */
export function runMetrics(runs: DispatchRun[], now: Date, days = WINDOW_DAYS): AgentRunMetrics[] {
  const byAgent = new Map<string, RunItem[]>();
  for (const r of runs) {
    if (!inWindow(Date.parse(r.at.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")), now, days)) continue;
    for (const it of r.items) byAgent.set(it.agent, [...(byAgent.get(it.agent) ?? []), it]);
  }
  return [...byAgent.keys()].sort().map((agent) => {
    const items = byAgent.get(agent)!;
    const ms = items.map((i) => i.metrics);
    const tok = present(ms.map((x) => x?.tok));
    return {
      agent,
      actions: items.length,
      durMedian: median(present(ms.map((x) => x?.dur))),
      tokTotal: tok.length ? sum(tok) : null,
      fixMean: mean(present(ms.map((x) => x?.fix))),
      roundMean: mean(present(ms.map((x) => x?.round))),
    };
  });
}
