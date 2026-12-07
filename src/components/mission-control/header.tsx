// Header bar: wordmark, overall state, stand-down, last refresh and the four counts.
import type { HeaderCounts } from "@/src/domain/mission-control";
import { Time } from "./ui";

const COUNTS: ReadonlyArray<[label: string, key: Exclude<keyof HeaderCounts, "attention">]> = [
  ["Active agents", "activeAgents"],
  ["Open PRs", "openPrs"],
  ["Red CI", "redCi"],
  ["Needs Commander", "needsCommander"],
];

/** Counts that need the Commander's eye turn orange when above zero. */
const ALERT = new Set<keyof HeaderCounts>(["redCi", "needsCommander"]);

const Unknown = () => <><span aria-hidden="true">—</span><span className="sr-only">unknown</span></>;

export function Header({ counts, fetchedAt }: { counts: HeaderCounts; fetchedAt: string }) {
  const { attention } = counts;
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line bg-surface px-4 py-3 sm:px-6">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`h-3 w-3 rounded-full ${attention ? "bg-orange" : "bg-green"}`} />
        <h1 className="text-lg text-green">War Room</h1>
        <span className={`font-mono text-xs ${attention ? "text-orange-ink" : "text-green"}`}>{attention ? "Needs attention" : "All clear"}</span>
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {COUNTS.map(([label, key]) => (
          <div key={key} className="flex items-baseline gap-1.5">
            <dt className="text-ink-2">{label}</dt>
            <dd className={`font-mono text-sm ${ALERT.has(key) && (counts[key] ?? 0) > 0 ? "text-orange-ink" : "text-ink"}`}>{counts[key] ?? <Unknown />}</dd>
          </div>
        ))}
      </dl>
      <p className="font-mono text-xs text-ink-3">
        Stand-down: unknown · Updated <Time iso={fetchedAt} />
      </p>
    </header>
  );
}
