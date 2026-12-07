import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CALL_SIGNS, type AgentStatus } from "@/src/domain/agents";
import { FactoryMap } from "./factory-map";

const idle = (callSign: AgentStatus["callSign"]): AgentStatus => ({ callSign, activity: { kind: "idle" }, lastSeen: null });

const agents: AgentStatus[] = CALL_SIGNS.map((cs) => {
  if (cs === "Breacher") return { callSign: cs, activity: { kind: "on_mission", missions: ["SLTY-36", "SLTY-37"] }, lastSeen: null };
  if (cs === "Sentinel") return { callSign: cs, activity: { kind: "reviewing", missions: ["SLTY-35"] }, lastSeen: null };
  if (cs === "Planner") return { callSign: cs, activity: { kind: "planned", missions: ["SLTY-38"] }, lastSeen: null };
  return idle(cs);
});

const render = (a: AgentStatus[], count: number) => renderToStaticMarkup(<FactoryMap agents={a} commanderCount={count} />);
const html = render(agents, 3);

/** The <g> for one node, by its data-node key. */
const node = (h: string, key: string) => {
  const m = new RegExp(`<g[^>]*data-node="${key}"[^>]*>([\\s\\S]*?)</g>`).exec(h);
  if (!m) throw new Error(`no node ${key}`);
  return m[0];
};
const svg = (h: string) => /<svg[\s\S]*<\/svg>/.exec(h)![0];
const fallback = (h: string) => /<ul[^>]*>([\s\S]*?)<\/ul>/.exec(h)!;

