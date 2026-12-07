// Shared building blocks for the mission-control view. React escapes all text, so Linear and
// GitHub content is always plain text; never use the raw-HTML escape hatch here.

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
      <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rounded-full bg-red" />
      {source} unavailable: {reason}
    </p>
  );
}

export type Tone = "yellow" | "blue" | "green" | "red" | "neutral";

/** Factory badge: a solid stage fill with on-color text (AA), or neutral hairline. */
const TONE: Record<Tone, string> = {
  yellow: "border-yellow bg-yellow text-on-color",
  blue: "border-blue bg-blue text-on-color",
  green: "border-green bg-green text-on-color",
  red: "border-red bg-red text-on-color",
  neutral: "border-line-strong bg-surface text-ink-2",
};

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-xs ${TONE[tone]}`}>{children}</span>;
}

/** A link the keyboard can reach, with the 2px focus ring from globals.css. */
export const linkClass = "text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink";
