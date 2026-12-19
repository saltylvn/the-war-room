// Focus bar: pick one project to watch, or all of them. Each project is a plain link (`?project=frisco`),
// so a focused view is a URL you can bookmark or share; nothing is stored and nothing is written.
// Each link carries a mini funnel: its ticket count in each of the six stages. Pure: props in, markup out.
import Link from "next/link";
import { FLOOR_STAGES, type FloorRow } from "@/src/domain/floor";
import { focusHref, type Focus } from "@/src/domain/focus";
import { STAGE_LABELS } from "@/src/domain/loop";
import { stageCounts } from "@/src/domain/pipeline";
import { PROJECT_TEXT } from "../mission-control/ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Six bars, one per stage, height by count against this project's busiest stage. Decorative. */
function MiniFunnel({ counts }: { counts: number[] }) {
  const max = Math.max(1, ...counts);
  return (
    <svg aria-hidden="true" viewBox="0 0 34 12" className="h-3 w-9 shrink-0">
      {counts.map((c, i) => {
        const h = c === 0 ? 1 : Math.max(2, Math.round((c / max) * 12));
        return <rect key={i} x={i * 6} y={12 - h} width="4" height={h} rx="1" className={c === 0 ? "fill-line-strong" : "fill-current"} />;
      })}
    </svg>
  );
}

const pill = (current: boolean) =>
  `inline-flex min-h-11 items-center gap-2 rounded-full border px-3 py-1 text-sm ${current ? "border-ink bg-ink text-canvas" : "border-line-strong bg-surface text-ink hover:border-ink"}`;

export function FocusBar({ rows, focus }: { rows: FloorRow[]; focus: Focus }) {
  const current = focus.kind === "project" ? focus.project : null;
  return (
    <nav aria-label="Focus on a project">
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link href="/" aria-current={current === null ? "page" : undefined} className={pill(current === null)}>All projects</Link>
        </li>
        {rows.filter((r) => r.repo !== null).map((r) => {
          const open = r.total - r.cells.done.length;
          const counts = stageCounts(r);
          const label = `${r.project}: ${plural(open, "open ticket")}${r.hold === "held" ? ", on hold" : ""}. ${FLOOR_STAGES.map((s, i) => `${STAGE_LABELS[s]} ${counts[i]}`).join(", ")}`;
          return (
            <li key={r.project} data-focus={r.project}>
              <Link href={focusHref(r.project)} aria-current={current === r.project ? "page" : undefined} aria-label={label} className={pill(current === r.project)}>
                <span className={current === r.project ? undefined : r.hold === "held" ? "text-ink-3" : PROJECT_TEXT}>{r.project}</span>
                <span className="font-mono text-xs opacity-80">{open}</span>
                <MiniFunnel counts={counts} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
