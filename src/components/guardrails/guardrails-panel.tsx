// Guardrails: every safety rail the Factory runs today, read from its own config files on the queue repo
// (ops/dispatch.env, ops/factory.json, ops/sprint.env, ops/risky-paths.txt) and the kill-switch and
// settings reports. Each rail links to the file that sets or enforces it. Read-only; a rail whose source
// could not be read says "unknown", never a guess. Pure: props in, markup out.
import { queueFileUrl } from "@/src/config/github";
import type { Source } from "@/src/data/load-dashboard";
import { rails, type FactoryConfig, type RailState } from "@/src/domain/guardrails";
import type { KillSwitch } from "@/src/domain/model";
import type { FactorySettings } from "@/src/domain/settings";
import { GATE_TEXT, linkClass, Notice, Region } from "../mission-control/ui";

const STATE_TEXT: Record<RailState | "unknown", string> = { live: "live", off: "off", "report-only": "report only", unknown: "unknown" };

/** Live rails read in ink on a solid tag; off and report-only are dashed, so state reads by shape too. */
const stateClass = (s: RailState | null) =>
  s === "live" ? "border-ink bg-ink text-canvas" : s === null ? "border-line-strong bg-surface-2 text-ink-3" : `border-dashed border-line-strong bg-surface ${GATE_TEXT}`;

interface Props {
  config: Source<FactoryConfig>;
  killSwitch: KillSwitch;
  settings: Source<FactorySettings>;
  buildsToday: number | null;
  n?: number;
}

export function GuardrailsPanel({ config, killSwitch, settings, buildsToday, n }: Props) {
  const list = rails({
    config: config.status === "ok" ? config.data : null,
    killSwitchOn: killSwitch.on,
    mode: settings.status === "ok" ? settings.data.mode : null,
    buildsToday,
  });
  const live = list.filter((r) => r.state === "live").length;
  return (
    <Region id="guardrails" title="Guardrails · policy as code" n={n}>
      {config.status === "unavailable" && <Notice source="Factory config" reason={config.reason} />}
      <p className="text-ink-2">
        {live} of {list.length} rails live. Agents do the work; these scripts and you decide what ships. Each is read from the Factory repo&apos;s main branch.
      </p>
      <ul aria-label="Guardrails" className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {list.map((r) => (
          <li key={r.id} data-rail={r.id} data-state={r.state ?? "unknown"} className="flex flex-col gap-1 rounded-xl border border-line-strong bg-surface p-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm text-ink">{r.name}</h3>
              <span className={`rounded-full border px-2 py-0.5 font-mono text-[0.6875rem] ${stateClass(r.state)}`}>{STATE_TEXT[r.state ?? "unknown"]}</span>
            </div>
            <p className="text-xs text-ink-2">{r.does}</p>
            <p className="font-mono text-xs text-ink">{r.now}</p>
            <a href={queueFileUrl(r.source)} className={`mt-auto font-mono text-[0.6875rem] ${linkClass}`}>{r.source}</a>
          </li>
        ))}
      </ul>
    </Region>
  );
}
