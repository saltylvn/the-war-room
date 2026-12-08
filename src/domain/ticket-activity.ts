// Ticket activity: plain result types for the last 37 days of OPS tickets (state moves and signed
// comment lines), read by src/adapters/linear/ticket-activity.ts. The domain owns these types
// (OPS-107 direction): the adapter depends on them, never the reverse. Interpreting them (who
// intervened, and why) is Attention 3 (OPS-133).

/** How far back the activity reaches. */
export const ACTIVITY_WINDOW_DAYS = 37;

/** The signatures that mark a comment as the Factory's own line (agent-comms.md). */
export const SIGNERS = ["Breacher", "Sentinel", "Planner", "Recon", "Overwatch", "Commander"] as const;
export type Signer = (typeof SIGNERS)[number];

/** One state move from the ticket's Linear history. `url` is the ticket's (history entries have none). */
export interface StateTransition {
  at: string;
  from: string | null;
  to: string | null;
  /** Linear's bot actor name, when an integration made the move; agents acting as the Commander show null. */
  botActor: string | null;
  url: string;
}

/**
 * A comment reduced at the adapter: a signed one keeps its first line (≤ 200 chars) and the slug from a
 * `Suggested reason: <slug>` line; an unsigned one keeps only when and where, never its text.
 */
export type ActivityComment =
  | { signed: true; at: string; url: string; signer: Signer; firstLine: string; suggestedReason: string | null }
  | { signed: false; at: string; url: string };

export interface TicketActivity {
  id: string;
  url: string;
  project: string | null;
  createdAt: string;
  transitions: StateTransition[];
  comments: ActivityComment[];
  /** The ticket had more history or comments than one page (50 each): the lists are cut. */
  truncated: boolean;
}

export interface TicketActivityLog {
  /** Lower bound of the window (tickets updated since then). */
  since: string;
  tickets: TicketActivity[];
  /** More tickets than the page cap: the list is cut, never silently. */
  truncated: boolean;
}
