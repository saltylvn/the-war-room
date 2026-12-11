// Fixture builders for the interventions domain tests (OPS-133). Plain data shaped like the ticket
// activity adapter's output and like the GitHub-side input OPS-132 will supply.
import type { FactoryPrCommit, MergedFactoryPr } from "@/src/domain/interventions";
import { type ActivityComment, type Signer, type StateTransition, type TicketActivity, untrustedText } from "@/src/domain/ticket-activity";

export const NOW = new Date("2026-12-08T12:00:00.000Z");
const MIN = 60_000;
/** An ISO time `m` minutes after a fixed base (2026-12-01T09:00Z), so tests read as a timeline. */
export const t = (m: number) => new Date(Date.parse("2026-12-01T09:00:00.000Z") + m * MIN).toISOString();

export const ticketUrl = (id: string) => `https://github.com/saltylvn/the-factory/issues/${id.replace(/^\D+/, "")}`;

export const move = (id: string, at: string, from: string | null, to: string | null): StateTransition => ({
  at,
  from,
  to,
  botActor: null,
  url: ticketUrl(id),
});

let seq = 0;
export function signed(signer: Signer, firstLine: string, at: string, suggestedReason: string | null = null): ActivityComment {
  seq += 1;
  return { signed: true, at, url: `${ticketUrl("x")}#comment-${seq}`, signer, firstLine: untrustedText(firstLine), suggestedReason };
}

export function unsigned(at: string, url = `${ticketUrl("x")}#comment-u${at}`): ActivityComment {
  return { signed: false, at, url };
}

/** A ticket; lists are given oldest first for readability and stored newest first, as the adapter does. */
export function ticket(id: string, transitions: StateTransition[], comments: ActivityComment[] = []): TicketActivity {
  const newestFirst = <T extends { at: string }>(xs: T[]) => [...xs].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return {
    id,
    url: ticketUrl(id),
    project: "War Room",
    createdAt: t(-60),
    transitions: newestFirst(transitions),
    comments: newestFirst(comments),
    truncated: false,
  };
}

export const commit = (at: string, byAgent: boolean | null, sha = at.replace(/\D/g, "")): FactoryPrCommit => ({
  at,
  url: `https://github.com/saltylvn/the-war-room/commit/${sha}`,
  byAgent,
});

export function mergedPr(n: number, ticketN: number, mergedAt: string, over: Partial<MergedFactoryPr> = {}): MergedFactoryPr {
  return {
    repo: "saltylvn/the-war-room",
    number: n,
    url: `https://github.com/saltylvn/the-war-room/pull/${n}`,
    branch: `saltylvn/ops-${ticketN}-some-feature`,
    mergedAt,
    mergedByAgent: false,
    commits: [],
    ...over,
  };
}
