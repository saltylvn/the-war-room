// Zod schema for the ticket activity query's response (ticket-activity.ts). Every object inside
// `data` is exactly the query's selection, so it is strict: a field we didn't ask for is a shape error.
import { z } from "zod";

const named = z.object({ name: z.string() }).strict();
const more = z.object({ hasNextPage: z.boolean() }).strict();

const historyNode = z
  .object({
    createdAt: z.iso.datetime(),
    fromState: named.nullable(),
    toState: named.nullable(),
    // Linear's ActorBot.name is nullable.
    botActor: z.object({ name: z.string().nullable() }).strict().nullable(),
  })
  .strict();

const commentNode = z.object({ createdAt: z.iso.datetime(), url: z.url(), body: z.string() }).strict();

const issueNode = z
  .object({
    identifier: z.string(),
    url: z.url(),
    createdAt: z.iso.datetime(),
    project: named.nullable(),
    history: z.object({ pageInfo: more, nodes: z.array(historyNode) }).strict(),
    comments: z.object({ pageInfo: more, nodes: z.array(commentNode) }).strict(),
  })
  .strict();

export type ActivityCommentNode = z.infer<typeof commentNode>;

export const ticketActivityResponse = z.object({
  data: z
    .object({
      issues: z
        .object({
          pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }).strict(),
          nodes: z.array(issueNode),
        })
        .strict(),
    })
    .strict(),
});
