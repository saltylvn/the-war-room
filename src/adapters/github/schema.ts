// Zod schemas for the GitHub REST responses the adapter reads (only the fields used).
import { z } from "zod";

export const pullRequest = z.object({
  number: z.number().int(),
  title: z.string(),
  html_url: z.url(),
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
