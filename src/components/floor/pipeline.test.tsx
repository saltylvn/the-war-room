import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { groupByProject } from "@/src/domain/floor";
import { buildLoop } from "@/src/domain/loop";
import { pipelineOf } from "@/src/domain/pipeline";
import { BACKLOG, hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, review, TODO } from "@/src/domain/__fixtures__/builders";
import { FACTORY_CONFIG_FILES } from "@/src/adapters/github/__fixtures__/factory-config";
import { parseFactoryConfig } from "@/src/domain/guardrails";
import { PipelineView } from "./pipeline";

const frisco = (id: string, state: [string, string], over = {}) => mission(id, state, { project: "frisco", ...over });
const render = (...ms: ReturnType<typeof mission>[]) => {
  const lanes = buildLoop(ms, [review("[Sentinel] Round 2/3: CHANGES", hoursAgo(1), "GH-212")], NOW);
  const row = groupByProject(lanes).find((r) => r.project === "frisco")!;
  return renderToStaticMarkup(<PipelineView pipeline={pipelineOf(row)} now={NOW} />);
};
const stage = (h: string, s: string) => new RegExp(`<li data-stage="${s}"[\\s\\S]*?(?=<li data-stage=|</ol>)`).exec(h)![0];

describe("PipelineView", () => {
  const html = render(
    frisco("GH-200", BACKLOG, { title: "Seed the repo" }),
    frisco("GH-210", TODO),
    frisco("GH-211", IN_PROGRESS, { agent: "Breacher", title: "Add the intake API", updatedAt: hoursAgo(3) }),
    frisco("GH-212", IN_REVIEW, { agent: "Sentinel" }),
    frisco("GH-213", NEEDS_COMMANDER),
  );

  it("draws six stages, the gates in Factory orange", () => {
    expect([...html.matchAll(/<li data-stage=/g)]).toHaveLength(6);
    expect(stage(html, "green_light")).toContain('data-gate="true"');
    expect(stage(html, "green_light")).toContain("border-2 border-orange bg-orange-tint");
    expect(stage(html, "decide")).toContain("gate · you");
    expect(stage(html, "build")).not.toContain("data-gate");
  });

  it("names every agent that works each stage, Teams included", () => {
    for (const a of ["Commander", "Planner", "Recon"]) expect(stage(html, "plan")).toContain(`data-agent="${a}"`);
    expect(stage(html, "build")).toContain('data-agent="Team Alpha"');
    expect(stage(html, "review")).toContain('data-agent="Sentinel"');
    expect(stage(html, "review")).toContain('data-agent="Team Bravo"');
    expect(stage(html, "done")).toContain('data-agent="Overwatch"');
    expect(html).toContain("dispatches every 20 minutes");
  });

  it("lists each stage's tickets as links with the holder named for screen readers", () => {
    expect(stage(html, "build")).toMatch(/<a href="https:\/\/github.com\/saltylvn\/the-factory\/issues\/211"[^>]*>GH-211<\/a>/);
    expect(stage(html, "build")).toContain("held by Breacher");
    expect(stage(html, "done")).toContain("Nothing here");
  });

  it("happening now: newest first, with the agent, review round, needs-you badge and age", () => {
    const now = /<ol aria-label="Happening now"[\s\S]*?<\/ol>/.exec(html)![0];
    expect([...now.matchAll(/>(GH-\d+)<\/a>/g)].map((m) => m[1])).toEqual(["GH-212", "GH-213", "GH-211"]);
    expect(now).toContain("R2/3");
    expect(now).toContain("needs you");
    expect(now).toContain("moved 3h ago");
  });

  it("says plainly when nothing is moving, and what waits", () => {
    expect(render(frisco("GH-1", TODO))).toContain("1 approved ticket wait for Overwatch to dispatch a builder.");
    expect(render(frisco("GH-1", BACKLOG))).toContain("1 ticket in Plan wait for your approval.");
    expect(render()).toContain("The pipeline is empty.");
  });

  it("renders untrusted titles as text, never markup", () => {
    const h = render(frisco("GH-9", IN_PROGRESS, { title: "<img src=x onerror=alert(1)>" }));
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;img");
  });

  it("puts the deciding script under each stage, with the stage's model, the merge gate dashed while off", () => {
    const parsed = parseFactoryConfig(FACTORY_CONFIG_FILES, NOW);
    if (!parsed.ok) throw new Error(parsed.reason);
    const lanes = buildLoop([frisco("GH-211", IN_PROGRESS)], [], NOW);
    const row = groupByProject(lanes).find((r) => r.project === "frisco")!;
    const h = renderToStaticMarkup(<PipelineView pipeline={pipelineOf(row)} now={NOW} config={parsed.config} />);
    expect(stage(h, "build")).toContain('data-policy="agent-guard.sh" data-policy-state="live"');
    expect(stage(h, "build")).toContain("sonnet · 60 min limit");
    expect(stage(h, "decide")).toContain('data-policy="merge-gate.sh" data-policy-state="off"');
    expect(stage(h, "decide")).toContain("border-dashed");
    expect(stage(h, "decide")).toContain('href="https://github.com/saltylvn/the-factory/blob/main/skills/dispatch/scripts/merge-gate.sh"');
    expect(html).toContain('data-policy-state="unknown"');
  });
});
