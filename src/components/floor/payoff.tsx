// Payoff: is the Factory faster? Factory PRs against the same repos' other ("before") PRs, from
// merged PR history. Evidence over estimates: every number carries its sample size, and a side
// with fewer than MIN_SAMPLE PRs shows "not enough data", never a ratio. Pure render.
import type { DashboardData } from "@/src/data/load-dashboard";
import { MIN_SAMPLE, payoff, ticketStarts, type Comparison, type SideStats, type SizeBucket, type Week, type WeekSide } from "@/src/domain/payoff";
import { PAYOFF_BAR, PAYOFF_SWATCH } from "../mission-control/palette";
import { Notice } from "../mission-control/ui";

const SIZES: [SizeBucket, string][] = [
  ["small", "≤100 lines"],
  ["medium", "101–400 lines"],
  ["large", ">400 lines"],
];

const hours = (h: number) => `${h < 100 ? h.toFixed(1) : Math.round(h)} h`;
const times = (r: number, up: string, down: string) => (r === 1 ? "same" : r < 1 ? `${(1 / r).toFixed(1)}× ${down}` : `${r.toFixed(1)}× ${up}`);
const points = (p: number) => `${p > 0 ? "+" : p < 0 ? "−" : "±"}${Math.abs(p).toFixed(0)} pts`;

interface Metric {
  label: string;
  /** The sample behind this metric (rework has its own: PRs at least 7 days old). */
  n: (s: SideStats) => number;
  value: (s: SideStats) => string | null;
  change: (c: NonNullable<Comparison["change"]>) => string | null;
}

const METRICS: Metric[] = [
  { label: "PR open → merge (median)", n: (s) => s.n, value: (s) => (s.medianOpenToMergeH === null ? null : hours(s.medianOpenToMergeH)), change: (c) => (c.openToMerge === null ? null : times(c.openToMerge, "slower", "faster")) },
  { label: "PRs merged per active day", n: (s) => s.n, value: (s) => s.perActiveDay?.toFixed(1) ?? null, change: (c) => (c.perActiveDay === null ? null : times(c.perActiveDay, "more", "fewer")) },
  { label: "Reworked after merge (PRs ≥7 days old)", n: (s) => s.reworkN, value: (s) => (s.reworkShare === null ? null : `${Math.round(s.reworkShare * 100)}%`), change: (c) => (c.reworkPoints === null ? null : points(c.reworkPoints)) },
];

const N = ({ n }: { n: number }) => <span className="ml-1 font-mono text-xs text-ink-3">n={n}</span>;

function Value({ side, metric }: { side: SideStats; metric: Metric }) {
  const n = metric.n(side);
  const v = n >= MIN_SAMPLE ? metric.value(side) : null;
  return <td className="py-1 pr-3">{v ?? "not enough data"} <N n={n} /></td>;
}

function Rows({ cmp, prefix = "" }: { cmp: Comparison; prefix?: string }) {
  return METRICS.map((m) => (
    <tr key={prefix + m.label} className="border-t border-line">
      <th scope="row" className="py-1 pr-3 text-left font-normal text-ink-2">{prefix}{m.label}</th>
      <Value side={cmp.before} metric={m} />
      <Value side={cmp.factory} metric={m} />
      <td className="py-1">{(cmp.change && m.change(cmp.change)) ?? "not enough data"}</td>
    </tr>
  ));
}

