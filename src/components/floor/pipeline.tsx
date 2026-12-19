// The Factory's six stages left to right: across every project at the top of the overview, or for one
// focused project (`?project=frisco`). A funnel, every agent that works each stage, the tickets sitting there now (each with the agent that
// holds it), the two Commander gates, the review loop back to Build, Overwatch across the whole run,
// and a "happening now" list. Read-only like everything else: links go to GitHub, nothing acts.
// Colour names agents only (dots); the two gates are Factory orange, as on the Factory boards. Under each
// stage, the tested script that decides there (policy as code) and, from ops/factory.json, the stage's
// model and time limit. Pure: props in, markup out.
import { LOOP_AGENTS, TEAMS } from "@/src/domain/agents";
import type { FloorStage } from "@/src/domain/floor";
import { STAGE_LABELS, type LoopCard } from "@/src/domain/loop";
import { ageLabel } from "@/src/domain/mission-control";
import type { Pipeline, PipelineStage } from "@/src/domain/pipeline";
import { agentColor } from "@/src/domain/stage-color";
import { HoldReasonChip } from "../mission-control/hold-reason-chip";
import { queueFileUrl } from "@/src/config/github";
import { policyState, STAGE_KEY, STAGE_POLICY, type FactoryConfig } from "@/src/domain/guardrails";
import { AgentChip, Badge, GATE_CARD, GATE_TEXT, linkClass, NEUTRAL_DOT, PROJECT_TEXT, SWATCH } from "../mission-control/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What the stage does, in a few words, under its name. */
const DOES: Record<FloorStage, string> = {
  plan: "idea → design doc → tickets",
  green_light: "you approve: Backlog → Todo",
  build: "worktree, tests first, PR",
  review: "criteria, security, tests",
  decide: "green CI + your merge",
  done: "closed, status reported",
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

/** A dot in the holder's colour, or neutral when no agent has signed the ticket yet. */
function HolderDot({ agent }: { agent: string | null }) {
  const swatch = agent ? SWATCH[agentColor(agent)] : NEUTRAL_DOT;
  return <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full border border-line-strong ${swatch}`} />;
}

/** A ticket's project, in orange, on the all-projects pipeline (where tickets from every project share a stage). */
const ProjectTag = ({ card }: { card: LoopCard }) =>
  card.project ? <span data-ticket-project className={`shrink-0 whitespace-nowrap font-mono text-[0.6875rem] ${PROJECT_TEXT}`}>{card.project}</span> : null;

function Ticket({ card, showProject }: { card: LoopCard; showProject: boolean }) {
  return (
    <li className="relative flex min-w-0 items-center gap-1.5">
      <HolderDot agent={card.agent} />
      <a href={card.url} title={card.title} className={`shrink-0 whitespace-nowrap font-mono text-xs ${linkClass} after:absolute after:inset-0`}>{card.id}</a>
      {showProject && <ProjectTag card={card} />}
      <span className="truncate text-xs text-ink-3">{card.title}</span>
      {card.agent && <span className="sr-only">held by {card.agent}</span>}
    </li>
  );
}

/** The funnel bar: how full this stage is against the busiest stage. Decorative: the count says it. */
function Bar({ share }: { share: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 4" preserveAspectRatio="none" className="h-1.5 w-full overflow-hidden rounded-full">
      <rect width="100" height="4" className="fill-surface-2" />
      <rect width={Math.round(share * 100)} height="4" className="fill-ink" />
    </svg>
  );
}

/** The script that decides at this stage, as a dark policy-as-code tile; dashed when it is switched off. */
function Policy({ stage, config }: { stage: FloorStage; config: FactoryConfig | null }) {
  const p = STAGE_POLICY[stage];
  const state = policyState(stage, config);
  const key = STAGE_KEY[stage];
  const sc = key && config ? config.stages[key] : undefined;
  return (
    <div data-policy={p.script} data-policy-state={state ?? "unknown"} className={`mt-auto rounded-lg px-2 py-1.5 font-mono text-[0.6875rem] ${state === "off" ? "border border-dashed border-line-strong bg-surface text-ink-2" : "bg-ink text-canvas"}`}>
      <a href={queueFileUrl(p.path)} className="underline decoration-current/40 underline-offset-2 hover:decoration-current">{p.script}</a>
      <span className="block opacity-80">{p.decides}{state === "off" ? " · off" : state === null ? " · state unknown" : ""}</span>
      {sc && <span className="block opacity-80">{sc.model} · {sc.timeLimitMin} min limit</span>}
    </div>
  );
}

function Stage({ s, last, config, showProject }: { s: PipelineStage; last: boolean; config: FactoryConfig | null; showProject: boolean }) {
  return (
    <li
      data-stage={s.stage}
      data-gate={s.gate || undefined}
      className={`relative flex min-w-0 flex-col gap-2 rounded-xl p-3 ${s.gate ? GATE_CARD : "border border-line-strong bg-surface"}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm text-ink"><span className={`mr-1 font-mono text-xs ${s.gate ? GATE_TEXT : "text-ink-3"}`}>0{s.n}</span>{s.label}</h3>
        {s.gate && <span className={`font-mono text-[0.6875rem] uppercase ${GATE_TEXT}`}>gate · you</span>}
      </div>
      <p className="font-mono text-[0.6875rem] text-ink-3">{DOES[s.stage]}</p>
      <p data-sdlc className="text-[0.6875rem] text-ink-2">{SDLC_PHASE[s.stage]}</p>
      <p className="flex items-baseline gap-2">
        <span aria-hidden="true" data-count={s.count} className="font-mono text-2xl text-ink">{s.count}</span>
        <span className="sr-only">{plural(s.count, "ticket")}</span>
      </p>
      <Bar share={s.share} />
      <ul aria-label={`${s.label}: agents`} className="flex flex-wrap gap-1">
        {LOOP_AGENTS[s.stage].map((a) => (
          <li key={a.agent} className="contents">
            <AgentChip agent={a.agent} name={a.agent === "Commander" ? "You" : a.name} />
            {a.teams && TEAMS.map((t) => <AgentChip key={t} agent={t} lead={a.agent} />)}
          </li>
        ))}
      </ul>
      {s.count === 0 ? (
        <p className="text-xs text-ink-3">Nothing here</p>
      ) : (
        <ul aria-label={`${s.label}: tickets`} className="flex flex-col gap-1 border-t border-line pt-2">
          {s.cards.map((c) => <Ticket key={c.id} card={c} showProject={showProject} />)}
          {s.more > 0 && <li className="font-mono text-xs text-ink-3">+{s.more} more</li>}
        </ul>
      )}
      <Policy stage={s.stage} config={config} />
      {!last && (
        <span aria-hidden="true" className="absolute -right-2.5 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-surface font-mono text-xs text-ink-2 lg:flex">
          →
        </span>
      )}
    </li>
  );
}

