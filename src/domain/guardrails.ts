// Guardrails: the Factory's safety rails as its own config files set them today, read-only. Each rail
// says what it does, which script or file enforces it, and its state (live, off, report-only), derived
// from the files, never typed in here. Pure: no I/O, `now` passed in.
//
// Sources, all on the queue repo's main branch: ops/dispatch.env (merge gate, identity mode),
// ops/factory.json (caps and each stage's agent, model and time limit), ops/sprint.env (sprint caps
// and their end date) and ops/risky-paths.txt (the risky-change list). The same formats the Factory's
// own scripts read: KEY=value lines (never sourced), one JSON document, and one glob per line with
// "#@ <category>" headers.
import type { FloorStage } from "./floor";

/** The four files as text, exactly as the contents API served them. */
export interface FactoryConfigFiles {
  dispatchEnv: string;
  factoryJson: string;
  sprintEnv: string;
  riskyPaths: string;
}

export type RailState = "live" | "off" | "report-only";

export interface Caps {
  dailyBreacher: number;
  dailyActions: number;
  runBreacher: number;
  runActions: number;
}

export interface StageConfig {
  agent: string;
  model: string;
  timeLimitMin: number;
}

export interface FactoryConfig {
  mergeGateEnabled: boolean;
  /** legacy: agents act through the Commander's account; strict: one GitHub App per role. */
  identityMode: "legacy" | "strict";
  normalCaps: Caps;
  /** The sprint caps while the sprint runs (until its end date, UTC), else null. */
  sprint: { until: string; caps: Caps } | null;
  /** Each Factory stage key (plan, build, check, review, research, dispatch) → its agent, model and time limit. */
  stages: Record<string, StageConfig>;
  /** Risky-change categories in file order, with how many globs each holds. */
  risky: { category: string; globs: number }[];
}

export type ParseResult = { ok: true; config: FactoryConfig } | { ok: false; reason: string };

/** KEY=value lines; blank lines and # comments skipped. Values are never evaluated. */
export function parseEnv(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const m = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (m) out.set(m[1]!, m[2]!.trim());
  }
  return out;
}

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function capsOf(v: unknown): Caps | null {
  if (typeof v !== "object" || v === null) return null;
  const c = v as Record<string, unknown>;
  return isCount(c.dailyBreacher) && isCount(c.dailyActions) && isCount(c.runBreacher) && isCount(c.runActions)
    ? { dailyBreacher: c.dailyBreacher, dailyActions: c.dailyActions, runBreacher: c.runBreacher, runActions: c.runActions }
    : null;
}

const SHORT = /^[a-z][a-z0-9-]{0,30}$/;

function stagesOf(v: unknown): Record<string, StageConfig> | null {
  if (typeof v !== "object" || v === null) return null;
  const out: Record<string, StageConfig> = {};
  for (const [key, s] of Object.entries(v as Record<string, unknown>)) {
    if (!SHORT.test(key) || typeof s !== "object" || s === null) return null;
    const { agent, model, timeLimitMin } = s as Record<string, unknown>;
    if (typeof agent !== "string" || !SHORT.test(agent) || typeof model !== "string" || !SHORT.test(model) || !isCount(timeLimitMin)) return null;
    out[key] = { agent, model, timeLimitMin };
  }
  return out;
}

/** Categories from "#@ <name>" headers, each with its glob lines (not blank, not a comment). */
export function parseRiskyPaths(text: string): { category: string; globs: number }[] {
  const out: { category: string; globs: number }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const header = /^#@\s+([a-z][a-z0-9-]{0,30})$/.exec(line);
    if (header) out.push({ category: header[1]!, globs: 0 });
    else if (line !== "" && !line.startsWith("#") && out.length > 0) out[out.length - 1]!.globs++;
  }
  return out;
}

