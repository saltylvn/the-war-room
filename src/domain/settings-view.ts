// The Settings view's pure logic: which repos show where. Read-only: the War Room changes nothing.
import type { RepoSetting } from "./settings";

export interface SettingsRow {
  repo: string;
  setting: RepoSetting;
}

/** Every listed or watched repo (one the file does not list reads as guarded), sorted, in two groups: active and on hold ("off"). */
export function settingsGroups(repos: Record<string, RepoSetting>, watched: readonly string[]) {
  const rows = [...new Set([...Object.keys(repos), ...watched])].sort().map((repo): SettingsRow => ({ repo, setting: repos[repo] ?? "guarded" }));
  return { active: rows.filter((r) => r.setting !== "off"), held: rows.filter((r) => r.setting === "off") };
}