function HappeningNow({ p, now, showProject }: { p: Pipeline; now: Date; showProject: boolean }) {
  if (p.now.length === 0) {
    const next = p.stages.find((s) => s.stage === "green_light")!.count;
    const waiting = p.stages.find((s) => s.stage === "plan")!.count;
    return (
      <p className="text-ink-2">
        Nothing is being built or reviewed right now.{" "}
        {next > 0 ? `${plural(next, "approved ticket")} wait for Overwatch to dispatch a builder.` : waiting > 0 ? `${plural(waiting, "ticket")} in Plan wait for your approval.` : "The pipeline is empty."}
      </p>
    );
  }
  return (
    <ol aria-label="Happening now" className="divide-y divide-line">
      {p.now.map(({ card, stage }) => (
        <li key={card.id} className="relative flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <span className="w-16 shrink-0 font-mono text-xs uppercase text-ink-3">{STAGE_LABELS[stage]}</span>
          <a href={card.url} className={`whitespace-nowrap font-mono text-xs ${linkClass} after:absolute after:inset-0`}>{card.id}</a>
          {showProject && <ProjectTag card={card} />}
          <span className="min-w-0 flex-1 break-words text-ink">{card.title}</span>
          <span className="flex shrink-0 items-center gap-2">
            {stage === "decide" ? <Badge tone="commander">needs you</Badge> : card.agent ? <AgentChip agent={card.agent} /> : <span className="text-xs text-ink-3">unsigned</span>}
            {stage === "review" && card.round != null && <Badge tone={card.round === 3 ? "sentinel" : "neutral"}>R{card.round}/3</Badge>}
            <HoldReasonChip reason={card.holdReason} />
            <span className="font-mono text-xs text-ink-2">moved {ageLabel(card.updatedAt, now)} ago</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** `showProject` tags each ticket with its project (the all-projects pipeline at the top of the overview). */
export function PipelineView({ pipeline: p, now, config = null, showProject = false }: { pipeline: Pipeline; now: Date; config?: FactoryConfig | null; showProject?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-wrap gap-x-6 gap-y-2" aria-label={`${p.project} at a glance`}>
        {[
          ["open", p.open],
          ["building or in review", p.inFlight],
          ["need you", p.needsYou],
          ["done (7 days)", p.done],
        ].map(([label, n]) => (
          <div key={label} className="flex items-baseline gap-2">
            <dd className="font-mono text-xl text-ink">{n}</dd>
            <dt className="text-xs text-ink-2">{label}</dt>
          </div>
        ))}
        <div className="flex items-baseline gap-2">
          <dt className="text-xs text-ink-2">last move</dt>
          <dd className="font-mono text-xs text-ink">{p.lastMove ? `${ageLabel(p.lastMove, now)} ago` : "none yet"}</dd>
        </div>
      </dl>
      <p className="sr-only">
        {`The pipeline runs Plan, Approve, Build, Review, Merge, Done. You decide at Approve and Merge. Review sends fixes back to Build for up to 3 rounds. Overwatch dispatches every 20 minutes and watches every stage.`}
      </p>
      <ol aria-label="Pipeline" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:gap-4">
        {p.stages.map((s, i) => <Stage key={s.stage} s={s} last={i === p.stages.length - 1} config={config} showProject={showProject} />)}
      </ol>
      <div aria-hidden="true" className="hidden font-mono text-xs text-ink-2 lg:grid lg:grid-cols-6 lg:gap-4">
        <span className="col-start-3 col-end-5 rounded-md border border-dashed border-line-strong px-2 py-1 text-center">
          ↩ Review sends findings back to Build · up to 3 rounds, then it comes to you
        </span>
        <span className="col-start-1 col-end-7 mt-2 rounded-md border border-dashed border-line-strong px-2 py-1 text-center">
          ↻ Done feeds the next idea back into Plan
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-3 py-2">
        <AgentChip agent="Overwatch" />
        <span className="text-xs text-ink-2">dispatches every 20 minutes, routes the next ticket and watches every stage. The kill switch and caps stop every agent.</span>
      </div>
      <section aria-labelledby="happening-now">
        <h3 id="happening-now" className="eyebrow mb-1">Happening now</h3>
        <HappeningNow p={p} now={now} showProject={showProject} />
      </section>
    </div>
  );
}