/**
 * The four files as one config, or why they could not be read. Fail closed where the Factory does: a
 * merge gate is on only when MERGE_GATE_ENABLED is exactly 1, and identity is strict for any value but
 * "legacy" (dispatch.env's own rule). Sprint caps count only on or before SPRINT_UNTIL (UTC), as caps.sh does.
 */
export function parseFactoryConfig(files: FactoryConfigFiles, now: Date): ParseResult {
  const env = parseEnv(files.dispatchEnv);
  let json: unknown;
  try {
    json = JSON.parse(files.factoryJson);
  } catch {
    return { ok: false, reason: "ops/factory.json is not valid JSON" };
  }
  const j = (typeof json === "object" && json !== null ? json : {}) as Record<string, unknown>;
  const caps = (typeof j.caps === "object" && j.caps !== null ? j.caps : {}) as Record<string, unknown>;
  const normalCaps = capsOf(caps.normal);
  if (!normalCaps) return { ok: false, reason: "ops/factory.json has no valid normal caps" };
  const stages = stagesOf(j.stages);
  if (!stages) return { ok: false, reason: "ops/factory.json has no valid stages" };

  const sprintEnv = parseEnv(files.sprintEnv);
  const until = sprintEnv.get("SPRINT_UNTIL") ?? "";
  const sprintCaps = capsOf({
    dailyBreacher: Number(sprintEnv.get("DAILY_BREACHER")),
    dailyActions: Number(sprintEnv.get("DAILY_ACTIONS")),
    runBreacher: Number(sprintEnv.get("RUN_BREACHER")),
    runActions: Number(sprintEnv.get("RUN_ACTIONS")),
  });
  const sprintOn = DATE.test(until) && sprintCaps !== null && now.toISOString().slice(0, 10) <= until;

  return {
    ok: true,
    config: {
      mergeGateEnabled: env.get("MERGE_GATE_ENABLED") === "1",
      identityMode: env.get("IDENTITY_MODE") === "legacy" ? "legacy" : "strict",
      normalCaps,
      sprint: sprintOn ? { until, caps: sprintCaps! } : null,
      stages,
      risky: parseRiskyPaths(files.riskyPaths),
    },
  };
}

/** The caps dispatch uses today: the sprint's while it runs, else normal. */
export const capsToday = (c: FactoryConfig): { caps: Caps; sprint: boolean } =>
  c.sprint ? { caps: c.sprint.caps, sprint: true } : { caps: c.normalCaps, sprint: false };

/** The Factory stage key behind each loop stage that has an agent of its own. */
export const STAGE_KEY: Partial<Record<FloorStage, string>> = { plan: "plan", build: "build", review: "review", done: "dispatch" };

/**
 * Policy as code: the tested script that decides at each loop stage (the Factory's system-design board),
 * with the file it lives in on the queue repo. Facts about the Factory's layout, checked against the
 * repo's code map; whether a rail is switched on comes from the config, not from here.
 */
export const STAGE_POLICY: Record<FloorStage, { script: string; path: string; decides: string }> = {
  plan: { script: "ticket-ready.sh", path: "scripts/ticket-ready.sh", decides: "definition of ready" },
  green_light: { script: "approve-check.sh", path: "skills/approve/scripts/approve-check.sh", decides: "scope hash on approval" },
  build: { script: "agent-guard.sh", path: "scripts/agent-guard.sh", decides: "every tool call, fails closed" },
  review: { script: "round.sh", path: "skills/sentinel/scripts/round.sh", decides: "3 rounds, then it comes to you" },
  decide: { script: "merge-gate.sh", path: "skills/dispatch/scripts/merge-gate.sh", decides: "auto-merge low-risk PRs" },
  done: { script: "route.sh", path: "skills/dispatch/scripts/route.sh", decides: "next ticket; kill switch, caps" },
};

/** The merge stage's script is the one rail with a switch; every other stage script runs on every ticket. */
export function policyState(stage: FloorStage, config: FactoryConfig | null): RailState | null {
  if (stage !== "decide") return "live";
  return config === null ? null : config.mergeGateEnabled ? "live" : "off";
}

