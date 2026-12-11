// Header bar: Factory label, Loop mark and wordmark, overall state, last refresh and the four counts.
// Needs Commander links to the Merge stage of the build loop (#stage-merge).
// Optional: the kill-switch badge (state as last reported to the queue) and a stale-data banner.
import type { HeaderCounts } from "@/src/domain/mission-control";
import type { KillSwitch } from "@/src/domain/model";
import { agentColor } from "@/src/domain/stage-color";
import { KillSwitchBadge, StaleBanner } from "./header-status";
import { Logo } from "./logo";
import { Badge, NEUTRAL_DOT, SENTINEL_TEXT, SWATCH, Time } from "./ui";

const COUNTS: ReadonlyArray<[label: string, key: Exclude<keyof HeaderCounts, "attention">]> = [
  ["Active agents", "activeAgents"],
  ["Open PRs", "openPrs"],
  ["Red CI", "redCi"],
  ["Needs Commander", "needsCommander"],
];

/** Red CI above zero reads in Sentinel red (CI fail); every other count stays ink. */
const countClass = (key: keyof HeaderCounts, n: number | null) => (key === "redCi" && (n ?? 0) > 0 ? SENTINEL_TEXT : "text-ink");

const Unknown = () => <><span aria-hidden="true">—</span><span className="sr-only">unknown</span></>;

interface Props {
  counts: HeaderCounts;
  fetchedAt: string;
  /** The kill switch as last reported; absent draws no badge, `{ on: null }` draws "unknown". */
  killSwitch?: KillSwitch;
  /** ISO time GitHub became unreachable, when the page is showing the last good data. */
  staleSince?: string;
  /** The page is showing recorded sample data (fixture mode or the public demo), not the live queue. */
  sampleData?: boolean;
}

export function Header({ counts, fetchedAt, killSwitch, staleSince, sampleData }: Props) {
  const { attention } = counts;
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line bg-surface px-4 py-3 sm:px-6">
      <div className="flex items-center gap-3">
        {/* Needs attention: the Commander's green dot (it waits on you); all clear: neutral. */}
        <span aria-hidden="true" data-state-dot={attention ? "commander" : "neutral"} className={`h-3 w-3 rounded-full ${attention ? SWATCH[agentColor("Commander")] : NEUTRAL_DOT}`} />
        <Logo />
        <div className="flex flex-col">
          <span className="eyebrow">Factory · Agentic Build System</span>
          <h1 className="text-xl text-ink">War Room</h1>
        </div>
        <span className={`font-mono text-xs ${attention ? "text-ink" : "text-ink-2"}`}>{attention ? "Needs attention" : "All clear"}</span>
        {sampleData && <span data-sample-data><Badge tone="neutral">Demo · sample data, not live</Badge></span>}
      </div>
      {killSwitch && <KillSwitchBadge killSwitch={killSwitch} />}
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {COUNTS.map(([label, key]) => (
          <div key={key} className="flex items-baseline gap-1.5">
            <dt className="text-ink-2">{label}</dt>
            <dd className={`font-mono text-sm ${countClass(key, counts[key])}`}>
              {counts[key] === null ? <Unknown /> : key === "needsCommander" ? <a href="#stage-merge" className="underline decoration-line-strong underline-offset-2 hover:decoration-ink">{counts[key]}</a> : counts[key]}
            </dd>
          </div>
        ))}
      </dl>
      <p className="font-mono text-xs text-ink-3">
        Updated <Time iso={fetchedAt} />
      </p>
      {staleSince && <StaleBanner since={staleSince} />}
    </header>
  );
}