function Table({ caption, children }: { caption: string; children: React.ReactNode }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead className="text-left font-mono text-xs text-ink-3">
        <tr><th scope="col" className="font-normal">Metric</th><th scope="col" className="font-normal">Before</th><th scope="col" className="font-normal">Factory</th><th scope="col" className="font-normal">Change</th></tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

const weekLabel = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Grouped bars per week: Factory solid, before hollow. The figcaption carries every value as text. */
function Bars({ title, weeks, value, fmt }: { title: string; weeks: Week[]; value: (s: WeekSide) => number | null; fmt: (v: number) => string }) {
  const max = Math.max(1, ...weeks.flatMap((w) => [value(w.factory) ?? 0, value(w.before) ?? 0]));
  const say = (s: WeekSide) => (value(s) === null ? "none" : fmt(value(s)!));
  const bar = (s: WeekSide, side: "factory" | "before", x: number) => {
    const h = ((value(s) ?? 0) / max) * 100;
    return <rect data-side={side} x={x} y={110 - h} width={18} height={h} strokeWidth={1.5} className={PAYOFF_BAR[side]} />;
  };
  return (
    <figure className="min-w-0">
      <svg viewBox="0 0 360 130" role="img" aria-label={title} className="h-auto w-full">
        <line x1={0} x2={360} y1={110} y2={110} strokeWidth={1} className="stroke-line-strong" />
        {weeks.map((w, i) => (
          <g key={w.start}>
            {bar(w.before, "before", i * 60 + 10)}
            {bar(w.factory, "factory", i * 60 + 31)}
            <text x={i * 60 + 30} y={125} textAnchor="middle" className="fill-ink-3 font-mono text-[10px]">{weekLabel(w.start)}</text>
          </g>
        ))}
      </svg>
      <figcaption className="text-xs text-ink-2">
        {title}. Legend: Factory (solid), before (hollow). {weeks.map((w) => `${weekLabel(w.start)}: Factory ${say(w.factory)}, before ${say(w.before)}`).join("; ")}.
      </figcaption>
    </figure>
  );
}

export function PayoffPanel({ history, tickets, now }: { history: DashboardData["history"]; tickets: DashboardData["tickets"]; now: Date }) {
  if (history.status === "unavailable") return <Notice source="GitHub" reason={history.reason} />;
  const starts = tickets.status === "ok" ? ticketStarts(tickets.data.missions) : new Map<number, string>();
  const p = payoff(history.data.prs, starts, now);
  const ticket = tickets.status === "unavailable" ? "Tickets unavailable" : p.ticketToMerge.n >= MIN_SAMPLE && p.ticketToMerge.medianH !== null ? hours(p.ticketToMerge.medianH) : "not enough data";

  return (
    <div className="flex flex-col gap-4">
      <Table caption="Before vs Factory, all merged PRs"><Rows cmp={p.overall} /></Table>
      <p>
        Ticket start → merge (Factory only): {ticket}
        {tickets.status === "ok" && <N n={p.ticketToMerge.n} />}
      </p>
      <details>
        <summary className="cursor-pointer text-ink-2">Like-for-like by size</summary>
        <Table caption="Before vs Factory by PR size">
          {SIZES.map(([b, label]) => <Rows key={b} cmp={p.bySize[b]} prefix={`${label} · `} />)}
        </Table>
      </details>
      <div className="grid gap-4 sm:grid-cols-2">
        <Bars title="PR open → merge, median hours per week, last 6 weeks" weeks={p.weekly} value={(s) => s.medianOpenToMergeH} fmt={hours} />
        <Bars title="PRs merged per week, last 6 weeks" weeks={p.weekly} value={(s) => s.merged} fmt={String} />
      </div>
      <p aria-hidden="true" className="flex gap-4 font-mono text-xs text-ink-2">
        <span><span className={`mr-1 inline-block h-2.5 w-2.5 ${PAYOFF_SWATCH.factory}`} />Factory</span>
        <span><span className={`mr-1 inline-block h-2.5 w-2.5 ${PAYOFF_SWATCH.before}`} />before</span>
      </p>
      <ul className="list-disc pl-5 text-xs text-ink-3">
        <li>“Before” PRs may also be AI-assisted.</li>
        <li>n = merged PRs behind each number; fewer than {MIN_SAMPLE} on a side shows “not enough data”.</li>
        <li>Reworked: a later revert or fix PR within 7 days touched the same file. Rework can miss PRs with more than 100 files (only the first 100 files per PR are read).</li>
        <li>The last 300 merged PRs per repo, by the date they were opened (GitHub can’t sort by merge date).</li>
        <li>Repos on hold still count: a hold pauses new work, not past PRs.</li>
        <li>“Before” includes bot PRs such as Dependabot. A hand-made PR on a ticket branch name (saltylvn/ops-N-…) counts as Factory.</li>
        <li>The rework share uses only PRs merged at least 7 days ago (newer ones haven’t had the full window). Fix words: fix, fixes, fixed, hotfix, bugfix, revert; “Fixing” and “Reverting” don’t count as fix words.</li>
        {history.data.unreadable.length > 0 && <li>Not counted (could not read): {history.data.unreadable.join(", ")}</li>}
      </ul>
    </div>
  );
}
