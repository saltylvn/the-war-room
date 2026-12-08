// Interventions (Attention 3, OPS-133): every time the Commander was needed, derived from ticket
// activity (Linear) and merged Factory PRs (GitHub), each with a trigger, a reason, how the reason
// was decided, and a source URL. Design doc "Accountability…" 3.1. Pure: no I/O, `now` passed in.
//
// Rules first, never a model: every classification below is a state name, an anchored regex or a
// vocabulary lookup. Comment text is untrusted (`UntrustedText`): only a slug from the fixed list
// below ever leaves this file, never the text itself. A signature is a convention, not proof of who
// wrote a line (every agent posts as the Commander's account), so a `[Commander] Reason:` line is read
// as "signed as the Commander" and only ever picks one of six slugs.
import { ticketNumber } from "./payoff";
import type { ActivityComment, StateTransition, TicketActivity } from "./ticket-activity";

/**
 * The six intervention reasons. Mirrors `~/Builder/playbook/patterns/accountability.md` (OPS-130):
 * change both together, and changing the list is a Commander decision.
 */
export const INTERVENTION_REASONS = [
  "missing-context",
  "stale-context",
  "ambiguous-scope",
  "failed-verification",
  "product-judgment",
  "deliberate-approval",
] as const;
export type InterventionReason = (typeof INTERVENTION_REASONS)[number];
/** `unexplained` is assigned only by the system (no reason found); it is a signal in itself. */
export type ReasonOrUnexplained = InterventionReason | "unexplained";
/**
 * Where the reason came from. `commander` (a `[Commander] Reason:` line) and `suggested` (an agent's
 * escalation line) are signed as, not verified: every agent posts under the Commander's one Linear
 * account, so the UI must label them "signed as", never as proven (see `Intervention.reasonVerified`).
 */
export type ReasonFrom = "commander" | "suggested" | "default" | "none";

export type InterventionTrigger =
  | "needs-commander" // ticket enters Needs Commander
  | "approved" // Backlog → Todo, not an Express auto-approval
  | "pr-merged" // a Factory PR merged by someone other than the agent
  | "non-agent-commit" // commit(s) on a Factory PR not made by the agent App
  | "unsigned-comment" // an unsigned comment outside a Needs Commander stay
  | "reopened"; // Done → any other state

export interface Intervention {
  /** Linear identifier, e.g. OPS-133. */
  ticket: string;
  at: string;
  trigger: InterventionTrigger;
  reason: ReasonOrUnexplained;
  reasonFrom: ReasonFrom;
  sourceUrl: string;
  /** A merge counted because who merged is not known yet (OPS-132), not because it is known to be the Commander's. */
  mergedByUnknown: boolean;
  /** A commit counted as non-agent because its author is unknown, not because it is known to be a person's. */
  authorUnknown: boolean;
  /** The PR's commits were not read (`commits: null`): there may be non-agent commits this list cannot show. */
  commitsUnknown: boolean;
  /**
   * The ticket's Linear history or comments were cut (more than one page): a cut Express, escalation or
   * reason line may be missing, so the trigger and reason are best effort ("history incomplete").
   */
  historyTruncated: boolean;
  /** Always false for now: signatures are a convention, not authentication (see `ReasonFrom`). */
  reasonVerified: false;
}

export interface InterventionLog {
  /** Oldest first; same-time events in a fixed order (ticket, trigger, source). */
  items: Intervention[];
  /** Tickets whose history or comments were cut: their events carry `historyTruncated`. */
  truncatedTickets: string[];
  /** Factory PRs (`repo#number`) whose commits were not read: non-agent commits there are unknown, not zero. */
  prsWithUnreadCommits: string[];
}

/** One commit on a Factory PR. `byAgent`: true = the agent App; false = anyone else; null = author unknown. */
export interface FactoryPrCommit {
  at: string;
  url: string;
  byAgent: boolean | null;
}

/**
 * The GitHub side, as narrow as this domain needs. OPS-132 (who merged and who committed on Factory
 * PRs) is the intended source; until then callers pass `mergedByAgent: null` and `commits: null`.
 * OPS-132: take commit times from the committer or push date, not the author date (authors can rewrite it).
 */
export interface MergedFactoryPr {
  repo: string;
  number: number;
  url: string;
  /** Head branch: Factory PRs are saltylvn/ops-N-…; any other branch is ignored. */
  branch: string;
  mergedAt: string;
  /** true = the agent (auto-merge, not an intervention); false = a person; null = unknown (counted, flagged). */
  mergedByAgent: boolean | null;
  /** null = not read (shown as "commits unknown", never as zero non-agent commits). */
  commits: FactoryPrCommit[] | null;
}

