// The Setup panel's pure logic: which repos show where, hold and resume, and what a save returns.
import { type FactorySettings, type LockContext, type RepoLock, type RepoSetting, type SettingsInput, repoLock } from "./settings";

/** What the page loads for the Setup panel. */
export interface SetupView {
  settings: FactorySettings;
  /** False without LINEAR_SETTINGS_KEY or SETUP_PASSPHRASE: the panel is read-only. */
  canWrite: boolean;
  factoryFirst: boolean;
  /** Breacher builds in today's (UTC) dispatch runs; null when the log couldn't be read. */
  buildsToday: number | null;
}

/** What the panel sends the Server Action. */
export interface SaveRequest {
  passphrase: string;
  settings: SettingsInput;
}

/** The server action's answer: the saved settings, or a message safe to show inline (`saved`: the doc was written, only the audit comment failed). */
export type SaveResult = { ok: true; settings: FactorySettings } | { ok: false; error: string; saved?: true };

export interface SetupRow {
  repo: string;
  setting: RepoSetting;
  lock: RepoLock;
}

/** Every listed or watched repo (unlisted means guarded), sorted, in two groups: active and on hold ("off"). */
export function setupGroups(repos: Record<string, RepoSetting>, watched: readonly string[], ctx: LockContext) {
  const rows = [...new Set([...Object.keys(repos), ...watched])]
    .sort()
    .map((repo): SetupRow => ({ repo, setting: repos[repo] ?? "guarded", lock: repoLock(repo, ctx) }));
  return { active: rows.filter((r) => r.setting !== "off"), held: rows.filter((r) => r.setting === "off") };
}

/** Repos the draft puts on hold that the saved settings don't: these need the Commander's confirmation. */
export const newlyHeld = (saved: SettingsInput, draft: SettingsInput): string[] =>
  Object.keys(draft.repos)
    .filter((repo) => draft.repos[repo] === "off" && saved.repos[repo] !== "off")
    .sort();

/** Sets one repo; the setting it leaves (if not "off") is remembered so resume can restore it. */
export function setRepo(draft: SettingsInput, previous: Record<string, RepoSetting>, repo: string, setting: RepoSetting) {
  const current = draft.repos[repo] ?? "guarded";
  return {
    draft: { ...draft, repos: { ...draft.repos, [repo]: setting } },
    previous: current === "off" ? previous : { ...previous, [repo]: current },
  };
}

/** The setting a held repo resumes with: its previous one if the locks still allow it, else guarded. */
export function resumeSetting(repo: string, previous: Record<string, RepoSetting>, ctx: LockContext): RepoSetting {
  const prev = previous[repo];
  return prev && prev !== "off" && repoLock(repo, ctx).allowed.includes(prev) ? prev : "guarded";
}
