// Settings: the Factory's mode and each repo's setting, read-only. The Factory reads ops/factory-settings.md
// from the queue repo's main branch and the Commander changes it there through a pull request; the War Room
// only shows it (it writes nothing). Pure: props in, markup out.
import type { Source } from "@/src/data/load-dashboard";
import { SETTINGS_PATH, SETTINGS_URL } from "@/src/config/github";
import { WATCHED_REPOS } from "@/src/config/repos";
import { modeCap, type FactorySettings, type Mode, type RepoSetting } from "@/src/domain/settings";
import { settingsGroups, type SettingsRow } from "@/src/domain/settings-view";
import { linkClass, Notice, Region } from "../mission-control/ui";

const MODE_TEXT: Record<Mode, [string, string]> = {
  guarded: ["Guarded", "Human in the loop: you approve every merge"],
  express: ["Express", "Human on the loop: you're called only for risky changes"],
};
const SETTING_TEXT: Record<RepoSetting, string> = { guarded: "Guarded", express: "Express", prototype: "Prototype", off: "On hold" };

function Rows({ rows }: { rows: SettingsRow[] }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.repo} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
          <span className="font-mono text-xs">{r.repo.split("/")[1]}</span>
          <span className="text-ink-2">{SETTING_TEXT[r.setting]}</span>
        </li>
      ))}
    </ul>
  );
}

function Body({ settings, buildsToday }: { settings: FactorySettings; buildsToday: number | null }) {
  const groups = settingsGroups(settings.repos, WATCHED_REPOS);
  const [modeName, modeNote] = MODE_TEXT[settings.mode];
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        Read-only. Change the mode and repos in the Factory repo, in{" "}
        <a href={SETTINGS_URL} className={`font-mono text-xs ${linkClass}`}>{SETTINGS_PATH}</a>, through a pull request the Commander merges.
        {" "}Last updated <time dateTime={settings.updatedAt}>{settings.updatedAt.slice(0, 10)}</time>.
      </p>
      <p>
        <span className="eyebrow">Mode</span>{" "}
        <span className="text-ink">{modeName}</span>
        <span className="text-ink-2"> · {modeNote}</span>
      </p>
      <p>
        Breacher builds today (UTC): <span className="font-mono">{buildsToday ?? "n/a"} / {modeCap(settings.mode)}</span> mode cap
        <span className="text-ink-2"> · sprint cap may be higher</span>
      </p>
      <section aria-labelledby="settings-active">
        <h3 id="settings-active" className="eyebrow">Active repos</h3>
        <Rows rows={groups.active} />
      </section>
      <section aria-labelledby="settings-held">
        <h3 id="settings-held" className="eyebrow">On hold ({groups.held.length})</h3>
        <Rows rows={groups.held} />
      </section>
    </div>
  );
}

export function SettingsPanel({ settings, buildsToday, n }: { settings: Source<FactorySettings>; buildsToday: number | null; n?: number }) {
  return (
    <Region id="settings" title="Settings · mode and repos" n={n}>
      {settings.status === "ok" ? <Body settings={settings.data} buildsToday={buildsToday} /> : <Notice source="Factory settings" reason={settings.reason} announce={false} />}
    </Region>
  );
}
