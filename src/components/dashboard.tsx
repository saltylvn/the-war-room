// The War Room: one mission-control screen, a pure render of loaded data (no I/O).
// Derivations live in src/domain; the pieces live in ./mission-control. React escapes all text,
// so ticket and GitHub content is always plain text.
//
// Focus. `focus` narrows the page to one project (`?project=frisco`): the live pipeline for that project
// comes first, and the build loop and floor count only its tickets. Agents, settings, metrics and Payoff
// stay Factory-wide.
//
// Layout. DOM order is the mobile and keyboard order: header, focus bar, the six-stage pipeline, agent cards
// (right under the stages, Tyler 2026-12-19), the
// Guardrails panel (policy as code, from the Factory's own config files), project rows (the factory floor:
// tickets by project × stage, each repo with its PRs and CI), the read-only Settings panel, run metrics, Activity folded in a <details>, the Payoff panel (Factory vs
// before), then the footer (merged PRs, rules).
import Link from "next/link";
import { repoOf } from "@/src/config/projects";
import type { DashboardData } from "@/src/data/load-dashboard";
import { agentStatus } from "@/src/domain/agents";
import { groupByProject } from "@/src/domain/floor";
import { ALL, type Focus } from "@/src/domain/focus";
import { allProjectsRow, pipelineOf } from "@/src/domain/pipeline";
import { buildLoop } from "@/src/domain/loop";
import { headerCounts } from "@/src/domain/mission-control";
import { prHealth, repoPrs } from "@/src/domain/pr-health";
import { AgentCards } from "./floor/agent-cards";
import { FocusBar } from "./floor/focus-bar";
import { PipelineView } from "./floor/pipeline";
import { FloorFooter } from "./floor/footer";
import { PayoffPanel } from "./floor/payoff";
import { ProjectRows } from "./floor/project-rows";
import { RunMetricsPanel } from "./floor/run-metrics";
import { Activity } from "./mission-control/activity";
import { Header } from "./mission-control/header";
import { Notice, PROJECT_TEXT, Region } from "./mission-control/ui";
import { GuardrailsPanel } from "./guardrails/guardrails-panel";
import { SettingsPanel } from "./settings/settings-panel";

/** A project's name in Factory orange, so it is easy to spot. */
const Project = ({ name }: { name: string }) => <span className={PROJECT_TEXT}>{name}</span>;

export function Dashboard({ data, now, sampleData = false, focus = ALL }: { data: DashboardData; now: Date; sampleData?: boolean; focus?: Focus }) {
  const board = data.tickets.status === "ok" ? data.tickets.data : null;
  const roster = board ? agentStatus(board.missions, board.activity, now) : null;
  const health = data.github.status === "ok" ? prHealth(data.github.data) : null;
  const lanes = board ? buildLoop(board.missions, board.activity, now) : null;
  const rows = lanes ? groupByProject(lanes, data.held) : null;
  const focusRow = focus.kind === "project" ? (rows?.find((r) => r.project === focus.project) ?? null) : null;
  const shownRows = rows && focusRow ? [focusRow] : rows;
  const repoByTicket = new Map((board?.missions ?? []).map((m) => [m.id, repoOf(m.project)?.split("/")[1] ?? null]));
  const prs = data.github.status === "ok" ? repoPrs(data.github.data) : { unavailable: data.github.reason };
  // The first notice (the build loop, first in DOM order) announces the outage; the rest stay quiet.
  const config = data.config.status === "ok" ? data.config.data : null;
  // Sections are numbered in DOM order, as on the Factory boards ("01 Live pipeline").
  let section = 0;
  const next = () => ++section;
  const ticketsDown = (announce = false) =>
    data.tickets.status === "unavailable" ? <Notice source="Tickets" reason={data.tickets.reason} announce={announce} /> : null;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to main content
      </a>
      <Header counts={headerCounts(roster, health)} fetchedAt={data.fetchedAt} killSwitch={data.killSwitch} staleSince={data.staleSince} sampleData={sampleData} />
      <main id="main" className="mx-auto flex max-w-screen-2xl flex-col gap-4 p-4 sm:p-6">
        {rows && <FocusBar rows={rows} focus={focus} />}
        {focus.kind === "unknown" && (
          <p role="status" className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-ink-2">
            No project matches that link, so every project is shown. <Link href="/" className="underline underline-offset-2">Clear the focus</Link>
          </p>
        )}
        {/* The Factory's six stages, left to right, first on the page: every project, or the focused one. */}
        <Region id="pipeline" title={focusRow ? <>Live pipeline · <Project name={focusRow.project} /></> : "Factory pipeline · all projects"} n={next()}>
          {rows ? (
            <PipelineView pipeline={pipelineOf(focusRow ?? allProjectsRow(rows))} now={now} config={config} showProject={focusRow === null} />
          ) : (
            ticketsDown(true)
          )}
        </Region>
        <Region id="agents" title="Agents" n={next()}>
          <AgentCards roster={roster} repoOfTicket={(id) => repoByTicket.get(id) ?? null} />
        </Region>
        <GuardrailsPanel config={data.config} killSwitch={data.killSwitch} settings={data.settings} buildsToday={data.buildsToday} n={next()} />
        <Region id="projects" title={focusRow ? <>Project · <Project name={focusRow.project} /></> : "Projects"} n={next()}>
          {board && shownRows ? (
            <ProjectRows rows={shownRows} prs={prs} now={now} truncated={board.truncated} skipped={focusRow ? 0 : board.skipped} focused={focusRow !== null} />
          ) : (
            ticketsDown()
          )}
        </Region>
        <SettingsPanel settings={data.settings} buildsToday={data.buildsToday} n={next()} />
        <RunMetricsPanel runs={data.runs} now={now} n={next()} />
        {/* Activity is detail, not oversight: folded by default. */}
        <section aria-labelledby="activity" className="card min-w-0 p-4">
          <details>
            <summary className="cursor-pointer"><h2 id="activity" className="eyebrow inline">Activity</h2></summary>
            <div className="mt-3 text-sm">{board ? <Activity items={board.activity} /> : ticketsDown()}</div>
          </details>
        </section>
        <Region id="payoff" title="Payoff · is the Factory faster?" n={next()}><PayoffPanel history={data.history} tickets={data.tickets} now={now} /></Region>
        <FloorFooter merged={data.merged} />
      </main>
    </>
  );
}
