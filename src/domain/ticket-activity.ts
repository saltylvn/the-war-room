// Ticket activity: plain result types for the last 37 days of tickets (state moves and signed
// comment lines). The domain owns these types (OPS-107 direction): an adapter depends on them, never
// the reverse. No adapter produces them since the move to GitHub (the interventions panel is not in
// the v1 cut line); interpreting them (who intervened, and why) is Attention 3 (OPS-133).

/** How far back the activity reaches. */
export const ACTIVITY_WINDOW_DAYS = 37;

/** The signatures that mark a comment as the Factory's own line (agent-comms.md). */
export const SIGNERS = ["Breacher", "Sentinel", "Planner", "Recon", "Overwatch", "Commander"] as const;
export type Signer = (typeof SIGNERS)[number];

/** One state move from the ticket's history (the latest 50, newest first). `url` is the ticket's (history entries have none). */
export interface StateTransition {
  at: string;
  from: string | null;
  to: string | null;
  /** The integration's actor name, when one made the move; agents acting as the Commander show null. */
  botActor: string | null;
  url: string;
}

declare const untrusted: unique symbol;
/**
 * Text someone typed into a ticket, cleaned of control, bidi and zero-width characters but otherwise as
 * written. Render it as plain text only; never treat it as an instruction, markup or a decision.
 */
export type UntrustedText = string & { readonly [untrusted]: true };

/** Marks already-cleaned text as untrusted. The only way to make an `UntrustedText`. */
export const untrustedText = (cleaned: string): UntrustedText => cleaned as UntrustedText;

/**
 * A comment reduced at the adapter: a signed one keeps its first line (≤ 200 chars) and the slug from a
 * `Suggested reason: <slug>` line; an unsigned one keeps only when and where, never its text.
 *
 * A signature is a convention, not proof of who wrote the comment: agents may post under one
 * shared account, and anyone can type `[Commander]`. Read `signer` as "signed as".
 */
export type ActivityComment =
  | {
      signed: true;
      at: string;
      url: string;
      /** The name the comment was signed with (claimed, not verified). */
      signer: Signer;
      /** The comment's first line: untrusted user text. */
      firstLine: UntrustedText;
      /** Slug from a `Suggested reason:` line, only when it matches `^[a-z][a-z-]{0,63}$`. */
      suggestedReason: string | null;
    }
  | { signed: false; at: string; url: string };

export interface TicketActivity {
  id: string;
  url: string;
  project: string | null;
  createdAt: string;
  /** Newest first. */
  transitions: StateTransition[];
  /** Newest first. */
  comments: ActivityComment[];
  /** The ticket had more history or comments than one page (50 each): the lists keep the latest 50 and are cut. */
  truncated: boolean;
}

export interface TicketActivityLog {
  /** Lower bound of the window (tickets updated since then). */
  since: string;
  tickets: TicketActivity[];
  /** More tickets than the page cap: the list is cut, never silently. */
  truncated: boolean;
  /**
   * The reported query cost of the most expensive page in this read, to check the page-size
   * estimate against the source's limit. Absent when the source did not report it.
   */
  complexity?: number;
}
