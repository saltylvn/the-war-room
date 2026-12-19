// Factory floor: one row per project (with its repo, open PRs and CI) × the six loop stages.
// Two groups only: every project not on hold is a row (even with no tickets or PRs); projects on
// hold (Factory settings doc) fold into their own section with only their counts.
// Desktop (lg): a six-column grid under one set of column headers. Mobile: each project stacks
// its stages in order and hides the empty ones. Colour names agents only: the failing badge is
// Sentinel red, the needs-you outline is Commander green. Pure: props in, markup out.
import { QUEUE_ISSUES_URL } from "@/src/config/github";
import type { CiState, PullRequestSummary } from "@/src/domain/model";
import { focusHref } from "@/src/domain/focus";
import { FLOOR_STAGES, splitByHold, type FloorRow, type FloorStage } from "@/src/domain/floor";
import { STAGE_LABELS, type LoopCard } from "@/src/domain/loop";
import { ageLabel } from "@/src/domain/mission-control";
import type { RepoPrs } from "@/src/domain/pr-health";
import { HoldReasonChip } from "../mission-control/hold-reason-chip";
import { AgentChip, Badge, COMMANDER_OUTLINE, linkClass, Notice, PROJECT_TEXT, type Tone } from "../mission-control/ui";

/** Cards shown per cell before "+n more". */
export const CELL_CAP = 5;
/** Where "+n more" goes when a row has no repo page (Unassigned): the queue's issue list. */
const GRID = "lg:grid lg:grid-cols-6 lg:gap-2";
/** CI fail is Sentinel red; pass, pending and none are neutral (the label says which). */
const CI_TONE: Record<CiState, Tone> = { FAIL: "sentinel", pending: "neutral", none: "neutral", pass: "neutral" };

const slug = (project: string) => project.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const roundText = (round: LoopCard["round"]) => (round ? `R${round}/3` : "R?");

function Card({ card, stage }: { card: LoopCard; stage: FloorStage }) {
  const needsYou = stage === "decide";
  return (
    // The id link stretches over the card (after:inset-0): the whole card is a 44px+ tap target.
    <li className={`relative rounded-xl bg-surface p-3 ${needsYou ? COMMANDER_OUTLINE : "border border-line-strong"}`}>
      <a href={card.url} className={`font-mono text-xs ${linkClass} after:absolute after:inset-0 after:rounded-[inherit]`}>{card.id}</a>
      <p className="mt-1 break-words text-ink">{card.title}</p>
      {(card.agent || stage === "review" || needsYou || card.holdReason != null) && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {card.agent && <AgentChip agent={card.agent} />}
          {stage === "review" && <Badge tone={card.round === 3 ? "sentinel" : "neutral"}>{roundText(card.round)}</Badge>}
          {needsYou && <Badge tone="commander">needs you</Badge>}
          <HoldReasonChip reason={card.holdReason} />
        </p>
      )}
    </li>
  );
}

function Cell({ row, stage, anchor }: { row: FloorRow; stage: FloorStage; anchor: boolean }) {
  const cards = row.cells[stage];
  const more = cards.length - CELL_CAP;
  return (
    <div
      id={anchor ? "stage-merge" : undefined}
      data-stage={stage}
      className={`${cards.length === 0 ? "hidden lg:block " : ""}min-w-0 scroll-mt-4 rounded-xl bg-canvas p-2`}
    >
      <h4 className="mb-2 flex items-baseline justify-between font-mono text-xs uppercase text-ink-2 lg:sr-only">
        {STAGE_LABELS[stage]} <span>{cards.length}</span>
      </h4>
      {cards.length === 0 ? (
        <p className="px-1 text-ink-3"><span aria-hidden="true">—</span><span className="sr-only">No tickets</span></p>
      ) : (
        <ol className="space-y-2">{cards.slice(0, CELL_CAP).map((c) => <Card key={c.id} card={c} stage={stage} />)}</ol>
      )}
      {more > 0 && (
        <a href={row.url ?? QUEUE_ISSUES_URL} className={`mt-2 inline-block px-1 font-mono text-xs ${linkClass}`}>+{more} more</a>
      )}
    </div>
  );
}