describe("FactoryMap", () => {
  it("is an accessible image: role=img, labelled by its <title> and <desc>", () => {
    const open = /<svg[^>]*>/.exec(html)![0];
    expect(open).toContain('role="img"');
    expect(open).toMatch(/viewBox="0 0 \d+ \d+"/);
    expect(open).toContain('width="100%"');
    const title = /<title id="([^"]+)">([^<]+)<\/title>/.exec(html)!;
    const desc = /<desc id="([^"]+)">([^<]+)<\/desc>/.exec(html)!;
    expect(open).toContain(`aria-labelledby="${title[1]} ${desc[1]}"`);
    expect(title[2]).toContain("Factory map");
    expect(desc[2]).toContain("2 of 5 agents active");
    expect(desc[2]).toContain("3 waiting on the Commander");
  });

  it("places all 8 nodes with their labels inside the SVG", () => {
    const s = svg(html);
    for (const key of ["commander", "linear", "github", "overwatch", "planner", "breacher", "sentinel", "recon"]) {
      expect(s).toContain(`data-node="${key}"`);
    }
    for (const label of ["Commander", "Linear", "GitHub", ...CALL_SIGNS]) expect(s).toContain(`>${label}</text>`);
  });

  it("labels the edges with the flow", () => {
    const s = svg(html);
    for (const flow of ["green light", "PR", "review", "intel", "sitrep"]) expect(s).toContain(`>${flow}</text>`);
  });

  it("active node (on mission): blue Build style and short mission id in mono", () => {
    const b = node(html, "breacher");
    expect(b).toContain('data-state="active"');
    expect(b).toMatch(/<rect[^>]*fill="var\(--blue\)"/);
    expect(b).toMatch(/<text[^>]*class="[^"]*font-mono[^"]*"[^>]*>SLTY-36 \+1<\/text>/);
  });

  it("active node (reviewing): blue Build style and its mission id", () => {
    const s = node(html, "sentinel");
    expect(s).toContain('data-state="active"');
    expect(s).toMatch(/<rect[^>]*fill="var\(--blue\)"/);
    expect(s).toContain(">SLTY-35</text>");
  });

  it("idle node: neutral style, no mission id", () => {
    const o = node(html, "overwatch");
    expect(o).toContain('data-state="idle"');
    expect(o).toMatch(/<rect[^>]*fill="var\(--surface\)"/);
    expect(o).not.toContain("var(--blue)");
    expect(o).not.toContain("SLTY-");
  });

  it("planned node: neutral style with a 'planned' hint", () => {
    const p = node(html, "planner");
    expect(p).toContain('data-state="planned"');
    expect(p).toMatch(/<rect[^>]*fill="var\(--surface\)"/);
    expect(p).toContain(">planned SLTY-38</text>");
  });

  it("a long sub-line is squeezed to fit inside its node (DM Mono is wide)", () => {
    const many = agents.map((a) => (a.callSign === "Planner" ? { ...a, activity: { kind: "planned" as const, missions: Array.from({ length: 35 }, (_, i) => `OPS-${76 + i}`) } } : a));
    const p = node(render(many, 0), "planner");
    expect(p).toMatch(/<text[^>]*textLength="84"[^>]*lengthAdjust="spacingAndGlyphs"[^>]*>planned OPS-76 \+34<\/text>/);
  });

  it("an agent missing from the roster renders idle", () => {
    expect(node(render([], 0), "recon")).toContain('data-state="idle"');
  });

  it("Commander badge shows the Needs Commander count", () => {
    const c = node(html, "commander");
    expect(c).toContain('data-badge="3"');
    expect(c).toMatch(/<circle[^>]*fill="var\(--red\)"/);
    expect(c).toContain(">3</text>");
  });

  it("no Commander badge when nothing waits; caps a large count", () => {
    expect(node(render(agents, 0), "commander")).not.toContain("data-badge");
    expect(node(render(agents, 150), "commander")).toContain(">99+</text>");
  });

  it("text fallback: a visually hidden list of all 8 nodes and their state", () => {
    const [ul, items] = fallback(html);
    expect(ul).toMatch(/^<ul[^>]*class="sr-only"/);
    const li = items!.match(/<li>[\s\S]*?<\/li>/g)!;
    expect(li).toHaveLength(8);
    expect(items).toContain("Commander: 3 waiting on the Commander");
    expect(items).toContain("Linear: the blackboard");
    expect(items).toContain("GitHub: pull requests and CI");
    expect(items).toContain("Breacher: on mission SLTY-36, SLTY-37");
    expect(items).toContain("Sentinel: reviewing SLTY-35");
    expect(items).toContain("Planner: planned SLTY-38");
    for (const cs of ["Overwatch", "Recon"]) expect(items).toContain(`${cs}: idle`);
  });

  it("edge labels keep clear of every edge line (mono 10px ≈ 6px per character)", () => {
    const edges = /<g data-layer="edges">([\s\S]*?)<\/g>/.exec(html)![1]!;
    const num = (tag: string, attr: string) => Number(new RegExp(`${attr}="([^"]+)"`).exec(tag)![1]);
    const lines = (edges.match(/<line[^>]*>/g) ?? []).map((l) => ({ x1: num(l, "x1"), y1: num(l, "y1"), x2: num(l, "x2"), y2: num(l, "y2") }));
    const labels = [...edges.matchAll(/<text([^>]*)>([^<]+)<\/text>/g)];
    expect(labels.length).toBeGreaterThan(0);
    for (const [, attrs, text] of labels) {
      const x = num(attrs!, "x");
      const y = num(attrs!, "y");
      const w = text!.length * 6;
      const anchor = /text-anchor="([^"]+)"/.exec(attrs!)![1];
      const [left, right] = anchor === "end" ? [x - w, x] : anchor === "middle" ? [x - w / 2, x + w / 2] : [x, x + w];
      for (const l of lines) {
        // Sample the line across the label's text box (baseline up to cap height, 2px margin).
        for (let ty = y - 9; ty <= y + 2; ty++) {
          if (ty < Math.min(l.y1, l.y2) || ty > Math.max(l.y1, l.y2)) continue;
          const lx = l.y1 === l.y2 ? null : l.x1 + ((ty - l.y1) / (l.y2 - l.y1)) * (l.x2 - l.x1);
          if (lx === null) continue;
          expect(lx < left - 2 || lx > right + 2, `"${text}" overlaps the line ${JSON.stringify(l)}`).toBe(true);
        }
      }
    }
  });

  it("Commander badge sits inside the viewBox, its count on --on-color", () => {
    const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(html)!.map(Number) as [number, number, number];
    const c = node(render(agents, 150), "commander");
    const circle = /<circle([^>]*)>/.exec(c)![1]!;
    const n = (a: string) => Number(new RegExp(`${a}="([^"]+)"`).exec(circle)![1]);
    expect(n("cy") - n("r")).toBeGreaterThanOrEqual(0);
    expect(n("cx") - n("r")).toBeGreaterThanOrEqual(0);
    expect(n("cx") + n("r")).toBeLessThanOrEqual(w);
    expect(n("cy") + n("r")).toBeLessThanOrEqual(h);
    expect(c).toMatch(/<text[^>]*fill="var\(--on-color\)"[^>]*>99\+<\/text>/);
  });

  it("Atlas look: hairlines, no shadows, no hex literals, no motion", () => {
    const s = svg(html);
    expect(s).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(s).not.toMatch(/filter|shadow|<animate/);
    for (const w of s.match(/stroke-width="([^"]+)"/g) ?? []) expect(w).toBe('stroke-width="1"');
    expect(s).toContain('vector-effect="non-scaling-stroke"');
  });
});