export interface InterventionsInput {
  activity: readonly TicketActivity[];
  merged: readonly MergedFactoryPr[];
  now: Date;
}

const MIN = 60_000;
/** An Express auto-approval line this close to Backlog → Todo marks it as the system's, not the Commander's. */
const EXPRESS_WINDOW_MS = 5 * MIN;
/** The escalation comment is posted next to the move into Needs Commander (before or after). */
const ESCALATION_WINDOW_MS = 15 * MIN;
/** Non-agent commits on one PR within this span of the first are one event. */
const COMMIT_GROUP_MS = 15 * MIN;
/** A reason applies only within this long after its event (inclusive). */
const REASON_WINDOW_MS = 7 * 24 * 60 * MIN;

const NEEDS_COMMANDER = "Needs Commander";
const EXPRESS_LINE = /^\[Overwatch\] Auto-approved \(Express\)/;
const ESCALATION_LINE = /^\[(Breacher|Sentinel|Planner|Recon|Overwatch)\] Needs Commander\b/;
// Anchored at the start of the first line; the slug is the whole word, so a longer one never shortens to fit.
const REASON_LINE = /^\[Commander\] Reason: ([a-z][a-z-]*)(?![a-z-])/;

const isReason = (s: string | null): s is InterventionReason => s !== null && (INTERVENTION_REASONS as readonly string[]).includes(s);
const ms = (iso: string) => Date.parse(iso);
const byTime = <T extends { at: string }>(a: T, b: T) => ms(a.at) - ms(b.at);
const TRIGGER_ORDER: readonly InterventionTrigger[] = ["needs-commander", "approved", "pr-merged", "non-agent-commit", "unsigned-comment", "reopened"];
/** Time, then ticket, trigger and source: same-time events always come out in the same order. */
const byEvent = (a: RawEvent, b: RawEvent) =>
  byTime(a, b) ||
  a.ticket.localeCompare(b.ticket) ||
  TRIGGER_ORDER.indexOf(a.trigger) - TRIGGER_ORDER.indexOf(b.trigger) ||
  a.sourceUrl.localeCompare(b.sourceUrl);
