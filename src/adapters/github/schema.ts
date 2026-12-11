// Zod schemas for the GitHub REST responses the adapter reads (only the fields used).
import { z } from "zod";
import { ALLOWED_LINK_PREFIX } from "@/src/config/github";

export const pullRequest = z.object({
  number: z.number().int(),
  title: z.string(),
  // Rendered as a link on a card: only an address under our own GitHub account is ever accepted.
  html_url: z.url().refine((u) => u.startsWith(ALLOWED_LINK_PREFIX), "not under the allowed link prefix"),
  draft: z.boolean().optional().default(false),
  created_at: z.iso.datetime(),
  user: z.object({ login: z.string(), type: z.string() }).nullable(),
  head: z.object({ sha: z.string() }),
});
export const pullRequests = z.array(pullRequest);

// CI comes from Actions workflow runs: fine-grained tokens can read these (Actions: read)
// but not check runs.
export const workflowRun = z.object({
  workflow_id: z.number().int(),
  status: z.string(),
  conclusion: z.string().nullable(),
  created_at: z.iso.datetime(),
});
export const workflowRuns = z.object({ workflow_runs: z.array(workflowRun) });

export const commitStatus = z.object({ state: z.string() });
export const combinedStatus = z.object({ statuses: z.array(commitStatus) });

/** GitHub search: only the count is read. */
export const searchCount = z.object({ total_count: z.number().int().nonnegative() });

export type WorkflowRun = z.infer<typeof workflowRun>;
/** What ciState needs from a run. */
export type RunState = Pick<WorkflowRun, "status" | "conclusion">;
export type CommitStatus = z.infer<typeof commitStatus>;

// Merged-PR history (Payoff panel) over GraphQL: one query returns size and files for 100 PRs,
// where REST would need two calls per PR.
const mergedPrNode = z.object({
  number: z.number().int(),
  title: z.string(),
  headRefName: z.string(),
  createdAt: z.iso.datetime(),
  mergedAt: z.iso.datetime(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  /** Null on very large PRs; only the first 100 files are read. */
  files: z.object({ nodes: z.array(z.object({ path: z.string() })) }).nullable(),
});
export const mergedPage = z.object({
  data: z.object({
    repository: z.object({
      pullRequests: z.object({
        pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
        nodes: z.array(mergedPrNode),
      }),
    }),
  }),
});
/** GraphQL answers 200 with an errors array; only the type is read (messages can echo input). */
export const graphqlErrors = z.object({ errors: z.array(z.object({ type: z.string().optional() })).min(1) });
