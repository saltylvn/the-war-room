// Zod schemas for the Linear GraphQL responses the adapter reads. Anything that
// doesn't match is rejected as invalid_response, never passed to the page.
import { z } from "zod";

const named = z.object({ name: z.string() });

export const issueNode = z.object({
  identifier: z.string(),
  title: z.string(),
  url: z.url(),
  updatedAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  state: z.object({ name: z.string(), type: z.string() }),
  project: z.object({ name: z.string(), url: z.url() }).nullable(),
  assignee: named.nullable(),
  labels: z.object({
    nodes: z.array(z.object({ name: z.string(), parent: named.nullable() })),
  }),
});

export const commentNode = z.object({
  body: z.string(),
  createdAt: z.iso.datetime(),
  user: named.nullable(),
  issue: z.object({ identifier: z.string() }).nullable(),
});

export const dashboardResponse = z.object({
  data: z.object({
    issues: z.object({
      pageInfo: z.object({ hasNextPage: z.boolean() }),
      nodes: z.array(issueNode),
    }),
    comments: z.object({ nodes: z.array(commentNode) }),
  }),
});

/** The settings doc: only its markdown is read (content is null for an empty doc). */
export const documentResponse = z.object({
  data: z.object({ document: z.object({ content: z.string().nullable() }) }),
});

export const errorResponse = z.object({
  errors: z
    .array(
      z.object({
        message: z.string().optional(),
        extensions: z.object({ code: z.string().optional() }).loose().optional(),
      }),
    )
    .min(1),
});
