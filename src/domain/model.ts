// The War Room's model: the plain types the adapters return and the domain and components consume.
// They live in the domain so dependencies point inward: adapters map their Zod-parsed responses
// onto these types (and re-export them for the loader); the domain never imports an adapter.

/** A Linear ticket in the OPS team. */
export interface Mission {
  id: string;
  title: string;
  state: { name: string; type: string };
  project: string | null;
  /** The project's Linear page, when the ticket has a project. */
  projectUrl: string | null;
  labels: string[];
  /** The Agent-group label (e.g. "Breacher"), if any. */
  agent: string | null;
  assignee: string | null;
  updatedAt: string;
  /** When work started (Linear moves it on entering a started state); null if never. */
  startedAt: string | null;
  url: string;
  /**
   * Why a held (Needs Commander) ticket is held: the reason slug from its newest `Suggested reason:`
   * line, or `unexplained`. Null (or absent, for builders that predate it) when the ticket is not held.
   */
  holdReason?: string | null;
}

/** A recent Linear comment on an OPS ticket. */
export interface ActivityItem {
  issue: string | null;
  /** Comment author; "Integration" when Linear has no user (bots, GitHub sync). */
  author: string;
  excerpt: string;
  createdAt: string;
}

/** A pull request's CI result, from its latest workflow runs and commit statuses. */
export type CiState = "pass" | "FAIL" | "pending" | "none";

/** An open pull request in a watched repo. */
export interface PullRequestSummary {
  repo: string;
  number: number;
  title: string;
  url: string;
  draft: boolean;
  /** Opened by Dependabot, Renovate or another bot account. */
  bot: boolean;
  ci: CiState;
  /** When the PR was opened (ISO), for its age. */
  createdAt: string;
}

/** One watched repo's open pull requests, or why they can't be read. */
export type RepoPullRequests =
  | { repo: string; status: "ok"; pullRequests: PullRequestSummary[] }
  | { repo: string; status: "unavailable"; reason: string };

/**
 * Every ticket on the board and the recent comment activity: the same shape the Linear dashboard
 * returns today, so the ticket source can change without the panels noticing.
 */
export interface TicketBoard {
  missions: Mission[];
  activity: ActivityItem[];
  /** True when the tracker has more tickets than the read covered: shown, not hidden. */
  truncated: boolean;
}

/**
 * The Factory's kill switch as last reported to the queue. `{ on: null }` means unknown (no report,
 * or it could not be read) and is never to be shown as off.
 */
export type KillSwitch =
  | {
      on: boolean;
      /** Why it was thrown, when the report says. */
      reason: string | null;
      /** When it was thrown (ISO), when the report says. */
      since: string | null;
      /** When this state was reported (ISO): "last reported <time>". */
      reportedAt: string | null;
    }
  | { on: null };

export const KILL_SWITCH_UNKNOWN: KillSwitch = { on: null };

/** Three-way reading of a kill switch; unknown is its own state, never off. */
export function killSwitchState(k: KillSwitch): "on" | "off" | "unknown" {
  if (k.on === null) return "unknown";
  return k.on ? "on" : "off";
}
