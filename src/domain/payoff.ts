// Payoff: is the Factory faster? Factory PRs vs the same repos' other ("before") PRs, from merged
// PR history. Evidence, not estimates: medians and counts with sample sizes, and no ratio when a
// side has fewer than MIN_SAMPLE PRs. Pure: no I/O.

/** One merged PR, as the Payoff panel needs it. */
export interface MergedPr {
  repo: string;
  number: number;
  title: string;
  /** Head branch name: Factory PRs are saltylvn/ops-N-…. */
  branch: string;
  createdAt: string;
  mergedAt: string;
  /** Additions + deletions. */
  changedLines: number;
  /** Paths touched (first 100). */
  files: string[];
}

export type Side = "factory" | "before";
export type SizeBucket = "small" | "medium" | "large";

/** Factory branches are named after the ticket: saltylvn/ops-N-… (or slty-N-… before the key was renamed). Branches of GitHub tickets (GH-N) are not counted yet: deferred with the new Payoff metrics. */
const FACTORY_BRANCH = /^saltylvn\/(?:ops|slty)-(\d+)/;
/** A revert or fix named as a whole word in a title or branch: fix, fixes, fixed, hotfix, bugfix,
 * revert (fix/…, hotfix/…, ops-9-fix-header, "Revert …"). Not "fixture", "prefix" or "suffix". */
const REWORK = /(?:^|[^a-z0-9])(?:fix(?:es|ed)?|hotfix(?:es)?|bugfix(?:es)?|revert(?:s|ed)?)(?![a-z0-9])/i;
const H = 3_600_000;
const REWORK_WINDOW_MS = 7 * 24 * H;
const WEEK_MS = 7 * 24 * H;
export const WEEKS = 6;
export const MIN_SAMPLE = 5;

export const classify = (branch: string): Side => (FACTORY_BRANCH.test(branch) ? "factory" : "before");

/** The ticket number of a Factory branch (OPS and SLTY share numbers), else null. */
export function ticketNumber(branch: string): number | null {
  const m = FACTORY_BRANCH.exec(branch);
  return m ? Number(m[1]) : null;
}

/** Like-for-like size: ≤100, 101–400, >400 changed lines. */
export const sizeBucket = (lines: number): SizeBucket => (lines <= 100 ? "small" : lines <= 400 ? "medium" : "large");

const keyOf = (p: MergedPr) => `${p.repo}#${p.number}`;
const openHours = (p: MergedPr) => (Date.parse(p.mergedAt) - Date.parse(p.createdAt)) / H;

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** PRs reworked after merge: a later merged PR in the same repo, within 7 days, touches one of its
 * files and says revert or fix in its title or branch. Returns "owner/repo#N" keys. */
export function reworked(prs: MergedPr[]): Set<string> {
  const fixes = prs.filter((p) => REWORK.test(p.title) || REWORK.test(p.branch));
  const out = new Set<string>();
  for (const p of prs) {
    const merged = Date.parse(p.mergedAt);
    const files = new Set(p.files);
    const hit = fixes.some((f) => {
      const gap = Date.parse(f.mergedAt) - merged;
      return f !== p && f.repo === p.repo && gap > 0 && gap <= REWORK_WINDOW_MS && f.files.some((x) => files.has(x));
    });
    if (hit) out.add(keyOf(p));
  }
  return out;
}

export interface SideStats {
  /** Sample size: merged PRs on this side. */
  n: number;
  medianOpenToMergeH: number | null;
  /** Merges per active day (UTC days with at least one merge). */
  perActiveDay: number | null;
  /** Rework sample: PRs merged at least 7 days before `now` (the full window to be reworked). */
  reworkN: number;
  /** Share (0–1) of those PRs reworked after merge; null under MIN_SAMPLE. */
  reworkShare: number | null;
}

export interface Comparison {
  before: SideStats;
  factory: SideStats;
  /** Factory relative to before; null when either side has fewer than MIN_SAMPLE PRs. */
  change: { openToMerge: number | null; perActiveDay: number | null; reworkPoints: number | null } | null;
}

