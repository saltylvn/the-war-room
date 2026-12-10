// Factory settings: the "Factory settings" Linear doc's one json block, its locks and audit text.
// Format and locked rules: ~/Builder/playbook/patterns/modes.md (mirrors skills/dispatch/scripts/settings.sh).
import { z } from "zod";

export const MODES = ["guarded", "express"] as const;
export const REPO_SETTINGS = ["guarded", "express", "prototype", "off"] as const;
export type Mode = (typeof MODES)[number];
export type RepoSetting = (typeof REPO_SETTINGS)[number];

const FACTORY_REPO = "saltylvn/the-factory";
const WAR_ROOM_REPO = "saltylvn/the-war-room";
/** Same pattern as settings.sh: date-time with optional seconds/fraction and a Z or ±hh[:]mm offset. */
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

const repos = z.record(z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "repo names must be owner/repo"), z.enum(REPO_SETTINGS));

export const factorySettings = z.object({
  version: z.literal(1),
  mode: z.enum(MODES),
  repos,
  updatedAt: z.string().regex(ISO, "updatedAt must be an ISO date-time"),
});
export type FactorySettings = z.infer<typeof factorySettings>;

/** What the Setup panel may send: the mode and repo settings, nothing else. */
export const settingsInput = z.strictObject({ mode: z.enum(MODES), repos });
export type SettingsInput = z.infer<typeof settingsInput>;

export type ParsedSettings = { ok: true; settings: FactorySettings } | { ok: false; reason: string };

const OPEN = /^\s*```json\s*$/;
const CLOSE = /^\s*```\s*$/;

/** Line range of the doc's only json block (fence lines included), or why there isn't one. */
function findBlock(lines: string[]): { open: number; close: number } | string {
  const opens = lines.flatMap((l, i) => (OPEN.test(l) ? [i] : []));
  if (opens.length === 0) return "no json block in the settings doc";
  if (opens.length > 1) return `more than one json block in the settings doc (${opens.length})`;
  const open = opens[0] as number;
  const close = lines.findIndex((l, i) => i > open && CLOSE.test(l));
  return close === -1 ? "json block is not closed" : { open, close };
}

/** Reads the doc's json block; any problem is a reason, never a throw (callers fall back to guarded). */
export function parseSettingsDoc(markdown: string): ParsedSettings {
  const lines = markdown.split("\n");
  const block = findBlock(lines);
  if (typeof block === "string") return { ok: false, reason: block };
  let json: unknown;
  try {
    json = JSON.parse(lines.slice(block.open + 1, block.close).join("\n"));
  } catch {
    return { ok: false, reason: "settings json is not valid JSON" };
  }
  const parsed = factorySettings.safeParse(json);
  if (!parsed.success) return { ok: false, reason: `settings json is invalid at ${parsed.error.issues[0]?.path.join(".") || "(root)"}` };
  return { ok: true, settings: parsed.data };
}

/** Repos the Commander has put on hold (set to "off"), sorted. */
export function heldRepos(settings: FactorySettings): string[] {
  return Object.entries(settings.repos)
    .filter(([, s]) => s === "off")
    .map(([repo]) => repo)
    .sort();
}

/** The doc with its one json block swapped for `settings`; prose is kept. Throws if the doc has no single closed block. */
export function replaceSettingsBlock(markdown: string, settings: FactorySettings): string {
  const lines = markdown.split("\n");
  const block = findBlock(lines);
  if (typeof block === "string") throw new Error(block);
  const body = JSON.stringify(factorySettings.parse(settings), null, 2);
  return [...lines.slice(0, block.open + 1), body, ...lines.slice(block.close)].join("\n");
}

export interface LockContext {
  /** Factory-first is on: product repos may only be guarded or off. */
  factoryFirst: boolean;
}
export interface RepoLock {
  allowed: RepoSetting[];
  /** Why some settings are locked, shown next to the repo; null when none are. */
  reason: string | null;
}

/** Which settings a repo may take. Product repo = not the factory and not war-room (War Room watches no sandbox repos). */
export function repoLock(repo: string, { factoryFirst }: LockContext): RepoLock {
  const r = repo.toLowerCase();
  if (r === FACTORY_REPO) return { allowed: ["guarded", "express", "off"], reason: "The factory repo can never be prototype." };
  if (r !== WAR_ROOM_REPO && factoryFirst) return { allowed: ["guarded", "off"], reason: "Product repos are locked while Factory-first is on." };
  return { allowed: [...REPO_SETTINGS], reason: null };
}

/** One message per repo setting a lock forbids; empty when the settings are allowed. */
export function lockViolations(settings: Record<string, RepoSetting>, ctx: LockContext): string[] {
  return Object.entries(settings).flatMap(([repo, setting]) => {
    const lock = repoLock(repo, ctx);
    return lock.allowed.includes(setting) ? [] : [`${repo} cannot be ${setting}: ${lock.reason ?? "locked"}`];
  });
}

/** The audit trail comment added to the Factory project after every write. */
export function auditComment({ mode, repos: r }: SettingsInput): string {
  const list = Object.entries(r)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([repo, setting]) => `${repo}=${setting}`);
  return `[Commander] Mode → ${mode}; repos: ${list.length ? list.join(", ") : "none"}`;
}

/** Daily Breacher cap for the mode (design doc). A dispatch sprint (ops/sprint.env) may raise it; War Room can't read that. */
export const modeCap = (mode: Mode): number => (mode === "express" ? 10 : 6);

const RUN_PREFIX = "[Overwatch] Dispatch run ";
const BREACHER_ITEM = /^[A-Z]+-\d+:breacher:/;

/**
 * Breacher items in the dispatch runs dated `day` (YYYY-MM-DD, the run line's local date), counted as
 * budget.sh counts them against the daily cap. `bodies` are the dispatch log issue's comment bodies.
 */
export function breacherBuildsOn(day: string, bodies: readonly string[]): number {
  let n = 0;
  for (const body of bodies) {
    if (!body.startsWith(RUN_PREFIX)) continue;
    const [ts = "", , , items = "-"] = body.slice(RUN_PREFIX.length).trim().split(/\s+/);
    if (ts.slice(0, 10) !== day || items === "-") continue;
    n += items.split(",").filter((i) => BREACHER_ITEM.test(i)).length;
  }
  return n;
}
