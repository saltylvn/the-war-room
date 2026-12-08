// The page ends like factory.png: live proof of throughput, then the operating rules.
// The merged count is never a partial sum: if a repo can't be read, it shows "—" and says why.
import type { DashboardData } from "@/src/data/load-dashboard";
import { CALL_SIGNS } from "@/src/domain/agents";

const RULES = ["human approves every merge", "one kill switch", "daily run caps"] as const;

function mergedNote(merged: DashboardData["merged"]): string | null {
  if (merged.status === "unavailable") return `Merged count not shown: GitHub ${merged.reason}.`;
  if (merged.data.status === "partial") return `Merged count not shown: could not read ${merged.data.failed.join(", ")}.`;
  return null;
}

export function FloorFooter({ merged }: { merged: DashboardData["merged"] }) {
  const total = merged.status === "ok" && merged.data.status === "ok" ? String(merged.data.total) : "—";
  const note = mergedNote(merged);
  const stats: [value: string, label: string][] = [
    [total, "PRs merged"],
    [String(CALL_SIGNS.length), "named agents"],
    ["$0", "extra spend"],
  ];
  return (
    <footer className="flex flex-col gap-4 border-t border-line pt-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <dl className="flex flex-wrap gap-x-10 gap-y-4">
          {stats.map(([value, label]) => (
            // Number first, label under it (factory.png); dd before dt is valid inside a div group.
            <div key={label} className="flex flex-col">
              <dd className="text-4xl font-light text-ink">{value}</dd><dt className="text-sm text-ink-2">{label}</dt>
            </div>
          ))}
        </dl>
        {note && <p className="mt-2 text-xs text-ink-3">{note}</p>}
      </div>
      <ul aria-label="Operating rules" className="flex flex-wrap gap-2">
        {RULES.map((r) => (
          <li key={r} className="font-mono text-xs text-ink-2 rounded-full border border-line-strong px-3 py-1">{r}</li>
        ))}
      </ul>
    </footer>
  );
}
