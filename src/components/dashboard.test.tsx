import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DashboardData } from "@/src/data/load-dashboard";
import { DONE, hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, pr, TODO } from "@/src/domain/__fixtures__/builders";
import { logoSvg } from "@/lib/logo";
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
      { repo: "saltylvn/the-war-room", status: "ok", pullRequests: [pr("saltylvn/the-war-room", 6, "pass"), { ...pr("saltylvn/the-war-room", 7, "FAIL"), createdAt: hoursAgo(50) }] },
      { repo: "saltylvn/gone", status: "unavailable", reason: "HTTP 404" },
    ],
  },
  merged: { status: "ok", data: { status: "ok", total: 44 } },
  history: { status: "ok", data: { prs: [], unreadable: [] } },
  runs: { status: "ok", data: { runs: [], unreadable: 0, truncated: false } },
  held: { status: "ok", data: [] },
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
/** A project row on the floor, by its data-project name. */
const projectRow = (h: string, project: string) => {
  const m = new RegExp(`<section[^>]*data-project="${project}"[^>]*>([\\s\\S]*?)</section>`).exec(h);
  if (!m) throw new Error(`no project row ${project}`);
  return m[1]!;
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

  it("Needs Commander links to the first waiting ticket on the floor (#stage-merge)", () => {
    expect(header(html)).toMatch(/<dt[^>]*>Needs Commander<\/dt><dd[^>]*>\s*<a href="#stage-merge"[^>]*>2<\/a>/);
    expect(html.match(/id="stage-merge"/g)).toHaveLength(1);
    expect(projectRow(html, "War Room")).toMatch(/<div[^>]*id="stage-merge"[^>]*data-stage="decide"/);
  });

  it("header state: Needs attention has the Commander-green dot; All clear a neutral one; no red", () => {
    const dot = (h: string) => /<span aria-hidden="true" data-state-dot="([^"]+)"/.exec(header(h))?.[1];
    expect(dot(html)).toBe("commander");
    const calm = render({ ...data, linear: { status: "ok", data: { missions: [], activity: [], truncated: false } }, github: { status: "ok", data: [] } });
    expect(dot(calm)).toBe("neutral");
    expect(header(html)).not.toMatch(/bg-red|text-red-ink[^"]*">Needs attention/);
  });

  it("header shows the Loop mark left of the h1, hidden from screen readers, same arcs as the tab icon", () => {
    const hd = header(html);
    const mark = /<svg[^>]*data-logo="loop"[^>]*>[\s\S]*?<\/svg>/.exec(hd)?.[0];
    expect(mark).toBeDefined();
    expect(mark).toMatch(/^<svg[^>]*aria-hidden="true"/);
    expect(mark).toMatch(/width="24" height="24"/);
    expect(hd.indexOf('data-logo="loop"')).toBeLessThan(hd.indexOf("<h1"));
    const d = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
    expect(d(mark!)).toEqual(d(logoSvg("icon")));
    expect(mark).toMatch(/stroke="var\(--yellow\)"[\s\S]*stroke="var\(--blue\)"[\s\S]*stroke="var\(--red\)"[\s\S]*stroke="var\(--ink\)"/);
    expect(mark).toMatch(/<circle[^>]*fill="var\(--green\)"/);
  });

  it("all clear when nothing waits", () => {
    const quiet: DashboardData = { ...data, linear: { status: "ok", data: { missions: [], activity: [], truncated: false } }, github: { status: "ok", data: [] } };
    const h = render(quiet);
    expect(h).toContain("All clear");
    expect(count(h, "Needs Commander")).toBe("0");
  });
});

describe("Dashboard: layout and semantics", () => {
  it("landmarks: header and one full-width main; no side rail", () => {
    expect(html).toMatch(/<header[\s>]/);
    expect(openTag(html, "main", 'id="main"')).not.toMatch(/col-span/);
    expect(html).not.toMatch(/<aside[\s>]/);
    expect(html).not.toMatch(/aria-labelledby="(needs-commander|pr-health|agent-loop)"/);
  });

  it("DOM (mobile and keyboard) order: header, build loop, projects, agents, activity", () => {
    const at = (s: string) => {
      const i = html.indexOf(s);
      expect(i, s).toBeGreaterThanOrEqual(0);
      return i;
    };
    const order = ["<header", 'aria-labelledby="build-loop"', 'aria-labelledby="projects"', 'aria-labelledby="agents"', 'aria-labelledby="activity"'].map(at);
    expect(order).toEqual([...order].sort((a, b) => a - b));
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
    const dirs = [new URL("./mission-control/", import.meta.url), new URL("./floor/", import.meta.url)];
    const files = [new URL("./dashboard.tsx", import.meta.url), ...dirs.flatMap((d) => readdirSync(d).map((f) => new URL(f, d)))];
    for (const f of files) expect(readFileSync(f, "utf8")).not.toContain("dangerouslySetInnerHTML");
  });
});

