// Zod schemas for the GitHub REST responses the adapter reads (only the fields used).
import { z } from "zod";

export const pullRequest = z.object({
  number: z.number().int(),
  title: z.string(),
  html_url: z.url(),
  draft: z.boolean().optional().default(false),
  user: z.object({ login: z.string(), type: z.string() }).nullable(),
  head: z.object({ sha: z.string() }),
});
export const pullRequests = z.array(pullRequest);

export const checkRun = z.object({
  status: z.string(),
  conclusion: z.string().nullable(),
});
export const checkRuns = z.object({ check_runs: z.array(checkRun) });

export const commitStatus = z.object({ state: z.string() });
export const combinedStatus = z.object({ statuses: z.array(commitStatus) });

export type CheckRun = z.infer<typeof checkRun>;
export type CommitStatus = z.infer<typeof commitStatus>;
