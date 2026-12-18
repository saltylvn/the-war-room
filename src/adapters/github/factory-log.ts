// The Factory's own files on GitHub, read-only (the queue repo saltylvn/the-factory): the settings file,
// the dispatch log issue, and the kill-switch mirror lines on the decision log issue. One function per
// source, each over the injected GitHubHttp client (ETag cache, typed errors, token redaction).
//
// The dispatch log and the settings throw GitHubHttpError, so the loader turns a failure into an inline
// notice. The kill switch never throws: when it cannot be read it is UNKNOWN, which the page shows as
// unknown and never as off. Every comment is untrusted text: parsed against a fixed shape, never
// followed, and the one free-text field (the kill-switch reason) is stripped of control characters.
// Only the Dispatcher App writes these two issues, so a comment counts only when its author is exactly
// DISPATCHER_LOGIN; a line from anyone else is skipped before it is parsed (not even counted as unreadable).
import "server-only";
import { CONFIG_PATHS, DISPATCHER_LOGIN, QUEUE_ISSUES, QUEUE_REPO, SETTINGS_PATH } from "@/src/config/github";
import { parseFactoryConfig, type FactoryConfig } from "@/src/domain/guardrails";
import { KILL_SWITCH_UNKNOWN, type KillSwitch } from "@/src/domain/model";
import { inWindow, WINDOW_DAYS, type DispatchLog, type DispatchRun } from "@/src/domain/run-metrics";
import { safeText } from "@/src/domain/safe-text";
import { breacherBuildsOn, parseSettingsDoc, type FactorySettings } from "@/src/domain/settings";
import { parseDispatchComment, stripFactoryKey } from "./dispatch-log";
import { issueCommentCount, issueComments, type IssueComment } from "./factory-log.schema";
import { GitHubHttpError, type GitHubHttp } from "./http";

export interface FactoryFilesDeps {
  /** The S1 client, or anything with its two read methods. */
  http: Pick<GitHubHttp, "getJson" | "getText">;
  /** Told, in one short line, why a reader that never throws (the kill switch) came back unknown: the error kind, never a message. */
  log?: (line: string) => void;
}

const REPO = `/repos/${QUEUE_REPO.full}`;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** GitHub's largest page. */
export const DISPATCH_PAGE_SIZE = 100;
/** Pages of the dispatch log read before the result is flagged truncated: 300 comments. */
export const DISPATCH_MAX_PAGES = 3;
/** Pages of the decision log read, newest first, looking for a kill-switch line: the 300 newest comments. */
export const KILL_SWITCH_MAX_PAGES = 3;

// --- settings ------------------------------------------------------------------------------------------

/**
 * ops/factory-settings.md as it stands on the queue repo's default branch, parsed by the domain's
 * parseSettingsDoc (the one parser for this format). A file it rejects is a `bad-response`, never a guess.
 */
export async function getSettings({ http }: FactoryFilesDeps): Promise<FactorySettings> {
  const parsed = parseSettingsDoc(await http.getText(`${REPO}/contents/${SETTINGS_PATH}`));
  if (!parsed.ok) throw new GitHubHttpError("bad-response", `Factory settings: ${parsed.reason}`);
  return parsed.settings;
}

// --- guardrails config ---------------------------------------------------------------------------------

/**
 * The four config files behind the Guardrails panel (dispatch.env, factory.json, sprint.env,
 * risky-paths.txt) on the queue repo's default branch, parsed by the domain's parseFactoryConfig.
 * Any file missing or rejected makes the whole source unavailable: a rail is never shown from a guess.
 */
export async function getFactoryConfig({ http }: FactoryFilesDeps, now: Date = new Date()): Promise<FactoryConfig> {
  const read = (path: string) => http.getText(`${REPO}/contents/${path}`);
  const [dispatchEnv, factoryJson, sprintEnv, riskyPaths] = await Promise.all([
    read(CONFIG_PATHS.dispatchEnv),
    read(CONFIG_PATHS.factoryJson),
    read(CONFIG_PATHS.sprintEnv),
    read(CONFIG_PATHS.riskyPaths),
  ]);
  const parsed = parseFactoryConfig({ dispatchEnv, factoryJson, sprintEnv, riskyPaths }, now);
  if (!parsed.ok) throw new GitHubHttpError("bad-response", `Factory config: ${parsed.reason}`);
  return parsed.config;
}

