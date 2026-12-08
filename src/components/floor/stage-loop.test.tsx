import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FloorCounts } from "@/src/domain/floor";
import { StageLoop } from "./stage-loop";

const counts = (decide: number): FloorCounts => ({
  stages: { plan: 3, green_light: 2, build: 1, review: 4, decide, done: 7 },
  needsYou: decide,
});
const html = renderToStaticMarkup(<StageLoop counts={counts(2)} />);
/** One stage's list item, by its data-stage key. */
const stage = (h: string, key: string) => {
  const m =
    new RegExp(`<li[^>]*data-stage="${key}"[^>]*>([\\s\\S]*?)(?=<li[^>]*data-stage=)`).exec(h) ??
    new RegExp(`<li[^>]*data-stage="${key}"[^>]*>([\\s\\S]*?)</li></ol>`).exec(h);
  if (!m) throw new Error(`no stage ${key}`);
  return m[1]!;
};

describe("StageLoop", () => {
  it("is an ordered list labelled Build loop with the six stages in order", () => {
    expect(html).toMatch(/<ol[^>]*aria-label="Build loop"/);
    const keys = [...html.matchAll(/data-stage="([^"]+)"/g)].map((m) => m[1]);
    expect(keys).toEqual(["plan", "green_light", "build", "review", "decide", "done"]);
    for (const [i, label] of ["Plan", "Approve", "Build", "Review", "Merge", "Done"].entries()) {
      expect(stage(html, keys[i]!)).toMatch(new RegExp(`>${i + 1}</span>\\s*${label}<`));
    }
  });

  it("shows each stage's live count as text", () => {
    expect(stage(html, "plan")).toMatch(/data-count="3"/);
    expect(stage(html, "review")).toMatch(/data-count="4"/);
    expect(stage(html, "done")).toMatch(/data-count="7"/);
    expect(stage(html, "plan")).toContain("3 tickets");
  });

  it("names every agent in each stage it works in", () => {
    const names = (key: string) => [...stage(html, key).matchAll(/data-agent="([^"]+)"/g)].map((m) => m[1]);
    expect(names("plan")).toEqual(["Commander", "Planner", "Recon"]);
    expect(names("green_light")).toEqual(["Commander"]);
    expect(names("build")).toEqual(["Breacher", "Team Alpha", "Team Bravo"]);
    expect(names("review")).toEqual(["Sentinel", "Team Alpha", "Team Bravo", "Breacher"]);
    expect(names("decide")).toEqual(["Commander"]);
    expect(names("done")).toEqual(["Overwatch"]);
    expect(stage(html, "plan")).toContain("Commander (you)");
  });

  it("nests Team Alpha and Team Bravo under Breacher in Build and under Sentinel in Review", () => {
    for (const [key, lead, tint, role] of [
      ["build", "Breacher", "blue-tint", "parallel subtask"],
      ["review", "Sentinel", "red-tint", "parallel review check"],
    ] as const) {
      const nested = new RegExp(`data-agent="${lead}"[\\s\\S]*?<ul[^>]*aria-label="Teams under ${lead}"[^>]*>([\\s\\S]*?)</ul>`).exec(stage(html, key));
      expect(nested, key).not.toBeNull();
      expect(nested![1]).toMatch(/data-agent="Team Alpha"/);
      expect(nested![1]).toMatch(/data-agent="Team Bravo"/);
      expect(nested![1]).toContain(`data-color="${tint}"`);
      expect(nested![1]).toContain(role);
      expect(nested![1]).not.toMatch(/data-count=/);
    }
  });

  it("colours each agent with its own colour", () => {
    const colorOf = (name: string) => new RegExp(`data-agent="${name}" data-color="([^"]+)"`).exec(html)?.[1];
    expect(colorOf("Commander")).toBe("green");
    expect(colorOf("Planner")).toBe("yellow");
    expect(colorOf("Recon")).toBe("purple");
    expect(colorOf("Breacher")).toBe("blue");
    expect(colorOf("Sentinel")).toBe("red");
    expect(colorOf("Overwatch")).toBe("ink");
  });

  it("stage cards are neutral surfaces (colour belongs to agents)", () => {
    for (const m of html.matchAll(/<li[^>]*data-stage="[^"]+"[^>]*class="([^"]*)"/g)) {
      expect(m[1]).not.toMatch(/\bbg-(yellow|blue|red|green|purple|pink)\b/);
    }
  });

  it("Merge links to #stage-merge (the first waiting ticket on the floor) with a Commander-green need-you badge only when its count > 0", () => {
    expect(html).not.toContain('id="stage-merge"');
    expect(stage(html, "decide")).toMatch(/<a[^>]*href="#stage-merge"[^>]*class="[^"]*bg-green[^"]*"[^>]*>2 need you</);
    expect(renderToStaticMarkup(<StageLoop counts={counts(0)} />)).not.toContain("need you");
  });

  it("names the SDLC phase each stage carries out", () => {
    expect(stage(html, "plan")).toContain("SDLC: Planning · Requirements · Design");
    expect(stage(html, "build")).toContain("SDLC: Implementation");
    expect(stage(html, "review")).toContain("SDLC: Testing · Code review");
    expect(stage(html, "decide")).toContain("SDLC: Release (deploy)");
    expect(stage(html, "done")).toContain("SDLC: Maintenance · Monitoring");
    expect(html).toContain("software development life cycle (SDLC)");
  });

  it("Overwatch sits in the centre: dispatches and watches every stage", () => {
    expect(html).toContain("dispatches every 20 min · watches all stages");
  });

  it("arrows are decorative; the loop returns to Plan and Review can send fixes back", () => {
    expect(html).toMatch(/aria-hidden="true"[^>]*>[^<]*back to Plan · next idea/);
    expect(html).toMatch(/aria-hidden="true"[^>]*>[^<]*fix, up to 3 rounds/);
  });

  it("has a screen-reader summary of the loop", () => {
    expect(html).toMatch(/class="sr-only"[^>]*>[^<]*Plan, Approve, Build, Review, Merge, Done/);
  });
});
