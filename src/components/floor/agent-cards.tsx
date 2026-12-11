// Agent grid (factory.png), live: who each agent is, what it is doing now, and what it never does.
// Copy comes from AGENT_CARDS (src/domain/agents.ts); live lines from agentStatus. Pure: props in, markup out.
import { ticketUrl } from "@/src/config/github";
import { AGENT_CARDS, liveStatus, TEAMS, type AgentCard, type Roster } from "@/src/domain/agents";
import { agentColor } from "@/src/domain/stage-color";
import { linkClass, SWATCH } from "../mission-control/ui";

function Dot({ agent }: { agent: string }) {
  const dot = "h-3 w-3 shrink-0 rounded-full border border-line-strong";
  if (agent === "Teams") {
    // Two half-dots: Teams work under Breacher (blue-tint) and Sentinel (red-tint).
    return (
      <span aria-hidden="true" data-dot className={`${dot} flex overflow-hidden`}>
        <span className={`h-full w-1/2 ${SWATCH["blue-tint"]}`} />
        <span className={`h-full w-1/2 ${SWATCH["red-tint"]}`} />
      </span>
    );
  }
  return <span aria-hidden="true" data-dot className={`${dot} ${SWATCH[agentColor(agent)]}`} />;
}

function Live({ card, roster, repoOfTicket }: { card: AgentCard; roster: Roster | null; repoOfTicket: (id: string) => string | null }) {
  if (card.live === null) return <><span aria-hidden="true">—</span><span className="sr-only">not tracked</span></>;
  if (roster === null) return <>unknown</>;
  if (card.live === "queue") {
    return <a href="#stage-merge" className={linkClass}>{roster.commanderQueue.length} waiting</a>;
  }
  const status = roster.agents.find((a) => a.callSign === card.live);
  const l = status ? liveStatus(status.activity, repoOfTicket) : ({ kind: "idle" } as const);
  if (l.kind === "idle") return <>idle</>;
  // The link is built from the GH-<n> id alone; an id of any other shape shows as plain text.
  const href = ticketUrl(l.ticket);
  return (
    <>
      {l.kind} {href ? <a href={href} className={linkClass}>{l.ticket}</a> : l.ticket}
      {l.repo && ` · ${l.repo}`}
      {l.more > 0 && ` +${l.more}`}
    </>
  );
}

interface Props {
  /** Live status from the tickets; null when they are unavailable (live lines read "unknown"). */
  roster: Roster | null;
  /** Ticket id → repo short name, for the live line. */
  repoOfTicket: (id: string) => string | null;
}

export function AgentCards({ roster, repoOfTicket }: Props) {
  return (
    <ul aria-label="Agents" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {AGENT_CARDS.map((card) => (
        <li key={card.agent} data-card={card.agent} className="card flex min-w-0 flex-col gap-2 p-3">
          <div className="flex items-center gap-2">
            <Dot agent={card.agent} />
            <h3 className="font-medium text-ink">{card.name}</h3>
          </div>
          <p className="font-mono text-xs uppercase text-ink-2">{card.role}</p>
          <p className="text-sm text-ink-2">{card.description}</p>
          {card.agent === "Teams" && (
            <p className="text-xs text-ink-3">{TEAMS.join(", ")} · for Breacher and Sentinel</p>
          )}
          <p data-live className="font-mono text-xs text-ink">
            <Live card={card} roster={roster} repoOfTicket={repoOfTicket} />
          </p>
          <p data-boundary className="mt-auto border-t border-line pt-2 text-xs text-ink-3">{card.boundary}</p>
        </li>
      ))}
    </ul>
  );
}