// --- dispatch log --------------------------------------------------------------------------------------

/**
 * The comments the Dispatcher App wrote. Exact match on the login; a comment with no author (a deleted
 * account) is not the dispatcher's. Applied right after a page is read, before any text is looked at.
 */
const fromDispatcher = (comments: IssueComment[]): IssueComment[] => comments.filter((c) => c.author === DISPATCHER_LOGIN);

/** An ISO instant without milliseconds, as GitHub's `since` takes it. */
const isoSeconds = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/**
 * The comments of one log issue from `since` on, oldest first, up to `maxPages` pages. GitHub gives no
 * newest-first order and the client does not expose the Link header, so pages are asked for by number
 * until one comes back short (judged on the page as sent, before the author check, which keeps only the
 * Dispatcher App's comments). `truncated` means every page asked for was full: there may be more (and
 * they would be the newest ones), and exactly `maxPages` x 100 comments is also reported this way.
 */
async function listComments(http: FactoryFilesDeps["http"], issue: number, since: string, maxPages: number): Promise<{ comments: IssueComment[]; truncated: boolean }> {
  const comments: IssueComment[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const batch = await http.getJson(`${REPO}/issues/${issue}/comments?since=${since}&per_page=${DISPATCH_PAGE_SIZE}&page=${page}`, { schema: issueComments });
    comments.push(...fromDispatcher(batch));
    if (batch.length < DISPATCH_PAGE_SIZE) return { comments, truncated: false }; // the page as GitHub sent it, not as filtered
  }
  return { comments, truncated: true };
}

/**
 * The dispatch log of the last 7 days (the run-metrics panel's input), same shape the earlier tracker's adapter gave:
 * the runs, how many lines in the window could not be read, and whether more comments exist than were read.
 * `since` is one day wider than the window (dispatcher time zones) and rounded down to the hour, so the URL
 * is the same all hour and a quiet log is answered with a free 304; the run's own timestamp and the
 * comment's `created_at` decide what is inside the window.
 */
export async function getDispatchLog({ http }: FactoryFilesDeps, now: Date = new Date()): Promise<DispatchLog> {
  const since = isoSeconds(Math.floor((now.getTime() - (WINDOW_DAYS + 1) * DAY_MS) / HOUR_MS) * HOUR_MS);
  const { comments, truncated } = await listComments(http, QUEUE_ISSUES.dispatchLog, since, DISPATCH_MAX_PAGES);
  const runs: DispatchRun[] = [];
  let unreadable = 0;
  for (const { body, created_at } of comments) {
    const parsed = parseDispatchComment(body);
    if (parsed.kind === "run") runs.push(parsed.run);
    else if (parsed.kind === "unreadable" && inWindow(Date.parse(created_at), now)) unreadable++; // only lines inside the window
  }
  return { runs, unreadable, truncated };
}

/**
 * Breacher builds in today's dispatch runs, as the Setup view counts them: the domain's breacherBuildsOn over
 * the run lines dated today (UTC date against the run line's own, local, date, as before). Reads from the
 * start of the day before, which covers any local offset and keeps the read short, so the newest comments are
 * never the ones cut off. `null` when even that was longer than the pages read: unknown, never a short count.
 * Only lines the dispatch rules accept count, as budget.sh counts them.
 */
export async function getBuildsToday({ http }: FactoryFilesDeps, now: Date = new Date()): Promise<number | null> {
  const day = now.toISOString().slice(0, 10);
  const since = isoSeconds(Date.parse(`${day}T00:00:00Z`) - DAY_MS);
  const { comments, truncated } = await listComments(http, QUEUE_ISSUES.dispatchLog, since, DISPATCH_MAX_PAGES);
  if (truncated) return null;
  const runLines = comments.filter((c) => parseDispatchComment(c.body).kind === "run").map((c) => stripFactoryKey(c.body));
  return breacherBuildsOn(day, runLines);
}

// --- kill switch ---------------------------------------------------------------------------------------
// The flag files live on the Commander's Mac and are never readable from here. kill-switch.sh also posts
// one comment on the decision log issue per change, and this reads the newest of them ("last reported").

