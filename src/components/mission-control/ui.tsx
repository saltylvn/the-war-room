// Shared building blocks for the mission-control view. React escapes all text, so Linear and
// GitHub content is always plain text; never use the raw-HTML escape hatch here.
import { agentColor, type AgentColor } from "@/src/domain/stage-color";

const time = (iso: string) => `${iso.slice(11, 16)} UTC`;
export const Time = ({ iso }: { iso: string }) => <time dateTime={iso}>{time(iso)}</time>;

/** A titled card region; the heading labels it for assistive tech. */
export function Region({ id, title, className = "", children }: { id: string; title: string; className?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className={`card min-w-0 p-4 ${className}`}>
      <h2 id={id} className="eyebrow">{title}</h2>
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

/** Badge tones. Every colour names an agent: Sentinel red (CI fail, review round 3, failing PRs),
 * Commander green (waits on the Commander); everything else is neutral, CI pass included. */
export type Tone = "sentinel" | "commander" | "neutral";

const TONE: Record<Tone, string> = {
  sentinel: "border-red bg-red text-on-color",
  commander: "border-green bg-green text-on-color",
  neutral: "border-line-strong bg-surface text-ink-2",
};

/** Pill classes for a tone, for links that look like badges. */
export const badgeClass = (tone: Tone) => `inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-xs ${TONE[tone]}`;

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span data-tone={tone} className={badgeClass(tone)}>{children}</span>;
}

/** Commander-green outline: a card waiting on the Commander. */
export const COMMANDER_OUTLINE = "border-2 border-green";
/** Sentinel red as text (red CI counts): red-ink keeps AA contrast; fills are never text. */
export const SENTINEL_TEXT = "text-red-ink";
/** A neutral status dot (no agent). */
export const NEUTRAL_DOT = "bg-line-strong";

/** A link the keyboard can reach, with the 2px focus ring from globals.css. */
export const linkClass = "text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink";

export const SWATCH: Record<AgentColor, string> = {
  green: "bg-green",
  ink: "bg-ink",
  yellow: "bg-yellow",
  purple: "bg-purple",
  blue: "bg-blue",
  red: "bg-red",
  pink: "bg-pink",
  "blue-tint": "bg-blue-tint",
  "red-tint": "bg-red-tint",
  neutral: "bg-line-strong",
};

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