/** The first row per key: an adapter page overlap or a repeated row never doubles an event. */
function firstPer<T>(xs: readonly T[], key: (x: T) => string): T[] {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
const prKey = (pr: MergedFactoryPr) => `${pr.repo}#${pr.number}`;

/** An event before its reason is resolved. */
interface RawEvent {
  ticket: string;
  at: string;
  trigger: InterventionTrigger;
  sourceUrl: string;
  suggested: string | null;
  fallback: InterventionReason | null;
  mergedByUnknown: boolean;
  authorUnknown: boolean;
  commitsUnknown: boolean;
}

const raw = (e: Pick<RawEvent, "ticket" | "at" | "trigger" | "sourceUrl"> & Partial<RawEvent>): RawEvent => ({
  suggested: null,
  fallback: null,
  mergedByUnknown: false,
  authorUnknown: false,
  commitsUnknown: false,
  ...e,
});

/** The Needs Commander stays [enter, leave) of a ticket; an open stay lasts forever. The state before the oldest kept move is its `from`. */
function needsCommanderStays(moves: StateTransition[]): Array<[number, number]> {
  const stays: Array<[number, number]> = [];
  let open: number | null = moves[0]?.from === NEEDS_COMMANDER ? Number.NEGATIVE_INFINITY : null;
  for (const m of moves) {
    if (m.to === NEEDS_COMMANDER && open === null) open = ms(m.at);
    else if (m.to !== NEEDS_COMMANDER && open !== null) {
      stays.push([open, ms(m.at)]);
      open = null;
    }
  }
  if (open !== null) stays.push([open, Number.POSITIVE_INFINITY]);
  return stays;
}

function linearEvents(tk: TicketActivity): RawEvent[] {
  const moves = [...tk.transitions].sort(byTime);
  const comments = [...tk.comments].sort(byTime);
  const signedNear = (at: string, windowMs: number, line: RegExp) =>
    comments.find((c): c is Extract<ActivityComment, { signed: true }> => c.signed && Math.abs(ms(c.at) - ms(at)) <= windowMs && line.test(c.firstLine));
  const events: RawEvent[] = [];

  for (const m of moves) {
    if (m.to === NEEDS_COMMANDER && m.from !== NEEDS_COMMANDER) {
      const esc = signedNear(m.at, ESCALATION_WINDOW_MS, ESCALATION_LINE);
      events.push(raw({ ticket: tk.id, at: m.at, trigger: "needs-commander", sourceUrl: esc?.url ?? m.url, suggested: esc?.suggestedReason ?? null }));
    } else if (m.from === "Backlog" && m.to === "Todo") {
      if (signedNear(m.at, EXPRESS_WINDOW_MS, EXPRESS_LINE)?.signer !== "Overwatch")
        events.push(raw({ ticket: tk.id, at: m.at, trigger: "approved", sourceUrl: m.url, fallback: "deliberate-approval" }));
    } else if (m.from === "Done" && m.to !== "Done") {
      events.push(raw({ ticket: tk.id, at: m.at, trigger: "reopened", sourceUrl: m.url }));
    }
  }

  const stays = needsCommanderStays(moves);
  for (const c of comments) {
    if (c.signed) continue;
    const t = ms(c.at);
    if (stays.some(([from, to]) => t >= from && t < to)) continue;
    events.push(raw({ ticket: tk.id, at: c.at, trigger: "unsigned-comment", sourceUrl: c.url }));
  }
  return events;
}

function githubEvents(pr: MergedFactoryPr): RawEvent[] {
  const n = ticketNumber(pr.branch);
  if (n === null) return [];
  const ticket = `OPS-${n}`;
  const events: RawEvent[] = [];
  if (pr.mergedByAgent !== true) {
    events.push(raw({ ticket, at: pr.mergedAt, trigger: "pr-merged", sourceUrl: pr.url, fallback: "deliberate-approval", mergedByUnknown: pr.mergedByAgent === null, commitsUnknown: pr.commits === null }));
  }
  let group: { start: number; event: RawEvent } | null = null;
  for (const c of (pr.commits ?? []).filter((x) => x.byAgent !== true).sort(byTime)) {
    if (group && ms(c.at) - group.start <= COMMIT_GROUP_MS) {
      if (c.byAgent === null) group.event.authorUnknown = true;
      continue;
    }
    const event = raw({ ticket, at: c.at, trigger: "non-agent-commit", sourceUrl: c.url, authorUnknown: c.byAgent === null });
    group = { start: ms(c.at), event };
    events.push(event);
  }
  return events;
}

/**
 * The first valid `[Commander] Reason:` slug on the ticket at or after `from`, at most 7 days later
 * (inclusive), before `next` (the ticket's next event) and not after `now`. Unknown slugs are skipped, never mapped.
 */
function commanderReason(comments: readonly ActivityComment[], from: number, next: number, now: number): InterventionReason | null {
  for (const c of [...comments].sort(byTime)) {
    const t = ms(c.at);
    if (!c.signed || c.signer !== "Commander" || t < from || t > from + REASON_WINDOW_MS || t >= next || t > now) continue;
    const slug = REASON_LINE.exec(c.firstLine)?.[1] ?? null;
    if (isReason(slug)) return slug;
  }
  return null;
}

/**
 * Every Commander intervention in the activity and merged PRs, oldest first. Events after `now` are
 * ignored. Repeated tickets (by id) and PRs (by repo#number) count once (first row wins).
 */
export function interventions({ activity, merged, now }: InterventionsInput): InterventionLog {
  const nowMs = now.getTime();
  const tickets = firstPer(activity, (tk) => tk.id);
  const prs = firstPer(merged, prKey);
  const all = [...tickets.flatMap(linearEvents), ...prs.flatMap(githubEvents)].filter((e) => ms(e.at) <= nowMs).sort(byEvent);
  const commentsOf = new Map(tickets.map((tk) => [tk.id, tk.comments]));
  const truncated = new Set(tickets.filter((tk) => tk.truncated).map((tk) => tk.id));

  const items = all.map((e, i): Intervention => {
    const next = all.slice(i + 1).find((x) => x.ticket === e.ticket);
    const commander = commanderReason(commentsOf.get(e.ticket) ?? [], ms(e.at), next ? ms(next.at) : Number.POSITIVE_INFINITY, nowMs);
    const [reason, reasonFrom]: [ReasonOrUnexplained, ReasonFrom] = commander
      ? [commander, "commander"]
      : isReason(e.suggested)
        ? [e.suggested, "suggested"]
        : e.fallback
          ? [e.fallback, "default"]
          : ["unexplained", "none"];
    return {
      ticket: e.ticket,
      at: e.at,
      trigger: e.trigger,
      reason,
      reasonFrom,
      sourceUrl: e.sourceUrl,
      mergedByUnknown: e.mergedByUnknown,
      authorUnknown: e.authorUnknown,
      commitsUnknown: e.commitsUnknown,
      historyTruncated: truncated.has(e.ticket),
      reasonVerified: false,
    };
  });
  return {
    items,
    truncatedTickets: [...truncated].sort(),
    prsWithUnreadCommits: prs.filter((pr) => pr.commits === null && ticketNumber(pr.branch) !== null).map(prKey),
  };
}
