// Shared building blocks for the mission-control view. React escapes all text, so ticket and
// GitHub content is always plain text; never use the raw-HTML escape hatch here.
import { agentColor } from "@/src/domain/stage-color";
import { GATE_TEXT, NEUTRAL_DOT, SWATCH, TONE, type Tone } from "./palette";

export { ATTENTION_DOT, COMMANDER_OUTLINE, GATE_CARD, GATE_TEXT, NEUTRAL_DOT, PROJECT_TEXT, SENTINEL_TEXT, SWATCH, type Tone } from "./palette";

const time = (iso: string) => `${iso.slice(11, 16)} UTC`;
export const Time = ({ iso }: { iso: string }) => <time dateTime={iso}>{time(iso)}</time>;

/** A titled card region; the heading labels it for assistive tech. */
/** `n` numbers the section in Factory orange ("01"), outside the heading so its name stays the title. */
export function Region({ id, title, n, className = "", children }: { id: string; title: React.ReactNode; n?: number; className?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className={`card min-w-0 p-4 ${className}`}>
      <div className="flex items-baseline gap-2">
        {n !== undefined && <span aria-hidden="true" data-section-n={n} className={`font-mono text-xs ${GATE_TEXT}`}>{String(n).padStart(2, "0")}</span>}
        <h2 id={id} className="eyebrow">{title}</h2>
      </div>
      <div className="mt-3 text-sm">{children}</div>
    </section>
  );
}

/** A source that couldn't be read: shown inline, never a broken page. */
/** One outage, one announcement: only the first notice per source gets role="status". */
export function Notice({ source, reason, announce = true }: { source: string; reason: string; announce?: boolean }) {
  return (
    <p role={announce ? "status" : undefined} className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink-2">
      <span aria-hidden="true" className={`mr-2 inline-block h-2 w-2 rounded-full ${NEUTRAL_DOT}`} />
      {source} unavailable: {reason}
    </p>
  );
}

/** Pill classes for a tone, for links that look like badges. */
export const badgeClass = (tone: Tone) => `inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-xs ${TONE[tone]}`;

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span data-tone={tone} className={badgeClass(tone)}>{children}</span>;
}

/** A link the keyboard can reach, with the 2px focus ring from globals.css. */
export const linkClass = "text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink";

/** An agent: a dot in its own colour and its name in ink (works for every colour, ink included). */
export function AgentChip({ agent, name, lead, children }: { agent: string; name?: string; lead?: string; children?: React.ReactNode }) {
  const color = agentColor(lead ? "Teams" : agent, lead);
  return (
    <span data-agent={agent} data-color={color} className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-2 py-0.5 text-xs text-ink">
      <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full border border-line-strong ${SWATCH[color]}`} />
      {name ?? agent}
      {children}
    </span>
  );
}