function PrRow({ p, now }: { p: PullRequestSummary; now: Date }) {
  return (
    <li className="relative flex items-baseline justify-between gap-2 py-1.5">
      <span className="min-w-0 break-words">
        <a href={p.url} className={`font-mono text-xs ${linkClass} after:absolute after:inset-0 after:rounded-[inherit]`}>{p.repo.split("/")[1]}#{p.number}</a>{" "}
        <span className="text-ink-2">{p.title}</span>
        {p.draft && <span className="ml-1 text-xs text-ink-3">draft</span>}
        {p.bot && <span className="ml-1 text-xs text-ink-3">bot</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="font-mono text-xs text-ink-2">{ageLabel(p.createdAt, now)}</span>
        <Badge tone={CI_TONE[p.ci]}>{p.ci}</Badge>
      </span>
    </li>
  );
}

function RepoStatus({ prs }: { prs: RepoPrs | undefined }) {
  if (!prs) return null;
  if (prs.status === "unavailable") return <span className="text-xs text-ink-3">PRs unavailable: {prs.reason}</span>;
  return (
    <span className="flex items-center gap-2">
      <span className="font-mono text-xs text-ink-2">{plural(prs.open, "open PR")}</span>
      {prs.failing > 0 && <Badge tone="sentinel">{prs.failing} failing</Badge>}
    </span>
  );
}

function ProjectRow({ row, prs, now, anchor, focused }: { row: FloorRow; prs: RepoPrs | undefined; now: Date; anchor: boolean; focused: boolean }) {
  const id = `project-${slug(row.project)}`;
  const pullRequests = prs?.status === "ok" ? prs.pullRequests : [];
  const open = row.total - row.cells.done.length;
  // A native disclosure: minimise a project with a click or Enter, no script and nothing stored. The 60s
  // refresh re-renders in place, so a minimised row stays minimised until the page is reloaded.
  return (
    <section aria-labelledby={id} data-project={row.project} className="card min-w-0 p-3">
     <details open className="group">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="font-mono text-xs text-ink-3 group-open:rotate-90 inline-block transition-transform">▸</span>
        <h3 id={id} className={`font-medium ${PROJECT_TEXT}`}>{row.project}</h3>
        {row.repo && <a href={`https://github.com/${row.repo}`} className={`font-mono text-xs ${linkClass}`}>{row.repo}</a>}
        <span className="font-mono text-xs text-ink-2">{plural(open, "open ticket")}</span>
        <RepoStatus prs={prs} />
        {!focused && row.repo && (
          <a href={focusHref(row.project)} className={`ml-auto font-mono text-xs ${linkClass}`} aria-label={`Focus on ${row.project}`}>focus →</a>
        )}
      </summary>
      <div className={`mt-2 space-y-2 lg:space-y-0 ${GRID}`}>
        {FLOOR_STAGES.map((s) => <Cell key={s} row={row} stage={s} anchor={anchor && s === "decide"} />)}
      </div>
      {pullRequests.length > 0 && (
        <ul aria-label={`Pull requests for ${row.repo}`} className="mt-2 divide-y divide-line border-t border-line text-sm">
          {pullRequests.map((p) => <PrRow key={p.url} p={p} now={now} />)}
        </ul>
      )}
     </details>
    </section>
  );
}

/** A held project: name, repo, and its open ticket and PR counts. No stage grid: it isn't moving. */
function HeldRow({ row, prs }: { row: FloorRow; prs: RepoPrs | undefined }) {
  return (
    <li data-held={row.project} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
      <span className="font-medium text-ink">{row.project}</span>
      {row.repo && <a href={`https://github.com/${row.repo}`} className={`font-mono text-xs ${linkClass}`}>{row.repo}</a>}
      <span className="font-mono text-xs text-ink-2">{plural(row.total - row.cells.done.length, "open ticket")}</span>
      <RepoStatus prs={prs} />
    </li>
  );
}

interface Props {
  rows: FloorRow[];
  /** PRs by repo, or why GitHub couldn't be read. */
  prs: Map<string, RepoPrs> | { unavailable: string };
  now: Date;
  /** The board read only part of the queue (more tickets than one read returns). */
  truncated: boolean;
  /** Open tickets left off because they break the queue rules (the Factory skips them too). */
  skipped?: number;
  /** The page is focused on one project: rows are that project only, so no "focus" links and no on-hold fold. */
  focused?: boolean;
}

export function ProjectRows({ rows, prs, now, truncated, skipped = 0, focused = false }: Props) {
  const byRepo = prs instanceof Map ? prs : null;
  const prsOf = (r: FloorRow) => (r.repo && byRepo ? byRepo.get(r.repo) : undefined);
  // Focused: the one row is drawn as a full row even when it is on hold, so you can watch it.
  const { active, held, holdUnknown } = focused ? { active: rows, held: [], holdUnknown: rows.some((r) => r.hold === "unknown") } : splitByHold(rows);
  // #stage-merge (header, pipeline and Commander-card links) lands on the first Merge cell with
  // tickets; with none waiting, the first row's Merge cell; with no active rows, the Merge column header.
  const anchorRow = active.find((r) => r.cells.decide.length > 0) ?? active[0];
  const draw = (r: FloorRow) => <ProjectRow key={r.project} row={r} prs={prsOf(r)} now={now} anchor={r === anchorRow} focused={focused} />;

  return (
    <>
      {!(prs instanceof Map) && <Notice source="GitHub" reason={prs.unavailable} />}
      {holdUnknown && (
        <p className="mb-2 text-xs text-ink-3">Hold status unavailable: showing every project as active.</p>
      )}
      <div aria-hidden="true" className={`hidden px-3 pb-2 font-mono text-xs uppercase text-ink-2 ${GRID}`}>
        {FLOOR_STAGES.map((s) => (
          <span key={s} id={anchorRow === undefined && s === "decide" ? "stage-merge" : undefined} className="scroll-mt-4 px-2">{STAGE_LABELS[s]}</span>
        ))}
      </div>
      <div className="space-y-3">{active.map(draw)}</div>
      {held.length > 0 && (
        <details data-section="on-hold" className="mt-3">
          <summary className="cursor-pointer rounded-lg px-1 py-2 text-ink-2">Projects on hold ({held.length})</summary>
          <ul aria-label="Projects on hold" className="mt-2 divide-y divide-line px-1 text-sm">
            {held.map((r) => <HeldRow key={r.project} row={r} prs={prsOf(r)} />)}
          </ul>
        </details>
      )}
      {skipped > 0 && (
        <p className="mt-2 text-xs text-ink-3">
          {plural(skipped, "open ticket")} not shown: {skipped === 1 ? "it breaks" : "they break"} the queue rules (one state label, one project label, at most one valid priority label).
        </p>
      )}
      {truncated && <p className="mt-2 text-xs text-ink-3">Some tickets are not shown: the queue has more than one read returns.</p>}
    </>
  );
}