export interface Rail {
  id: string;
  name: string;
  /** What it does, in a line. */
  does: string;
  /** What it says today (a count, a mode), from the files. */
  now: string;
  state: RailState | null;
  /** The file that sets or enforces it, relative to the queue repo's root. */
  source: string;
}

/** Inputs the rails need from the rest of the page (each may be unknown). */
export interface RailInputs {
  config: FactoryConfig | null;
  killSwitchOn: boolean | null;
  mode: string | null;
  buildsToday: number | null;
}

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** Every rail, in the order the page lists them: the stops first, then the gates, then the boundaries. */
export function rails({ config, killSwitchOn, mode, buildsToday }: RailInputs): Rail[] {
  const today = config ? capsToday(config) : null;
  const riskyGlobs = config ? config.risky.reduce((n, r) => n + r.globs, 0) : 0;
  return [
    {
      id: "kill-switch",
      name: "Kill switch",
      does: "Stops every agent at once.",
      // The rail is armed whenever its report is readable; whether it is thrown is what "now" says.
      now: killSwitchOn === null ? "state unknown" : killSwitchOn ? "THROWN: every agent is stopped" : "armed, not thrown: agents may run",
      state: killSwitchOn === null ? null : "live",
      source: "skills/kill-switch/scripts/kill-switch.sh",
    },
    {
      id: "caps",
      name: "Caps",
      does: "Limit builds and actions per day and per dispatch run.",
      now: today
        ? `${buildsToday === null ? "?" : buildsToday} / ${today.caps.dailyBreacher} builds today · ${today.caps.runBreacher} per run${today.sprint ? ` · sprint caps until ${config!.sprint!.until}` : ""}`
        : "caps unknown",
      state: today ? "live" : null,
      source: today?.sprint ? "ops/sprint.env" : "ops/factory.json",
    },
    {
      id: "mode",
      name: "Mode",
      does: "Sets how much each repo may do without you.",
      now: mode === null ? "mode unknown" : mode === "guarded" ? "guarded: you approve every merge" : mode,
      state: mode === null ? null : "live",
      source: "ops/factory-settings.md",
    },
    {
      id: "merge-gate",
      name: "Merge gate",
      does: "Auto-merges low-risk PRs that pass its checks.",
      now: config === null ? "state unknown" : config.mergeGateEnabled ? "on: low-risk PRs can merge without you" : "off: every merge is yours",
      state: config === null ? null : config.mergeGateEnabled ? "live" : "off",
      source: "ops/dispatch.env",
    },
    {
      id: "risky-paths",
      name: "Risky paths",
      does: "A PR touching one of these never auto-merges.",
      now: config ? `${plural(riskyGlobs, "glob")} in ${plural(config.risky.length, "category", "categories")}: ${config.risky.map((r) => r.category).join(", ")}` : "list unknown",
      state: config ? "live" : null,
      source: "ops/risky-paths.txt",
    },
    {
      id: "tool-guard",
      name: "Tool guard",
      does: "Checks every agent tool call before it runs, and blocks on doubt.",
      now: "on every headless agent run",
      state: "live",
      source: "scripts/agent-guard.sh",
    },
    {
      id: "review-rounds",
      name: "Review rounds",
      does: "Sentinel gets 3 rounds with Breacher, then the ticket comes to you.",
      now: "max 3 rounds",
      state: "live",
      source: "skills/sentinel/scripts/round.sh",
    },
    {
      id: "identity",
      name: "Identity",
      does: "Each role acts as its own GitHub App, so every action shows who did it.",
      now: config === null ? "mode unknown" : config.identityMode === "strict" ? "strict: one App per role" : "legacy: agents still post as your account",
      state: config === null ? null : config.identityMode === "strict" ? "live" : "report-only",
      source: "ops/dispatch.env",
    },
  ];
}
