// The agent loop: six lanes (Plan → Done 7d). On mobile the lanes scroll sideways with snap;
// from md they form a 3×2 grid, which keeps titles readable beside the rail on desktop.
import type { LoopCard, LoopLane, LoopStage } from "@/src/domain/loop";
import { Badge, linkClass } from "./ui";

/** Lane titles where the view says more than the domain label. */
const TITLE: Partial<Record<LoopStage, string>> = { done: "Done 7d" };

const roundText = (round: LoopCard["round"]) => (round ? `R${round}/3` : "R?");

function Card({ card, stage }: { card: LoopCard; stage: LoopStage }) {
  return (
    // The id link stretches over the card (after:inset-0): the whole card is a 44px+ tap target.
    <li className="card relative p-3">
      <a href={card.url} className={`font-mono text-xs ${linkClass} after:absolute after:inset-0 after:rounded-[inherit]`}>{card.id}</a>
      <p className="mt-1 break-words text-ink">{card.title}</p>
      {(card.agent || stage === "review") && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {card.agent && <Badge tone="green">{card.agent}</Badge>}
          {stage === "review" && <Badge tone={card.round === 3 ? "orange" : "neutral"}>{roundText(card.round)}</Badge>}
        </p>
      )}
    </li>
  );
}

function Lane({ lane }: { lane: LoopLane }) {
  const id = `lane-${lane.stage}`;
  return (
    <section aria-labelledby={id} className="w-64 shrink-0 snap-start rounded-[var(--radius)] border border-line bg-surface-2 p-3 md:w-auto">
      <h3 id={id} className="flex items-baseline justify-between text-sm text-ink">
        {TITLE[lane.stage] ?? lane.label} <span className="font-mono text-xs text-ink-2">{lane.cards.length}</span>
      </h3>
      {lane.cards.length === 0 ? (
        <p className="mt-2 text-ink-3"><span aria-hidden="true">—</span><span className="sr-only">No missions</span></p>
      ) : (
        <ol className="mt-2 space-y-2">{lane.cards.map((c) => <Card key={c.id} card={c} stage={lane.stage} />)}</ol>
      )}
    </section>
  );
}

export function LoopLanes({ lanes, truncated }: { lanes: LoopLane[]; truncated: boolean }) {
  return (
    <>
      <div className="-mx-1 flex items-start snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 md:mx-0 md:grid md:grid-cols-3 md:items-stretch md:overflow-visible md:px-0 md:pb-0">
        {lanes.map((l) => <Lane key={l.stage} lane={l} />)}
      </div>
      {truncated && <p className="mt-2 text-xs text-ink-3">Showing the 250 most recently updated missions.</p>}
    </>
  );
}
