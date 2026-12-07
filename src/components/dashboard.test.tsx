import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DashboardData } from "@/src/data/load-dashboard";
import { DONE, hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, pr, TODO } from "@/src/domain/__fixtures__/builders";
import { Dashboard } from "./dashboard";

const data: DashboardData = {
  fetchedAt: NOW.toISOString(),
  linear: {
    status: "ok",
    data: {
      truncated: false,
      missions: [
        mission("SLTY-25", IN_PROGRESS, { agent: "Breacher", title: "War Room page" }),
        mission("SLTY-40", IN_REVIEW, { agent: "Sentinel" }),
        mission("SLTY-41", IN_REVIEW, { agent: "Breacher" }),
        mission("SLTY-18", TODO, { labels: ["human"], title: "Create tokens", updatedAt: hoursAgo(1) }),
        mission("SLTY-19", NEEDS_COMMANDER, { title: "Pick a palette", updatedAt: hoursAgo(30) }),
        mission("SLTY-10", DONE, { title: "Shipped thing", updatedAt: hoursAgo(2) }),
      ],
      activity: [
        { issue: "SLTY-25", author: "Tyler", excerpt: "[Breacher] On mission. <script>alert(1)</script>", createdAt: hoursAgo(1) },
        { issue: "SLTY-40", author: "Tyler", excerpt: "[Sentinel] Round 2/3: CHANGES", createdAt: hoursAgo(2) },
      ],
    },
  },
  github: {
    status: "ok",
    data: [
      { repo: "saltylvn/war-room", status: "ok", pullRequests: [pr("saltylvn/war-room", 6, "pass"), { ...pr("saltylvn/war-room", 7, "FAIL"), createdAt: hoursAgo(50) }] },
      { repo: "saltylvn/gone", status: "unavailable", reason: "HTTP 404" },
    ],
  },
};

const render = (d: DashboardData) => renderToStaticMarkup(<Dashboard data={d} now={NOW} />);
const html = render(data);
/** Innermost region by its heading id (lanes nest inside the loop, so lanes are matched directly). */
const region = (h: string, id: string) => {
  const m = new RegExp(`<section[^>]*aria-labelledby="${id}"[^>]*>([\\s\\S]*?)</section>`).exec(h);
  if (!m) throw new Error(`no region ${id}`);
  return m[1]!;
};
/** A landmark's opening tag, by element name and a distinguishing attribute. */
const openTag = (h: string, tag: string, attr: string) => {
  const m = new RegExp(`<${tag}[^>]*${attr}[^>]*>`).exec(h);
  if (!m) throw new Error(`no <${tag}> with ${attr}`);
  return m[0];
};
const header = (h: string) => /<header[\s\S]*?<\/header>/.exec(h)![0];
/** The <dd> following a <dt> label in the header counts. */
const count = (h: string, label: string) =>
  new RegExp(`<dt[^>]*>${label}</dt><dd[^>]*>([\\s\\S]*?)</dd>`).exec(header(h))?.[1]?.replace(/<a [^>]*>|<\/a>/g, "").trim();

describe("Dashboard: header", () => {
  it("Factory label, wordmark, attention, last refresh; one h1 and a skip link", () => {
    const hd = header(html);
    expect(hd).toMatch(/<h1[^>]*>War Room<\/h1>/);
    expect(hd).toMatch(/class="eyebrow"[^>]*>Factory · Agentic Build System</);
    expect(hd).toContain("Needs attention");
    expect(hd).not.toContain("Stand-down"); // local-only flag: Vercel cannot read it, so the header does not show it
    expect(hd).toContain(`dateTime="${NOW.toISOString()}"`);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<a[^>]*href="#main"[^>]*>Skip to main content<\/a>/);
  });

  it("counts active agents, open PRs, red CI and Needs Commander", () => {
    expect(count(html, "Active agents")).toBe("2");
    expect(count(html, "Open PRs")).toBe("2");
    expect(count(html, "Red CI")).toBe("1");
    expect(count(html, "Needs Commander")).toBe("2");
  });

  it("Needs Commander links to the Merge stage of the build loop", () => {
    expect(header(html)).toMatch(/<dt[^>]*>Needs Commander<\/dt><dd[^>]*>\s*<a href="#stage-merge"[^>]*>2<\/a>/);
    expect(html).toMatch(/<li[^>]*id="stage-merge"/);
  });

  it("all clear when nothing waits", () => {
    const quiet: DashboardData = { ...data, linear: { status: "ok", data: { missions: [], activity: [], truncated: false } }, github: { status: "ok", data: [] } };
    const h = render(quiet);
    expect(h).toContain("All clear");
    expect(count(h, "Needs Commander")).toBe("0");
  });
});