const SINCE = String.raw`\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z`;
// The whole text, nothing before or after it (the writer's key line aside): a line that merely contains the
// phrase, is quoted, indented or followed by more text is not a report. No `m` flag: `$` is the end of the text.
const ON_LINE = new RegExp(String.raw`^\[Commander\] Kill switch on: ([^\r\n]+?) since=(${SINCE})$`);
const OFF_LINE = new RegExp(String.raw`^\[Commander\] Kill switch off since=(${SINCE})$`);

/** An instant that is really that calendar date (V8's Date.parse rolls 2026-02-31 over to March). */
const realInstant = (iso: string): boolean => {
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && `${d.toISOString().slice(0, 19)}Z` === iso;
};

export type KillSwitchLine = { on: true; reason: string | null; since: string } | { on: false; since: string };

/**
 * One comment body as a kill-switch report, or null when it is not exactly one of the two lines
 * kill-switch.sh posts. The reason is untrusted text, cleaned by the shared safeText (stripped first, then
 * cut by code point at 200). Render it as plain text only.
 */
export function parseKillSwitchLine(body: string): KillSwitchLine | null {
  const text = stripFactoryKey(body).trimEnd();
  const off = OFF_LINE.exec(text);
  if (off) return realInstant(off[1]!) ? { on: false, since: off[1]! } : null;
  const on = ON_LINE.exec(text);
  if (!on || !realInstant(on[2]!)) return null;
  return { on: true, reason: safeText(on[1]!) || null, since: on[2]! };
}

/** The newest report among the comments: by GitHub's own `created_at`, then by id (never by the text's since=). */
function newestReport(comments: IssueComment[]): { comment: IssueComment; line: KillSwitchLine } | null {
  let best: { comment: IssueComment; line: KillSwitchLine } | null = null;
  for (const comment of comments) {
    const line = parseKillSwitchLine(comment.body);
    if (!line) continue;
    const newer = best === null || Date.parse(comment.created_at) > Date.parse(best.comment.created_at) || (Date.parse(comment.created_at) === Date.parse(best.comment.created_at) && comment.id > best.comment.id);
    if (newer) best = { comment, line };
  }
  return best;
}

/**
 * The decision log issue's newest kill-switch report. GitHub lists comments oldest first, so the newest
 * page is found from the issue's comment count (one cheap, ETag-cached read) and read from the end,
 * back at most KILL_SWITCH_MAX_PAGES pages: the first page with a report from the dispatcher holds the
 * newest one (a well-formed line from any other author is never a report). A switch
 * reported long ago is still reported (an old "on" is still on); the page shows `reportedAt`.
 */
async function readKillSwitch(http: FactoryFilesDeps["http"]): Promise<KillSwitch> {
  const issue = `${REPO}/issues/${QUEUE_ISSUES.decisionLog}`;
  const { comments: total } = await http.getJson(issue, { schema: issueCommentCount });
  const last = Math.ceil(total / DISPATCH_PAGE_SIZE);
  for (let page = last; page > Math.max(0, last - KILL_SWITCH_MAX_PAGES); page--) {
    const found = newestReport(fromDispatcher(await http.getJson(`${issue}/comments?per_page=${DISPATCH_PAGE_SIZE}&page=${page}`, { schema: issueComments })));
    if (!found) continue;
    const { line, comment } = found;
    return line.on ? { on: true, reason: line.reason, since: line.since, reportedAt: comment.created_at } : { on: false, reason: null, since: line.since, reportedAt: comment.created_at };
  }
  return KILL_SWITCH_UNKNOWN;
}

/**
 * The kill switch as last reported to the decision log. Never throws and never answers "off" without a
 * report saying so: no report found, GitHub unreachable, a 401, a bad shape, anything else is
 * KILL_SWITCH_UNKNOWN. The reason goes to `deps.log` as the error kind only.
 */
export async function getKillSwitch({ http, log }: FactoryFilesDeps): Promise<KillSwitch> {
  try {
    return await readKillSwitch(http);
  } catch (e) {
    log?.(`kill switch unreadable: ${e instanceof GitHubHttpError ? e.kind : "unexpected"}`);
    return KILL_SWITCH_UNKNOWN;
  }
}
