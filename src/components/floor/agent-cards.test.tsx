import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { agentStatus } from "@/src/domain/agents";
import { BACKLOG, IN_PROGRESS, mission, NEEDS_COMMANDER, NOW, TODO } from "@/src/domain/__fixtures__/builders";
import { AgentCards } from "./agent-cards";

const roster = agentStatus(
  [
    mission("GH-56", IN_PROGRESS, { agent: "Breacher" }),
    mission("GH-76", BACKLOG, { agent: "Planner" }),
    mission("GH-77", BACKLOG, { agent: "Planner" }),
    mission("GH-19", NEEDS_COMMANDER),
    mission("GH-18", TODO, { labels: ["human"] }),
  ],
  [],
  NOW,
);
const repo = (id: string) => (id === "GH-56" ? "war-room" : null);
const html = renderToStaticMarkup(<AgentCards roster={roster} repoOfTicket={repo} />);

/** One agent's card, by its data-agent key. */
const card = (h: string, agent: string) => {
  const m = new RegExp(`<li[^>]*data-card="${agent}"[^>]*>([\\s\\S]*?)</li>`).exec(h);
  if (!m) throw new Error(`no card ${agent}`);
  return m[1]!;
};
const live = (h: string, agent: string) => /data-live[^>]*>([\s\S]*?)<\/p>/.exec(card(h, agent))?.[1]?.replace(/<[^>]+>/g, "");

describe("AgentCards", () => {
  it("is a labelled list of eight cards in floor order", () => {
    expect(html).toMatch(/<ul[^>]*aria-label="Agents"/);
    expect([...html.matchAll(/data-card="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "Commander", "Overwatch", "Planner", "Recon", "Breacher", "Teams", "Sentinel", "Operators",
    ]);
  });

  it("gives each agent its colour dot; Teams get two half-dots in the leads' tints", () => {
    for (const [agent, bg] of [["Commander", "bg-green"], ["Overwatch", "bg-ink"], ["Planner", "bg-yellow"], ["Recon", "bg-purple"], ["Breacher", "bg-blue"], ["Sentinel", "bg-red"], ["Operators", "bg-pink"]] as const) {
      expect(card(html, agent), agent).toMatch(new RegExp(`<span aria-hidden="true" data-dot[^>]*class="[^"]*${bg}`));
    }
    const teams = card(html, "Teams");
    expect(teams).toMatch(/bg-blue-tint/);
    expect(teams).toMatch(/bg-red-tint/);
    expect(teams).toContain("Team Alpha, Team Bravo");
    expect(teams).toContain("for Breacher and Sentinel");
  });

  it("shows name, mono role label, description and the boundary line", () => {
    const b = card(html, "Breacher");
    expect(b).toMatch(/<h3[^>]*class="[^"]*font-medium[^"]*"[^>]*>Breacher<\/h3>/);
    expect(b).toMatch(/class="[^"]*font-mono[^"]*uppercase[^"]*"[^>]*>Builder</);
    expect(b).toMatch(/data-boundary[^>]*>Never touches main</);
    expect(card(html, "Operators")).toContain("Only use their app&#x27;s tools");
  });

  it("live lines: active with repo, planned with a count, idle", () => {
    expect(live(html, "Breacher")).toBe("on GH-56 · war-room");
    expect(live(html, "Planner")).toMatch(/^planned GH-7[67] \+1$/);
    expect(live(html, "Sentinel")).toBe("idle");
    expect(card(html, "Breacher")).toMatch(/<a href="https:\/\/github.com\/saltylvn\/the-factory\/issues\/56"/);
  });

  it("an id that is not exactly GH-<n> shows as plain text, never a link", () => {
    const odd = agentStatus([mission("GH-56/../x", IN_PROGRESS, { agent: "Breacher" })], [], NOW);
    const h = renderToStaticMarkup(<AgentCards roster={odd} repoOfTicket={() => null} />);
    expect(live(h, "Breacher")).toBe("on GH-56/../x");
    expect(card(h, "Breacher")).not.toContain("GH-56/../x</a>");
  });

  it("Commander shows n waiting, linking to #stage-merge", () => {
    expect(card(html, "Commander")).toMatch(/<a href="#stage-merge"[^>]*>2 waiting<\/a>/);
  });

  it("Teams and Operators are not tracked: a dash", () => {
    for (const a of ["Teams", "Operators"]) {
      expect(live(html, a)).toBe("—not tracked");
      expect(card(html, a)).toMatch(/<span aria-hidden="true">—<\/span><span class="sr-only">not tracked<\/span>/);
    }
  });

  it("tickets down: cards still render, live lines unknown", () => {
    const h = renderToStaticMarkup(<AgentCards roster={null} repoOfTicket={repo} />);
    expect([...h.matchAll(/data-card=/g)]).toHaveLength(8);
    expect(live(h, "Breacher")).toBe("unknown");
    expect(live(h, "Commander")).toBe("unknown");
  });
});
