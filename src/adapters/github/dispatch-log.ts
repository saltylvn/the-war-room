// Dispatch log line parser: the "[Overwatch] Dispatch run <line>" comments on the dispatch log issue.
// Ported (a copy, not a move) from the previous tracker's adapter, whose last version is kept in git
// history at the tag named in README.md. The line rules are the same and match the Factory's
// skills/dispatch/scripts/item-rule.sh and budget.sh exactly. A line that breaks them is "unreadable",
// never guessed. Pure: the HTTP read is in factory-log.ts.
import "server-only";
import { z } from "zod";
import { canonicalAction, type DispatchRun, type RunItem } from "@/src/domain/run-metrics";

const PREFIX = "[Overwatch] Dispatch run ";

// Same patterns as TS and ITEM in the Factory's dispatch scripts (ITEM: skills/dispatch/scripts/item-rule.sh,
// with OPS-105's optional last :ord= field and OPS-72's research action beside the old intel).
const TS = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]{8}([+-][0-9]{4}|Z)$/;
const ITEM =
  /^[A-Z]+-[0-9]+:((breacher|sentinel|recon|none):(build|fix|review|research|intel|escalate)|team-(alpha|bravo):check):(ok|failed)(:dur=[0-9]+:tok=([0-9]+|-):fix=([0-9]+|-):round=([0-9]+|-))?(:ord=p[1-4-]\.d([0-9]{8}|-)\.t[1-4-])?$/;

const num = (field: string, key: string): number | null => (field.slice(key.length + 1) === "-" ? null : Number(field.slice(key.length + 1)));
const part = (v: string): string | null => (v === "-" ? null : v);
// ord=p<1-4|->.d<YYYYMMDD|->.t<1-4|->, already checked by ITEM.
const ord = (field: string): RunItem["ord"] => {
  const [p, d, t] = field.slice(4).split(".") as [string, string, string];
  const due = part(d.slice(1));
  return {
    projectPriority: part(p.slice(1)) === null ? null : Number(p.slice(1)),
    due: due === null ? null : `${due.slice(0, 4)}-${due.slice(4, 6)}-${due.slice(6)}`,
    ticketPriority: part(t.slice(1)) === null ? null : Number(t.slice(1)),
  };
};
const item = z
  .string()
  .regex(ITEM)
  .transform((s): RunItem => {
    const [, agent, action, outcome, ...rest] = s.split(":") as [string, string, string, string, ...string[]];
    const ordField = rest.at(-1)?.startsWith("ord=") ? rest.pop() : undefined;
    const [dur, tok, fix, round] = rest;
    const metrics = dur && tok && fix && round ? { dur: Number(dur.slice(4)), tok: num(tok, "tok"), fix: num(fix, "fix"), round: num(round, "round") } : null;
    return { agent, action: canonicalAction(action), ok: outcome === "ok", metrics, ord: ordField ? ord(ordField) : null };
  });
const items = z.union([z.literal("-").transform((): RunItem[] => []), z.string().transform((s) => s.split(",")).pipe(z.array(item))]);

/** A run line's four fields (tabs or spaces between them); the action count must match the items. */
export const dispatchLine = z
  .tuple([z.string().regex(TS), z.string().regex(/^actions=[0-9]+$/), z.string().regex(/^deferred=[0-9]+$/), items])
  .refine(([, actions, , its]) => Number(actions.slice(8)) === its.length, "action count does not match items")
  .transform(([at, , , its]): DispatchRun => ({ at, items: its }));

export type ParsedComment = { kind: "run"; run: DispatchRun } | { kind: "other" } | { kind: "unreadable" };

// The queue writer ends every comment it posts with its idempotency key on a line of its own, the same
// shape queue-github.sh `trail` drops before budget.sh reads the line: "<!-- factory-key: <key> -->".
const KEY_LINE = /<!-- factory-key: [A-Za-z0-9._:-]{1,80} -->\s*$/;

/**
 * The comment text without the writer's trailing key line. Only a marker at the very end, on its own
 * line, is dropped; one anywhere else stays part of the text. Runs in time proportional to the body: it
 * is untrusted, and a quantified newline pattern here would be quadratic on a long run of newlines.
 */
export function stripFactoryKey(body: string): string {
  const key = KEY_LINE.exec(body);
  if (!key) return body;
  let end = key.index;
  while (end > 0 && (body[end - 1] === "\n" || body[end - 1] === "\r")) end--;
  return end === key.index ? body : body.slice(0, end);
}

export function parseDispatchComment(body: string): ParsedComment {
  if (!body.startsWith(PREFIX)) return { kind: "other" };
  const fields = stripFactoryKey(body).slice(PREFIX.length).trim().split(/\s+/);
  if (fields.length === 2 && TS.test(fields[0]!) && fields[1] === "event=cap-reached") return { kind: "other" };
  const parsed = dispatchLine.safeParse(fields);
  return parsed.success ? { kind: "run", run: parsed.data } : { kind: "unreadable" };
}
