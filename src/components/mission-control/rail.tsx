// The Commander rail: what waits on the Commander (oldest first), then PR health.
import type { CiState, PullRequestSummary } from "@/src/adapters/github/github-adapter";
import type { Mission } from "@/src/adapters/linear/linear-adapter";
import { ageLabel } from "@/src/domain/mission-control";
import type { PrHealth } from "@/src/domain/pr-health";
import { Badge, linkClass, type Tone } from "./ui";

/** Queue already in rail order (commanderRail). The whole row is the link: a big tap target. */
export function NeedsCommander({ queue, now }: { queue: Mission[]; now: Date }) {
  if (queue.length === 0) return <p className="text-ink-3">Nothing waiting.</p>;
  return (
    <ol className="-mx-2 divide-y divide-line">
      {queue.map((m) => (
        <li key={m.id}>
          <a href={m.url} className="group flex min-h-11 items-baseline gap-2 rounded-lg px-2 py-2">
            <span className={`font-mono text-xs ${linkClass} group-hover:underline`}>{m.id}</span>
            <span className="min-w-0 flex-1 break-words text-ink">{m.title}</span>
            <span className="shrink-0 font-mono text-xs text-ink-2">{ageLabel(m.updatedAt, now)}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

const CI_TONE: Record<CiState, Tone> = { FAIL: "orange", pending: "neutral", none: "neutral", pass: "green" };

function PrRow({ p, now }: { p: PullRequestSummary; now: Date }) {
  return (
    <li className="relative flex items-baseline justify-between gap-2 py-1.5">
      <span className="min-w-0 break-words">
        <a href={p.url} className={`font-mono text-xs ${linkClass} after:absolute after:inset-0 after:rounded-[inherit]`}>{p.repo.split("/")[1]}#{p.number}</a>{" "}
        <span className="text-ink-2">{p.title}</span>
        {p.draft && <span className="ml-1 text-xs text-ink-3">draft</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="font-mono text-xs text-ink-2">{ageLabel(p.createdAt, now)}</span>
        <Badge tone={CI_TONE[p.ci]}>{p.ci}</Badge>
      </span>
    </li>
  );
}

export function PrHealthList({ health, now }: { health: PrHealth; now: Date }) {
  const { totals, pullRequests, bots, unavailable } = health;
  return (
    <>
      <p className="font-mono text-xs text-ink-3">{totals.open} open · {totals.failing} failing · {totals.pending} pending</p>
      {pullRequests.length === 0 && bots.length === 0 && <p className="mt-2 text-ink-3">No open pull requests.</p>}
      <ul className="mt-1 divide-y divide-line">{pullRequests.map((p) => <PrRow key={p.url} p={p} now={now} />)}</ul>
      {bots.length > 0 && (
        <>
          <h3 className="mt-3 font-mono text-xs uppercase text-ink-2">Bots {bots.length}</h3>
          <ul className="mt-1 divide-y divide-line">{bots.map((p) => <PrRow key={p.url} p={p} now={now} />)}</ul>
        </>
      )}
      {unavailable.map((u) => <p key={u.repo} className="mt-2 text-xs text-ink-3">{u.repo}: {u.reason}</p>)}
    </>
  );
}
