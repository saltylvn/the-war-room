import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DashboardData } from "@/src/data/load-dashboard";
import { hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NOW, pr, TODO } from "@/src/domain/__fixtures__/builders";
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
        mission("SLTY-18", TODO, { labels: ["human"], title: "Create tokens" }),
      ],
      activity: [{ issue: "SLTY-25", author: "Tyler", excerpt: "[Breacher] On mission. <script>alert(1)</script>", createdAt: hoursAgo(1) }],
    },
  },
  github: {
    status: "ok",
    data: [
      { repo: "saltylvn/war-room", status: "ok", pullRequests: [pr("saltylvn/war-room", 6, "pass"), pr("saltylvn/war-room", 7, "FAIL")] },
      { repo: "saltylvn/gone", status: "unavailable", reason: "HTTP 404" },
    ],
  },
};

const render = (d: DashboardData) => renderToStaticMarkup(<Dashboard data={d} now={NOW} />);
const html = render(data);
const region = (h: string, id: string) => {
  const m = new RegExp(`<section[^>]*aria-labelledby="${id}"[^>]*>([\\s\\S]*?)</section>`).exec(h);
  if (!m) throw new Error(`no region ${id}`);
  return m[1]!;
};

describe("Dashboard", () => {
  it("top bar: attention status, stand-down unknown, last refresh", () => {
    const header = /<header[\s\S]*?<\/header>/.exec(html)![0];
    expect(header).toContain("Needs attention");
    expect(header).toContain("Stand-down: unknown");
    expect(header).toContain(`dateTime="${NOW.toISOString()}"`);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<a[^>]*href="#main"[^>]*>Skip to main content<\/a>/);
  });

  it("top bar: all clear when nothing waits", () => {
    const quiet: DashboardData = { ...data, linear: { status: "ok", data: { missions: [], activity: [], truncated: false } }, github: { status: "ok", data: [] } };
    expect(render(quiet)).toContain("All clear");
  });

  it("roster: Commander queue and each call sign with its mission link", () => {
    const r = region(html, "roster");
    expect(r).toContain("Commander");
    expect(r).toContain('href="https://linear.app/saltylvn/issue/SLTY-18"');
    for (const cs of ["Overwatch", "Planner", "Breacher", "Sentinel", "Recon"]) expect(r).toContain(cs);
    expect(r).toContain("on mission");
    expect(r).toContain('href="https://linear.app/saltylvn/issue/SLTY-25"');
    expect(r).toContain("reviewing");
  });

  it("ops board: five columns with counts and mission links", () => {
    const r = region(html, "ops-board");
    for (const col of ["Backlog", "Todo", "In Progress", "In Review", "Done"]) expect(r).toContain(col);
    expect(r).toContain("War Room page");
  });

  it("PRs + CI: failing first, unreadable repos noted", () => {
    const r = region(html, "prs-ci");
    expect(r.indexOf("#7")).toBeLessThan(r.indexOf("#6"));
    expect(r).toContain("FAIL");
    expect(r).toContain("saltylvn/gone");
  });

  it("activity: renders comment text as plain text", () => {
    const r = region(html, "activity");
    expect(r).toContain("[Breacher] On mission.");
    expect(r).not.toContain("<script>");
    expect(r).toContain("&lt;script&gt;");
  });

  it("a failed source shows an inline notice and the rest still renders", () => {
    const h = render({ ...data, linear: { status: "unavailable", reason: "token missing or rejected" } });
    expect(region(h, "roster")).toContain("Linear unavailable: token missing or rejected");
    expect(region(h, "ops-board")).toContain("Linear unavailable");
    expect(region(h, "activity")).toContain("Linear unavailable");
    expect(region(h, "prs-ci")).toContain("#7");
    expect(h).toContain("Needs attention");
  });
});
