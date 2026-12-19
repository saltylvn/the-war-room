// Run metrics: how the team is running (speed, cost, rework) over the last 7 days, per agent,
// from the dispatch log. Pure: props in, markup out; the maths lives in src/domain/run-metrics.
import type { Source } from "@/src/data/load-dashboard";
import { runMetrics, WINDOW_DAYS, type AgentRunMetrics, type DispatchLog } from "@/src/domain/run-metrics";
import { AgentChip, Notice, Region } from "../mission-control/ui";

const NA = "n/a";
const one = (x: number) => String(Math.round(x * 10) / 10);
const duration = (s: number | null) => (s === null ? NA : s < 60 ? `${one(s)} s` : `${one(s / 60)} min`);
const tokens = (n: number | null) => (n === null ? NA : n.toLocaleString("en-US"));
const avg = (n: number | null) => (n === null ? NA : one(n));

/** Log names (breacher, team-alpha, none) as people read them; Teams work under Sentinel. */
function Agent({ name }: { name: string }) {
  if (name === "none") return <span className="text-ink-2">No agent</span>;
  const label = name.split("-").map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");
  return name.startsWith("team-") ? <AgentChip agent={label} lead="Sentinel" /> : <AgentChip agent={label} />;
}

const COLUMNS = ["Agent", "Actions", "Median duration", "Tokens", "Mean fix attempts", "Mean review rounds"] as const;

function Table({ rows, unreadable }: { rows: AgentRunMetrics[]; unreadable: number }) {
  return (
    <div tabIndex={0} role="group" aria-label="Run metrics table" className="overflow-x-auto rounded-lg">
      <table className="w-full text-left">
        <caption className="pb-2 text-left text-ink-2">
          Per agent, last {WINDOW_DAYS} days{unreadable > 0 && ` · ${unreadable} unreadable`}
        </caption>
        <thead>
          <tr className="border-b border-line-strong">
            {COLUMNS.map((c) => <th key={c} scope="col" className="eyebrow py-2 pr-4 font-normal">{c}</th>)}
          </tr>
        </thead>
        <tbody className="font-mono">
          {rows.map((r) => (
            <tr key={r.agent} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 pr-4 font-sans font-normal"><Agent name={r.agent} /></th>
              <td className="py-2 pr-4">{r.actions}</td>
              <td className="py-2 pr-4">{duration(r.durMedian)}</td>
              <td className="py-2 pr-4">{tokens(r.tokTotal)}</td>
              <td className="py-2 pr-4">{avg(r.fixMean)}</td>
              <td className="py-2 pr-4">{avg(r.roundMean)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Body({ log, now }: { log: DispatchLog; now: Date }) {
  const rows = runMetrics(log.runs, now);
  const notes = [log.unreadable > 0 && `${log.unreadable} unreadable`, log.truncated && "more runs than one page: totals may be low"].filter(Boolean);
  if (rows.length === 0) {
    return (
      <p className="text-ink-2">
        No dispatch runs in the last {WINDOW_DAYS} days.{notes.length > 0 && ` (${notes.join("; ")})`}
      </p>
    );
  }
  return (
    <>
      <Table rows={rows} unreadable={log.unreadable} />
      {log.truncated && <p className="mt-2 text-xs text-ink-3">More runs than one page: totals may be low.</p>}
    </>
  );
}

/** The rows, or an inline notice when the log couldn't be read (never silently empty). */
export function RunMetricsPanel({ runs, now, n }: { runs: Source<DispatchLog>; now: Date; n?: number }) {
  return (
    <Region id="run-metrics" title="Run metrics" n={n}>
      {runs.status === "ok" ? <Body log={runs.data} now={now} /> : <Notice source="Dispatch log" reason={runs.reason} announce={false} />}
    </Region>
  );
}
