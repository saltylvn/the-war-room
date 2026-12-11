// Zod schemas for the two GraphQL answers the board adapter reads (board.ts). Every object inside
// `data` is exactly the query's selection, so it is strict: a field we didn't ask for is a shape
// error. A GraphQL list may hold null items; they are dropped here, so the adapter never sees one.
// A shape error names the path, never the values (GitHubHttp does that), so none of this text leaks.
import { z } from "zod";
import { ALLOWED_LINK_PREFIX } from "@/src/config/github";

/** A link the page may render: an API `url` field under the allowed prefix, never built from text. */
const link = z.url().refine((u) => u.startsWith(ALLOWED_LINK_PREFIX), "not under the allowed link prefix");
const time = z.iso.datetime();
/** A connection's nodes: nullable in GraphQL, so null items are dropped. */
const nodes = <T extends z.ZodType>(item: T) => z.array(item.nullable()).transform((list) => list.filter((n): n is z.output<T> => n !== null));
const more = z.object({ hasNextPage: z.boolean() }).strict();

// ---------------------------------------------------------------- WarRoomBoard

const comment = z.object({ body: z.string(), createdAt: time, url: link, author: z.object({ login: z.string() }).strict().nullable() }).strict();
const labeledEvent = z.object({ createdAt: time, label: z.object({ name: z.string() }).strict() }).strict();

export const issueNode = z
  .object({
    number: z.number().int().positive(),
    title: z.string(),
    url: link,
    updatedAt: time,
    closedAt: time.nullable(),
    /** COMPLETED, NOT_PLANNED, DUPLICATE or REOPENED today; a string so a new reason cannot break the board. */
    stateReason: z.string().nullable(),
    labels: z.object({ pageInfo: more, nodes: nodes(z.object({ name: z.string() }).strict()) }).strict(),
    comments: z.object({ nodes: nodes(comment) }).strict(),
    timelineItems: z.object({ nodes: nodes(labeledEvent) }).strict(),
  })
  .strict();

/** An issue as GitHub sends it (the test builders write this shape). */
export type IssueNode = z.input<typeof issueNode>;
/** An issue after parsing: null list items dropped. */
export type ParsedIssue = z.output<typeof issueNode>;

export const boardData = z
  .object({
    repository: z
      .object({
        open: z.object({ pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }).strict(), nodes: nodes(issueNode) }).strict(),
        /** Only on the first page: later pages ask without it. */
        closed: z.object({ pageInfo: more, nodes: nodes(issueNode) }).strict().optional(),
      })
      .strict(),
  })
  .strict();
export type BoardData = z.output<typeof boardData>;

// ---------------------------------------------------------------- WarRoomReviews

const review = z
  .object({
    /** Null for a deleted account. `__typename` tells a Bot from a User of the same name. */
    author: z.object({ __typename: z.string(), login: z.string() }).strict().nullable(),
    body: z.string(),
    /** Null while a review is still pending (a draft). */
    submittedAt: time.nullable(),
    url: link,
  })
  .strict();

const pullRequest = z.object({ __typename: z.literal("PullRequest"), number: z.number().int().positive(), body: z.string(), reviews: z.object({ nodes: nodes(review) }).strict() }).strict();
/** Anything else the search could return; only its type is read. */
const otherHit = z.object({ __typename: z.string() }).strict();

export const reviewsData = z
  .object({
    search: z.object({ issueCount: z.number().int().nonnegative(), nodes: nodes(z.union([pullRequest, otherHit])) }).strict(),
  })
  .strict();
export type ReviewsData = z.output<typeof reviewsData>;
