// The War Room's model: the plain types the adapters return and the domain and components consume.
// They live in the domain so dependencies point inward: adapters map their Zod-parsed responses
// onto these types (and re-export them for the loader); the domain never imports an adapter.

/** A ticket of the Factory's work queue: an open issue, or one closed inside the Done window. */
export interface Mission {
  id: string;
  title: string;
  state: { name: string; type: string };
  project: string | null;
  /** The project's repo page on GitHub, when the ticket has a project. */
  projectUrl: string | null;
  labels: string[];
  /** Who holds the ticket: the signer of its newest signed comment (e.g. "Breacher"), if any. A claim, not proof. */
  agent: string | null;
  assignee: string | null;
  updatedAt: string;
  /** When work started (the earliest `state:in-progress` label event); null if never. */
  startedAt: string | null;
  url: string;
  /**
   * Why a held (Needs Commander) ticket is held: the reason slug from its newest `Suggested reason:`
   * line, or `unexplained`. Null when the ticket is not held. Always set, so a builder cannot forget it.
   */
  holdReason: string | null;
}

/** A recent signed comment line on a ticket, or one of Sentinel's review rounds on its pull request. */
export interface ActivityItem {
  issue: string | null;
  /** The name the line was signed with ("Breacher"), or "Sentinel (unverified)" for a review not from the Sentinel App. */
  author: string;
  excerpt: string;
  createdAt: string;
  /**
   * Review rounds only: true when the Sentinel App's own account posted it. A comment line never
   * carries the flag (anyone can type a signature), so the loop counts a round only when it is true.
   */
  verified?: boolean;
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
 * Every ticket on the board and the recent comment activity. The panels read only this shape, so the
 * ticket source can change (one adapter behind the loader) without them noticing.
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
