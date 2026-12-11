// The War Room: one mission-control screen, a pure render of loaded data (no I/O).
// Derivations live in src/domain; the pieces live in ./mission-control. React escapes all text,
// so ticket and GitHub content is always plain text.
//
// Layout. DOM order is the mobile and keyboard order: header, build loop, project rows (the
// factory floor: tickets by project × stage, each repo with its PRs and CI), agent cards,
// the read-only Settings panel, run metrics, Activity folded in a <details>, the Payoff panel (Factory vs
// before), then the footer (merged PRs, rules).
import { repoOf } from "@/src/config/projects";
import type { DashboardData } from "@/src/data/load-dashboard";
import { agentStatus } from "@/src/domain/agents";
import { floorCounts, groupByProject } from "@/src/domain/floor";
import { buildLoop } from "@/src/domain/loop";
import { headerCounts } from "@/src/domain/mission-control";
import { prHealth, repoPrs } from "@/src/domain/pr-health";
import { AgentCards } from "./floor/agent-cards";
import { FloorFooter } from "./floor/footer";
import { PayoffPanel } from "./floor/payoff";
import { ProjectRows } from "./floor/project-rows";
import { RunMetricsPanel } from "./floor/run-metrics";
import { StageLoop } from "./floor/stage-loop";
import { Activity } from "./mission-control/activity";
import { Header } from "./mission-control/header";
import { Notice, Region } from "./mission-control/ui";
import { SettingsPanel } from "./settings/settings-panel";

export function Dashboard({ data, now, sampleData = false }: { data: DashboardData; now: Date; sampleData?: boolean }) {
  const board = data.tickets.status === "ok" ? data.tickets.data : null;
  const roster = board ? agentStatus(board.missions, board.activity, now) : null;
  const health = data.github.status === "ok" ? prHealth(data.github.data) : null;
  const lanes = board ? buildLoop(board.missions, board.activity, now) : null;
  const rows = lanes ? groupByProject(lanes, data.held) : null;
  const repoByTicket = new Map((board?.missions ?? []).map((m) => [m.id, repoOf(m.project)?.split("/")[1] ?? null]));
  const prs = data.github.status === "ok" ? repoPrs(data.github.data) : { unavailable: data.github.reason };
  // The first notice (the build loop, first in DOM order) announces the outage; the rest stay quiet.
  const ticketsDown = (announce = false) =>
    data.tickets.status === "unavailable" ? <Notice source="Tickets" reason={data.tickets.reason} announce={announce} /> : null;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to main content
      </a>
      <Header counts={headerCounts(roster, health)} fetchedAt={data.fetchedAt} killSwitch={data.killSwitch} staleSince={data.staleSince} sampleData={sampleData} />
      <main id="main" className="mx-auto flex max-w-screen-2xl flex-col gap-4 p-4 sm:p-6">
        <Region id="build-loop" title="Build loop · SDLC">
          {rows ? <StageLoop counts={floorCounts(rows)} /> : ticketsDown(true)}
        </Region>
        <Region id="projects" title="Projects">
          {board && rows ? <ProjectRows rows={rows} prs={prs} now={now} truncated={board.truncated} skipped={board.skipped} /> : ticketsDown()}
        </Region>
        <Region id="agents" title="Agents">
          <AgentCards roster={roster} repoOfTicket={(id) => repoByTicket.get(id) ?? null} />
        </Region>
        <SettingsPanel settings={data.settings} buildsToday={data.buildsToday} />
        <RunMetricsPanel runs={data.runs} now={now} />
        {/* Activity is detail, not oversight: folded by default. */}
        <section aria-labelledby="activity" className="card min-w-0 p-4">
          <details>
            <summary className="cursor-pointer"><h2 id="activity" className="eyebrow inline">Activity</h2></summary>
            <div className="mt-3 text-sm">{board ? <Activity items={board.activity} /> : ticketsDown()}</div>
          </details>
        </section>
        <Region id="payoff" title="Payoff · is the Factory faster?"><PayoffPanel history={data.history} tickets={data.tickets} now={now} /></Region>
        <FloorFooter merged={data.merged} />
      </main>
    </>
  );
}
