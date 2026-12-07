// Build loop: the first thing on the page. Six stages clockwise (Plan → Done → back to Plan),
// every agent named in each stage it works in, live counts, Overwatch in the centre.
// Colour belongs to agents (dots on chips); stage cards are neutral surfaces. Pure: props in, markup out.
import { LOOP_AGENTS, TEAMS, type LoopAgent } from "@/src/domain/agents";
import { FLOOR_STAGES, type FloorCounts, type FloorStage } from "@/src/domain/floor";
import { AgentChip } from "../mission-control/ui";

const LABEL: Record<FloorStage, string> = {
  plan: "Plan",
  green_light: "Approve",
  build: "Build",
  review: "Review",
  decide: "Merge",
  done: "Done",
};

/** The SDLC phase each stage carries out: the Factory's build loop is the software development life cycle. */
export const SDLC_PHASE: Record<FloorStage, string> = {
  plan: "Planning · Requirements · Design",
  green_light: "Approval (sign-off)",
  build: "Implementation",
  review: "Testing · Code review",
  decide: "Release (deploy)",
  done: "Maintenance · Monitoring",
};

/** Clockwise on a 3-column grid: 1 2 3 on top, 6 5 4 below, Overwatch in the middle row. */
const PLACE: Record<FloorStage, string> = {
  plan: "md:col-start-1 md:row-start-1",
  green_light: "md:col-start-2 md:row-start-1",
  build: "md:col-start-3 md:row-start-1",
  review: "md:col-start-3 md:row-start-3",
  decide: "md:col-start-2 md:row-start-3",
  done: "md:col-start-1 md:row-start-3",
};

/** Where the loop goes next, shown at the foot of each card (decorative: the list order says it). */
const NEXT: Record<FloorStage, string> = {
  plan: "→ Approve",
  green_light: "→ Build",
  build: "↓ Review",
  review: "← Merge",
  decide: "← Done",
  done: "↻ back to Plan · next idea",
};

const ticketText = (n: number) => `${n} ${n === 1 ? "ticket" : "tickets"}`;

function Agent({ a }: { a: LoopAgent }) {
  return (
    <li className="flex flex-col gap-1">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <AgentChip agent={a.agent} name={a.name} />
        <span className="text-xs text-ink-2">{a.role}</span>
      </span>
      {a.teams && (
        <ul aria-label={`Teams under ${a.agent}`} className="ml-3 flex flex-col gap-1 border-l border-line-strong pl-3">
          {TEAMS.map((t) => (
            <li key={t} className="flex flex-wrap items-center gap-x-2">
              <AgentChip agent={t} lead={a.agent} />
              <span className="text-xs text-ink-3">{a.teams}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Stage({ stage, n, count, needsYou }: { stage: FloorStage; n: number; count: number; needsYou: number }) {
  const label = LABEL[stage];
  return (
    <li
      id={stage === "decide" ? "stage-merge" : undefined}
      data-stage={stage}
      className={`card flex min-w-0 flex-col gap-3 p-3 ${PLACE[stage]}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm text-ink">
          <span className="mr-1 font-mono text-xs text-ink-3">{n}</span> {label}
        </h3>
        <span aria-hidden="true" data-count={count} className="font-mono text-lg text-ink">{count}</span>
        <span className="sr-only">{ticketText(count)}</span>
      </div>
      <p data-sdlc className="-mt-2 font-mono text-[0.6875rem] uppercase tracking-wide text-ink-3">SDLC: {SDLC_PHASE[stage]}</p>
      {stage === "decide" && needsYou > 0 && (
        <a href="#stage-merge" className="self-start rounded-full bg-green px-2 py-0.5 font-mono text-xs text-on-color">
          {needsYou} need you
        </a>
      )}
      <ul aria-label={`${label}: who works here`} className="flex flex-col gap-2">
        {LOOP_AGENTS[stage].map((a) => <Agent key={a.agent} a={a} />)}
      </ul>
      {stage === "review" && (
        <p aria-hidden="true" className="self-start rounded-md border border-dashed border-line-strong px-2 py-0.5 font-mono text-xs text-ink-2">
          ↩ Build: fix, up to 3 rounds
        </p>
      )}
      <p aria-hidden="true" className="mt-auto font-mono text-xs text-ink-3">{NEXT[stage]}</p>
    </li>
  );
}

export function StageLoop({ counts }: { counts: FloorCounts }) {
  return (
    <div className="relative">
      <p className="sr-only">
        {`The build loop is the software development life cycle (SDLC). It runs Plan, Approve, Build, Review, Merge, Done, then back to Plan. Review sends fixes back to Build for up to 3 rounds. Overwatch dispatches every 20 minutes and watches all stages. ${counts.needsYou} waiting on you at Merge.`}
      </p>
      <ol aria-label="Build loop" className="grid gap-3 md:grid-cols-3 md:grid-rows-[auto_4.5rem_auto]">
        {FLOOR_STAGES.map((s, i) => (
          <Stage key={s} stage={s} n={i + 1} count={counts.stages[s]} needsYou={counts.needsYou} />
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 md:absolute md:inset-x-0 md:top-1/2 md:mt-0 md:-translate-y-1/2">
        <AgentChip agent="Overwatch" />
        <span className="font-mono text-xs text-ink-2">dispatches every 20 min · watches all stages</span>
      </div>
    </div>
  );
}