function sideStats(prs: MergedPr[], rework: Set<string>, now: Date): SideStats {
  const n = prs.length;
  // Only PRs that have had the full window can be judged; newer ones would bias the share down.
  const judged = prs.filter((p) => now.getTime() - Date.parse(p.mergedAt) >= REWORK_WINDOW_MS);
  const reworkN = judged.length;
  const reworkShare = reworkN >= MIN_SAMPLE ? judged.filter((p) => rework.has(keyOf(p))).length / reworkN : null;
  if (n === 0) return { n, medianOpenToMergeH: null, perActiveDay: null, reworkN, reworkShare };
  const days = new Set(prs.map((p) => p.mergedAt.slice(0, 10)));
  return { n, medianOpenToMergeH: median(prs.map(openHours)), perActiveDay: n / days.size, reworkN, reworkShare };
}

const ratio = (a: number | null, b: number | null) => (a === null || b === null || b === 0 ? null : a / b);

function compare(prs: MergedPr[], rework: Set<string>, now: Date): Comparison {
  const before = sideStats(prs.filter((p) => classify(p.branch) === "before"), rework, now);
  const factory = sideStats(prs.filter((p) => classify(p.branch) === "factory"), rework, now);
  const enough = before.n >= MIN_SAMPLE && factory.n >= MIN_SAMPLE;
  return {
    before,
    factory,
    change: enough
      ? {
          openToMerge: ratio(factory.medianOpenToMergeH, before.medianOpenToMergeH),
          perActiveDay: ratio(factory.perActiveDay, before.perActiveDay),
          reworkPoints: factory.reworkShare !== null && before.reworkShare !== null ? (factory.reworkShare - before.reworkShare) * 100 : null,
        }
      : null,
  };
}

export interface WeekSide {
  merged: number;
  medianOpenToMergeH: number | null;
}

export interface Week {
  /** Start of the 7-day window (ISO); windows end at `now`. */
  start: string;
  factory: WeekSide;
  before: WeekSide;
}

export interface Payoff {
  overall: Comparison;
  bySize: Record<SizeBucket, Comparison>;
  /** Factory only: ticket start → its last PR merge, one per ticket; median null under MIN_SAMPLE. */
  ticketToMerge: { n: number; medianH: number | null };
  /** The last WEEKS weeks, oldest first. */
  weekly: Week[];
}

/** `ticketStarts`: startedAt by ticket number, for Factory tickets that have one. */
export function payoff(prs: MergedPr[], ticketStarts: ReadonlyMap<number, string>, now: Date): Payoff {
  const rework = reworked(prs);
  const bucket = (b: SizeBucket) => compare(prs.filter((p) => sizeBucket(p.changedLines) === b), rework, now);

  // One number per ticket: stacked PRs finish the ticket at their last merge.
  const lastMerge = new Map<number, number>();
  for (const p of prs) {
    const n = ticketNumber(p.branch);
    if (n !== null && ticketStarts.has(n)) lastMerge.set(n, Math.max(lastMerge.get(n) ?? 0, Date.parse(p.mergedAt)));
  }
  const ticketHours = [...lastMerge].flatMap(([n, merged]) => {
    const h = (merged - Date.parse(ticketStarts.get(n)!)) / H;
    return h >= 0 ? [h] : [];
  });

  const weekly = Array.from({ length: WEEKS }, (_, i): Week => {
    const start = now.getTime() - (WEEKS - i) * WEEK_MS;
    const inWeek = prs.filter((p) => {
      const t = Date.parse(p.mergedAt);
      return t >= start && t < start + WEEK_MS;
    });
    const side = (s: Side): WeekSide => {
      const mine = inWeek.filter((p) => classify(p.branch) === s);
      return { merged: mine.length, medianOpenToMergeH: median(mine.map(openHours)) };
    };
    return { start: new Date(start).toISOString(), factory: side("factory"), before: side("before") };
  });

  return {
    overall: compare(prs, rework, now),
    bySize: { small: bucket("small"), medium: bucket("medium"), large: bucket("large") },
    ticketToMerge: { n: ticketHours.length, medianH: ticketHours.length >= MIN_SAMPLE ? median(ticketHours) : null },
    weekly,
  };
}

/**
 * Start times by ticket number (OPS-N and SLTY-N share numbers), for tickets that started. GitHub tickets
 * (GH-N) are left out until their branches are counted too: their numbers would otherwise pair with the
 * old OPS branch of the same number and give a wrong ticket-to-merge time.
 */
export function ticketStarts(missions: readonly { id: string; startedAt: string | null }[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const m of missions) {
    const n = /^(?:OPS|SLTY)-(\d+)$/.exec(m.id)?.[1];
    if (n && m.startedAt) out.set(Number(n), m.startedAt);
  }
  return out;
}
