// Zod schemas for the two GitHub REST documents the Factory-files readers use (only the fields read).
import { z } from "zod";

/**
 * One comment of GET /repos/{o}/{r}/issues/{n}/comments. A missing or null body reads as empty text; a
 * missing or null `user` (a deleted account) reads as no author. `author` is the login, untrusted text:
 * it is only ever compared for equality.
 */
export const issueComment = z
  .object({
    id: z.number().int(),
    body: z.string().nullish().transform((body) => body ?? ""),
    created_at: z.iso.datetime(),
    user: z.object({ login: z.string() }).nullish(),
  })
  .transform(({ user, ...comment }) => ({ ...comment, author: user?.login ?? null }));
export const issueComments = z.array(issueComment);
export type IssueComment = z.output<typeof issueComment>;

/** GET /repos/{o}/{r}/issues/{n}: only the number of comments is read (it names the newest page). */
export const issueCommentCount = z.object({ comments: z.number().int().nonnegative() });
