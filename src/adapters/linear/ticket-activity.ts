// Ticket activity reader (read-only): every OPS ticket updated in the last 37 days, with its state
// moves and its comments reduced to signed first lines. Its own small query, separate from the
// dashboard's. Privacy is the point: an unsigned comment's text never leaves this file.
// Server-only: the key never reaches the browser or a log.
import "server-only";
import {
  ACTIVITY_WINDOW_DAYS,
  SIGNERS,
  type ActivityComment,
  type Signer,
  type TicketActivity,
  type TicketActivityLog,
} from "@/src/domain/ticket-activity";
import { linearRequest, validated } from "./graphql";
import { LinearError } from "./linear-adapter";
import { type ActivityCommentNode, ticketActivityResponse } from "./ticket-activity.schema";

/** The Linear team's ID (OPS). Never its key: keys get renamed, the ID never changes. */
const TEAM = "1efec575-6135-407b-8d49-464ddfd09230";
const DAY_MS = 86_400_000;
const FIRST_LINE_MAX = 200;

/**
 * Tickets per page. Linear rejects any query over 10,000 complexity points (0.1 per field, 1 per object,
 * connections multiply their children). One ticket with 50 history entries and 50 comments is about
 * 290 points, so 50 tickets a page would be about 14,500; 25 is about 7,250.
 */
export const PAGE_SIZE = 25;
/** Pages followed before the result is flagged truncated: 300 tickets, as in OPS-131. */
export const MAX_PAGES = 12;

const QUERY = /* GraphQL */ `
  query WarRoomTicketActivity($team: ID!, $since: DateTimeOrDuration!, $first: Int!, $after: String) {
    issues(first: $first, after: $after, orderBy: updatedAt, filter: { team: { id: { eq: $team } }, updatedAt: { gte: $since } }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        identifier url createdAt
        project { name }
        history(first: 50) {
          pageInfo { hasNextPage }
          nodes { createdAt fromState { name } toState { name } botActor { name } }
        }
        comments(first: 50) {
          pageInfo { hasNextPage }
          nodes { createdAt url body }
        }
      }
    }
  }
`;

// Anchored at the very start of the body: a quoted or indented signature never counts.
const SIGNED = new RegExp(`^\\[(${SIGNERS.join("|")})\\]`);
const REASON = /^Suggested reason: ([a-z][a-z0-9-]*)$/;
const CONTROL = /[\u0000-\u001f\u007f]/g;

/** A comment as the War Room may keep it: signed → first line and reason slug; unsigned → when and where only. */
export function reduceComment({ createdAt: at, url, body }: ActivityCommentNode): ActivityComment {
  const signer = SIGNED.exec(body)?.[1] as Signer | undefined;
  if (!signer) return { signed: false, at, url };
  const lines = body.split(/\r?\n/);
  const firstLine = (lines[0] ?? "").replace(CONTROL, "").slice(0, FIRST_LINE_MAX);
  const reason = lines.slice(1).map((l) => REASON.exec(l.trim())?.[1]).find((s) => s !== undefined) ?? null;
  return { signed: true, at, url, signer, firstLine, suggestedReason: reason };
}

export interface TicketActivityOptions {
  /** Defaults to LINEAR_API_KEY. */
  apiKey?: string;
  /** Injected in tests. */
  fetch?: typeof fetch;
  now?: Date;
}

export async function fetchTicketActivity({
  apiKey = process.env.LINEAR_API_KEY ?? "",
  fetch: fetchFn = fetch,
  now = new Date(),
}: TicketActivityOptions = {}): Promise<TicketActivityLog> {
  if (!apiKey) throw new LinearError("auth", "LINEAR_API_KEY is not set");
  const since = new Date(now.getTime() - ACTIVITY_WINDOW_DAYS * DAY_MS).toISOString();

  const tickets: TicketActivity[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await linearRequest(fetchFn, apiKey, QUERY, { team: TEAM, since, first: PAGE_SIZE, after });
    const { pageInfo, nodes } = validated(ticketActivityResponse, body).data.issues;
    for (const n of nodes) {
      tickets.push({
        id: n.identifier,
        url: n.url,
        project: n.project?.name ?? null,
        createdAt: n.createdAt,
        transitions: n.history.nodes
          .filter((h) => h.fromState !== null || h.toState !== null)
          .map((h) => ({ at: h.createdAt, from: h.fromState?.name ?? null, to: h.toState?.name ?? null, botActor: h.botActor?.name ?? null, url: n.url })),
        comments: n.comments.nodes.map(reduceComment),
        truncated: n.history.pageInfo.hasNextPage || n.comments.pageInfo.hasNextPage,
      });
    }
    if (!pageInfo.hasNextPage) return { since, tickets, truncated: false };
    if (pageInfo.endCursor === null) throw new LinearError("invalid_response", "unexpected response shape at data.issues.pageInfo.endCursor");
    after = pageInfo.endCursor;
  }
  return { since, tickets, truncated: true };
}
