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
      <span aria-hidden="true" className="mr-2 inline-block h-2 w-2 rounded-full bg-orange" />
      {source} unavailable: {reason}
    </p>
  );
}

export type Tone = "green" | "orange" | "neutral";

/** Atlas badge: hue at 13% fill, 35% border, text 70% hue mixed with ink (AA in both themes). */
const TONE: Record<Tone, string> = {
  green: "border-green/35 bg-green/13 text-[color-mix(in_oklab,var(--green)_70%,var(--ink))]",
  orange: "border-orange-ink/35 bg-orange-ink/13 text-[color-mix(in_oklab,var(--orange-ink)_70%,var(--ink))]",
  neutral: "border-line-strong bg-surface-2 text-ink-2",
};

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-xs ${TONE[tone]}`}>{children}</span>;
}

/** A link the keyboard can reach, with the 2px focus ring from globals.css. */
export const linkClass = "text-green underline-offset-2 hover:underline";
