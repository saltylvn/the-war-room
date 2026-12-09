// Dispatch log reader: the "[Overwatch] Dispatch run <line>" comments on the log issue (read-only).
// Its own small query, separate from the dashboard's; the line rules match the Factory's
// skills/dispatch/scripts/item-rule.sh and budget.sh exactly. A line that breaks them is counted
// as unreadable, never guessed. Server-only: the key never reaches the browser or a log.
import "server-only";
import { z } from "zod";
import { DISPATCH_LOG_ISSUE } from "@/src/config/dispatch";
import { canonicalAction, inWindow, WINDOW_DAYS, type DispatchLog, type DispatchRun, type RunItem } from "@/src/domain/run-metrics";
import { LinearError } from "./linear-adapter";
import { errorResponse } from "./schema";

const ENDPOINT = "https://api.linear.app/graphql";
const TIMEOUT_MS = 10_000;
const DAY_MS = 86_400_000;
const PREFIX = "[Overwatch] Dispatch run ";

// One query, reads only. Comments since one day before the window (dispatcher time zones).
const QUERY = /* GraphQL */ `
  query WarRoomDispatchLog($issue: String!, $since: DateTimeOrDuration!) {
    issue(id: $issue) {
      comments(first: 250, filter: { createdAt: { gte: $since } }) {
        pageInfo { hasNextPage }
        nodes { body createdAt }
      }
    }
  }
`;

const response = z.object({
  data: z.object({
    issue: z.object({
      comments: z.object({ pageInfo: z.object({ hasNextPage: z.boolean() }), nodes: z.array(z.object({ body: z.string(), createdAt: z.string() })) }),
    }),
  }),
});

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

export function parseDispatchComment(body: string): ParsedComment {
  if (!body.startsWith(PREFIX)) return { kind: "other" };
  const fields = body.slice(PREFIX.length).trim().split(/\s+/);
  if (fields.length === 2 && TS.test(fields[0]!) && fields[1] === "event=cap-reached") return { kind: "other" };
  const parsed = dispatchLine.safeParse(fields);
  return parsed.success ? { kind: "run", run: parsed.data } : { kind: "unreadable" };
}

export interface DispatchLogOptions {
  /** Defaults to LINEAR_API_KEY. */
  apiKey?: string;
  /** Injected in tests. */
  fetch?: typeof fetch;
  now?: Date;
}

export async function fetchDispatchLog({ apiKey = process.env.LINEAR_API_KEY ?? "", fetch: fetchFn = fetch, now = new Date() }: DispatchLogOptions = {}): Promise<DispatchLog> {
  if (!apiKey) throw new LinearError("auth", "LINEAR_API_KEY is not set");
  const since = new Date(now.getTime() - (WINDOW_DAYS + 1) * DAY_MS).toISOString();
  const redact = (t: string) => t.split(apiKey).join("[redacted]");

  let res: Response;
  try {
    res = await fetchFn(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: apiKey },
      body: JSON.stringify({ query: QUERY, variables: { issue: DISPATCH_LOG_ISSUE, since } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new LinearError("network", "request to Linear failed", { cause: redact(e instanceof Error ? e.message : String(e)) });
  }
  if (res.status === 401 || res.status === 403) throw new LinearError("auth", `Linear rejected the key (HTTP ${res.status})`);
  if (res.status === 429) throw new LinearError("rate_limit", "Linear rate limit reached");

  const body: unknown = await res.json().catch(() => {
    throw new LinearError("invalid_response", `response was not JSON (HTTP ${res.status})`);
  });
  const errors = errorResponse.safeParse(body);
  if (errors.success) {
    const codes = errors.data.errors.map((e) => e.extensions?.code ?? "UNKNOWN");
    if (codes.includes("RATELIMITED")) throw new LinearError("rate_limit", "Linear rate limit reached");
    if (codes.includes("AUTHENTICATION_ERROR")) throw new LinearError("auth", "Linear rejected the key");
    throw new LinearError("api", codes.join(", "));
  }
  if (!res.ok) throw new LinearError("api", `HTTP ${res.status}`);
  const parsed = response.safeParse(body);
  if (!parsed.success) throw new LinearError("invalid_response", "unexpected dispatch log shape");

  const { pageInfo, nodes } = parsed.data.data.issue.comments;
  const runs: DispatchRun[] = [];
  let unreadable = 0;
  for (const { body: text, createdAt } of nodes) {
    const p = parseDispatchComment(text);
    if (p.kind === "run") runs.push(p.run);
    else if (p.kind === "unreadable" && inWindow(Date.parse(createdAt), now)) unreadable++; // only lines inside the window
  }
  return { runs, unreadable, truncated: pageInfo.hasNextPage };
}
