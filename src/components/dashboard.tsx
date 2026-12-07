// The War Room: one mission-control screen, a pure render of loaded data (no I/O).
// Derivations live in src/domain; the pieces live in ./mission-control. React escapes all text,
// so Linear and GitHub content is always plain text.
//
// Layout. DOM order is the mobile and keyboard order: header, build loop (full width), Needs
// Commander, ticket lanes, PRs, activity. From xl the main column spans two tracks and the rail
// takes the third: Needs Commander on top, PRs and activity below.
import type { DashboardData } from "@/src/data/load-dashboard";
import { agentStatus } from "@/src/domain/agents";
import { floorCounts, groupByProject } from "@/src/domain/floor";
import { buildLoop } from "@/src/domain/loop";
import { commanderRail, headerCounts } from "@/src/domain/mission-control";
import { prHealth } from "@/src/domain/pr-health";
import { StageLoop } from "./floor/stage-loop";
import { Activity } from "./mission-control/activity";
import { Header } from "./mission-control/header";
import { LoopLanes } from "./mission-control/loop-lanes";
import { NeedsCommander, PrHealthList } from "./mission-control/rail";
import { Notice, Region } from "./mission-control/ui";

export function Dashboard({ data, now }: { data: DashboardData; now: Date }) {
  const linear = data.linear.status === "ok" ? data.linear.data : null;
  const roster = linear ? agentStatus(linear.missions, linear.activity, now) : null;
  const health = data.github.status === "ok" ? prHealth(data.github.data) : null;
  const lanes = linear ? buildLoop(linear.missions, linear.activity, now) : null;
  // The first notice (Needs Commander, first in DOM order) announces the outage; the rest stay quiet.
  const linearDown = (announce = false) =>
    data.linear.status === "unavailable" ? <Notice source="Linear" reason={data.linear.reason} announce={announce} /> : null;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to main content
      </a>
      <Header counts={headerCounts(roster, health)} fetchedAt={data.fetchedAt} />
      <div className="mx-auto max-w-screen-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <Region id="build-loop" title="Build loop · SDLC">
          {lanes ? <StageLoop counts={floorCounts(groupByProject(lanes))} /> : linearDown()}
        </Region>
      </div>
      <div className="mx-auto grid max-w-screen-2xl gap-4 p-4 sm:p-6 xl:grid-cols-3 xl:grid-rows-[auto_1fr]">
        <aside aria-labelledby="needs-commander" className="min-w-0 xl:col-start-3 xl:row-start-1">
          <Region id="needs-commander" title="Needs Commander">
            {roster ? <NeedsCommander queue={commanderRail(roster.commanderQueue)} now={now} /> : linearDown(true)}
          </Region>
        </aside>
        <main id="main" className="flex min-w-0 flex-col gap-4 xl:col-span-2 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          <Region id="agent-loop" title="Tickets by stage">
            {linear && lanes ? <LoopLanes lanes={lanes} truncated={linear.truncated} /> : linearDown()}
          </Region>
        </main>
        <aside aria-label="Pull requests and activity" className="flex min-w-0 flex-col gap-4 xl:col-start-3 xl:row-start-2">
          <Region id="pr-health" title="PR health">
            {health ? <PrHealthList health={health} now={now} /> : data.github.status === "unavailable" && <Notice source="GitHub" reason={data.github.reason} />}
          </Region>
          <Region id="activity" title="Activity">{linear ? <Activity items={linear.activity} /> : linearDown()}</Region>
        </aside>
      </div>
    </>
  );
}