describe("Dashboard: layout and semantics", () => {
  it("landmarks: header, main, and two labelled asides", () => {
    expect(html).toMatch(/<header[\s>]/);
    expect(html).toMatch(/<main[^>]*id="main"/);
    const asides = html.match(/<aside[^>]*>/g) ?? [];
    expect(asides).toHaveLength(2);
    for (const a of asides) expect(a).toMatch(/aria-label(ledby)?="[^"]+"/);
  });

  it("DOM (mobile and keyboard) order: header, build loop, Needs Commander, lanes, PRs, activity", () => {
    const at = (s: string) => {
      const i = html.indexOf(s);
      expect(i, s).toBeGreaterThanOrEqual(0);
      return i;
    };
    const order = ["<header", 'aria-labelledby="build-loop"', 'aria-labelledby="needs-commander"', 'aria-labelledby="agent-loop"', 'aria-labelledby="pr-health"', 'aria-labelledby="activity"'].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("desktop (xl): main spans two columns, the rail sits in the third", () => {
    expect(openTag(html, "main", 'id="main"')).toContain("xl:col-span-2");
    for (const a of html.match(/<aside[^>]*>/g)!) expect(a).toContain("xl:col-start-3");
  });

  it("the build loop comes first, with live counts from the tickets and the need-you badge", () => {
    const loop = /aria-labelledby="build-loop"[\s\S]*?<\/ol>/.exec(html)![0];
    expect(loop).toMatch(/<ol[^>]*aria-label="Build loop"/);
    expect(loop).toMatch(/data-stage="build"[\s\S]*?data-count="1"/);
    expect(loop).toMatch(/data-stage="review"[\s\S]*?data-count="2"/);
    expect(loop).toMatch(/data-stage="decide"[\s\S]*?data-count="1"/);
    expect(loop).toContain("1 need you");
  });

  it("no dangerouslySetInnerHTML anywhere in the view", () => {
    const dir = new URL("./mission-control/", import.meta.url);
    const files = [new URL("./dashboard.tsx", import.meta.url), ...readdirSync(dir).map((f) => new URL(f, dir))];
    for (const f of files) expect(readFileSync(f, "utf8")).not.toContain("dangerouslySetInnerHTML");
  });
});

describe("Dashboard: loop lanes", () => {
  const stages = ["plan", "green_light", "build", "review", "decide", "done"];

  it("six labelled lanes in loop order; Done shows its 7-day window", () => {
    const ids = [...html.matchAll(/<section[^>]*aria-labelledby="(lane-[^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(stages.map((s) => `lane-${s}`));
    expect(region(html, "lane-done")).toContain("Done 7d");
    expect(region(html, "lane-green_light")).toContain("Approve");
  });

  it("a card shows the mono id linking to Linear, the title and an agent badge", () => {
    const build = region(html, "lane-build");
    expect(build).toMatch(/<a[^>]*href="https:\/\/linear.app\/saltylvn\/issue\/SLTY-25"[^>]*>/);
    expect(build).toMatch(/class="[^"]*font-mono[^"]*"[^>]*>SLTY-25</);
    expect(build).toContain("War Room page");
    expect(build).toMatch(/>Breacher</);
  });

  it("Review cards show the Sentinel round, or R? when none is known", () => {
    const review = region(html, "lane-review");
    expect(review).toContain("R2/3");
    expect(review).toContain("R?");
  });

  it("lane headers are neutral: colour belongs to agents, shown on each card's agent chip", () => {
    for (const stage of stages) {
      const head = /<h3[^>]*class="([^"]*)"/.exec(region(html, `lane-${stage}`))![1]!;
      expect(head).not.toMatch(/bg-(red|blue|yellow|green|purple|pink)/);
    }
    expect(region(html, "lane-build")).toMatch(/data-agent="Breacher" data-color="blue"/);
    expect(region(html, "lane-review")).toMatch(/data-agent="Sentinel" data-color="red"/);
  });

  it("an empty lane shows a quiet dash", () => {
    const plan = region(html, "lane-plan");
    expect(plan).toContain("—");
    expect(plan).not.toContain("<a ");
  });

  it("lanes scroll horizontally with snap on mobile and form a 3×2 grid from md", () => {
    const scroller = /<div[^>]*class="([^"]*snap-x[^"]*)"/.exec(html)![1]!;
    expect(scroller).toContain("overflow-x-auto");
    expect(scroller).toContain("md:grid-cols-3");
  });
});

describe("Dashboard: Commander rail", () => {
  it("Needs Commander: oldest first, each linking to its Linear issue", () => {
    const r = region(html, "needs-commander");
    expect(r).toContain('href="https://linear.app/saltylvn/issue/SLTY-19"');
    expect(r).toContain('href="https://linear.app/saltylvn/issue/SLTY-18"');
    expect(r.indexOf("SLTY-19")).toBeLessThan(r.indexOf("SLTY-18"));
    expect(r).toContain("Pick a palette");
  });

  it("Needs Commander: says so when nothing waits", () => {
    const h = render({ ...data, linear: { status: "ok", data: { missions: [], activity: [], truncated: false } } });
    expect(region(h, "needs-commander")).toContain("Nothing waiting");
  });

  it("PR health: failing first, CI state and age, unreadable repos noted", () => {
    const r = region(html, "pr-health");
    expect(r.indexOf("#7")).toBeLessThan(r.indexOf("#6"));
    expect(r).toContain("FAIL");
    expect(r).toContain("2d");
    expect(r).toContain("2h");
    expect(r).toContain("saltylvn/gone");
  });

  it("PR health: says so when there are no open PRs", () => {
    expect(region(render({ ...data, github: { status: "ok", data: [] } }), "pr-health")).toContain("No open pull requests.");
  });

  it("activity: renders comment text as plain text", () => {
    const r = region(html, "activity");
    expect(r).toContain("[Breacher] On mission.");
    expect(r).not.toContain("<script>");
    expect(r).toContain("&lt;script&gt;");
  });
});

describe("Dashboard: degraded sources", () => {
  it("Linear down: the outage is announced once, not once per region (audit nit 3)", () => {
    const h = render({ ...data, linear: { status: "unavailable", reason: "token missing or rejected" } });
    expect(h.match(/role="status"[^>]*>(?:(?!<\/p>)[\s\S])*Linear unavailable/g)).toHaveLength(1);
  });

  it("card and PR links stretch over their whole row: a 44px tap target (audit nit 2)", () => {
    const h = render(data);
    expect(h).toMatch(/<li class="[^"]*relative[^"]*"[^>]*>\s*<a [^>]*class="[^"]*after:absolute after:inset-0[^"]*"[^>]*>SLTY-25</);
    expect(h).toMatch(/<li class="[^"]*relative[^"]*"[^>]*>(?:(?!<\/li>)[\s\S])*?after:absolute after:inset-0[^"]*"[^>]*>war-room#6</);
  });

  it("Linear down: inline notices, unknown counts, GitHub still renders", () => {
    const h = render({ ...data, linear: { status: "unavailable", reason: "token missing or rejected" } });
    for (const id of ["needs-commander", "activity"]) expect(region(h, id)).toContain("Linear unavailable: token missing or rejected");
    expect(h).toMatch(/aria-labelledby="build-loop"[\s\S]*?Linear unavailable/);
    expect(h).toMatch(/aria-labelledby="agent-loop"[\s\S]*?Linear unavailable/);
    expect(region(h, "pr-health")).toContain("#7");
    expect(count(h, "Active agents")).toContain("unknown");
    expect(count(h, "Needs Commander")).toContain("unknown");
    expect(count(h, "Open PRs")).toBe("2");
    expect(h).toContain("Needs attention");
  });

  it("GitHub down: inline notice and unknown PR counts", () => {
    const h = render({ ...data, github: { status: "unavailable", reason: "rate limited" } });
    expect(region(h, "pr-health")).toContain("GitHub unavailable: rate limited");
    expect(count(h, "Open PRs")).toContain("unknown");
    expect(count(h, "Red CI")).toContain("unknown");
    expect(region(h, "lane-build")).toContain("SLTY-25");
  });
});

describe("Dashboard: SDLC wording", () => {
  it("renders none of the old Factory terms (agent names and Needs Commander stay)", () => {
    const clean: DashboardData = {
      ...data,
      linear: {
        status: "ok",
        data: {
          truncated: true,
          // Default fixture titles say "Mission …" (Linear data, not UI text): retitle them.
          missions: (data.linear.status === "ok" ? data.linear.data.missions : []).map((m) => ({ ...m, title: `Ticket ${m.id}` })),
          activity: [{ issue: "SLTY-40", author: "Tyler", excerpt: "[Sentinel] Round 2/3: CHANGES", createdAt: hoursAgo(2) }],
        },
      },
    };
    const visible = render(clean).replace(/<[^>]*>/g, " ");
    expect(visible).not.toMatch(/\b(green[ -]?light(s|ing)?|missions?|sitrep|intel|opord|ops board|stand[ -]down)\b/i);
    expect(visible).toContain("Needs Commander");
  });
});
