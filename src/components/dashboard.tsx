// The War Room: one mission-control screen, a pure render of loaded data (no I/O).
// Derivations live in src/domain; the pieces live in ./mission-control. React escapes all text,
// so Linear and GitHub content is always plain text.
//
// Layout. DOM order is the mobile and keyboard order: header, build loop, project rows (the
// factory floor: tickets by project × stage, each repo with its PRs and CI), activity.
import type { DashboardData } from "@/src/data/load-dashboard";
import { agentStatus } from "@/src/domain/agents";
import { floorCounts, groupByProject } from "@/src/domain/floor";
import { buildLoop } from "@/src/domain/loop";
import { headerCounts } from "@/src/domain/mission-control";
import { prHealth, repoPrs } from "@/src/domain/pr-health";
import { ProjectRows } from "./floor/project-rows";
import { StageLoop } from "./floor/stage-loop";
import { Activity } from "./mission-control/activity";
import { Header } from "./mission-control/header";
import { Notice, Region } from "./mission-control/ui";

export function Dashboard({ data, now }: { data: DashboardData; now: Date }) {
  const linear = data.linear.status === "ok" ? data.linear.data : null;
  const roster = linear ? agentStatus(linear.missions, linear.activity, now) : null;
  const health = data.github.status === "ok" ? prHealth(data.github.data) : null;
  const lanes = linear ? buildLoop(linear.missions, linear.activity, now) : null;
  const rows = lanes ? groupByProject(lanes) : null;
  const prs = data.github.status === "ok" ? repoPrs(data.github.data) : { unavailable: data.github.reason };
  // The first notice (the build loop, first in DOM order) announces the outage; the rest stay quiet.
  const linearDown = (announce = false) =>
    data.linear.status === "unavailable" ? <Notice source="Linear" reason={data.linear.reason} announce={announce} /> : null;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to main content
      </a>
      <Header counts={headerCounts(roster, health)} fetchedAt={data.fetchedAt} />
      <main id="main" className="mx-auto flex max-w-screen-2xl flex-col gap-4 p-4 sm:p-6">
        <Region id="build-loop" title="Build loop · SDLC">
          {rows ? <StageLoop counts={floorCounts(rows)} /> : linearDown(true)}
        </Region>
        <Region id="projects" title="Projects">
          {linear && rows ? <ProjectRows rows={rows} prs={prs} now={now} truncated={linear.truncated} /> : linearDown()}
        </Region>
        <Region id="activity" title="Activity">{linear ? <Activity items={linear.activity} /> : linearDown()}</Region>
      </main>
    </>
  );
}