describe("Dashboard: project rows", () => {
  it("every ticket sits in its project's row, under its stage", () => {
    const wr = projectRow(html, "War Room");
    expect(wr).toMatch(/data-stage="build"[\s\S]*?SLTY-25/);
    expect(wr).toMatch(/data-stage="review"[\s\S]*?SLTY-40[\s\S]*?SLTY-41/);
    expect(wr).toMatch(/data-stage="decide"[\s\S]*?Pick a palette/);
  });

  it("the row shows its repo, open PRs failing first, CI state and age; unwatched repos are not shown", () => {
    const wr = projectRow(html, "War Room");
    expect(wr).toContain('href="https://github.com/saltylvn/the-war-room"');
    expect(wr).toContain("2 open PRs");
    expect(wr.indexOf("war-room#7")).toBeLessThan(wr.indexOf("war-room#6"));
    expect(wr).toContain("FAIL");
    expect(wr).toContain("2d");
    expect(html).not.toContain("saltylvn/gone");
  });

  it("agent colours show on each card's chip; stage headings stay neutral", () => {
    const wr = projectRow(html, "War Room");
    expect(wr).toMatch(/data-agent="Breacher" data-color="blue"/);
    expect(wr).toMatch(/data-agent="Sentinel" data-color="red"/);
    for (const h of wr.match(/<h4[^>]*class="[^"]*"/g)!) expect(h).not.toMatch(/bg-(red|blue|yellow|green|purple|pink)/);
  });

  it("agent cards sit below the projects, live from the tickets", () => {
    const agents = /aria-labelledby="agents"[\s\S]*?<\/ul>/.exec(html)![0];
    expect(agents).toMatch(/data-card="Breacher"[\s\S]*?data-live[^>]*>on <a[^>]*>SLTY-25<\/a> · the-war-room/);
    expect(agents).toMatch(/<a href="#stage-merge"[^>]*>2 waiting<\/a>/);
  });

  it("the page ends with the footer: merged PRs and the operating rules", () => {
    expect(html.indexOf("<footer")).toBeGreaterThan(html.indexOf('aria-labelledby="activity"'));
    expect(html).toMatch(/<dd[^>]*>44<\/dd><dt[^>]*>PRs merged<\/dt>/);
    expect(html).toMatch(/aria-label="Operating rules"/);
  });

  it("activity is folded in a closed <details>", () => {
    expect(region(html, "activity")).toMatch(/^<details><summary[^>]*><h2 id="activity"[^>]*>Activity<\/h2><\/summary>/);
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
    expect(html).toMatch(/<li class="[^"]*relative[^"]*"[^>]*>\s*<a [^>]*class="[^"]*after:absolute after:inset-0[^"]*"[^>]*>SLTY-25</);
    expect(html).toMatch(/<li class="[^"]*relative[^"]*"[^>]*>(?:(?!<\/li>)[\s\S])*?after:absolute after:inset-0[^"]*"[^>]*>the-war-room#6</);
  });

  it("Linear down: inline notices and unknown counts", () => {
    const h = render({ ...data, linear: { status: "unavailable", reason: "token missing or rejected" } });
    for (const id of ["build-loop", "projects", "activity"]) expect(h).toMatch(new RegExp(`aria-labelledby="${id}"[\\s\\S]*?Linear unavailable: token missing or rejected`));
    expect(count(h, "Active agents")).toContain("unknown");
    expect(count(h, "Needs Commander")).toContain("unknown");
    expect(count(h, "Open PRs")).toBe("2");
    expect(h).toContain("Needs attention");
  });

  it("GitHub down: inline notice and unknown PR counts; tickets still render", () => {
    const h = render({ ...data, github: { status: "unavailable", reason: "rate limited" } });
    expect(h).toMatch(/aria-labelledby="projects"[\s\S]*?GitHub unavailable: rate limited/);
    expect(count(h, "Open PRs")).toContain("unknown");
    expect(count(h, "Red CI")).toContain("unknown");
    expect(projectRow(h, "War Room")).toContain("SLTY-25");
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

describe("Dashboard: projects on hold", () => {
  it("a held project moves to Projects on hold and leaves the build loop counts", () => {
    const h = render({ ...data, held: { status: "ok", data: ["saltylvn/the-war-room"] } });
    expect(h).toMatch(/<details[^>]*data-section="on-hold"[\s\S]*data-held="War Room"/);
    expect(h).not.toMatch(/<section[^>]*data-project="War Room"/);
    const loop = /aria-labelledby="build-loop"[\s\S]*?<\/ol>/.exec(h)![0];
    expect(loop).toMatch(/data-stage="build"[\s\S]*?data-count="0"/);
  });

  it("settings unreadable: hold status unavailable, every project still shown", () => {
    const h = render({ ...data, held: { status: "unavailable", reason: "unexpected response" } });
    expect(h).toContain("Hold status unavailable");
    expect(h).toMatch(/<section[^>]*data-project="War Room"/);
    expect(h).not.toContain('data-section="on-hold"');
  });
});

describe("Dashboard: run metrics source", () => {
  it("a failing dispatch log shows the inline notice in its own panel; other panels render as usual", () => {
    const h = render({ ...data, runs: { status: "unavailable", reason: "rate limited" } });
    expect(region(h, "run-metrics")).toContain("Linear unavailable: rate limited");
    expect(projectRow(h, "War Room")).toContain("SLTY-25");
  });

  it("an empty but loaded log says so, never a silently empty panel", () => {
    expect(region(render(data), "run-metrics")).toContain("No dispatch runs in the last 7 days.");
  });
});
