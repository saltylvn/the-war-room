import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RepoPullRequests } from "@/src/domain/model";
import { PROJECTS } from "@/src/config/projects";
import { groupByProject } from "@/src/domain/floor";
import { buildLoop } from "@/src/domain/loop";
import { repoPrs } from "@/src/domain/pr-health";
import { BACKLOG, DONE, hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, pr, review } from "@/src/domain/__fixtures__/builders";
import { ProjectRows } from "./project-rows";

const missions = [
  mission("GH-1", IN_PROGRESS, { agent: "Breacher", project: "War Room" }),
  mission("GH-2", NEEDS_COMMANDER, { project: "War Room", title: "Pick a palette" }),
  mission("GH-3", IN_REVIEW, { agent: "Sentinel", project: "Factory", projectUrl: "https://github.com/saltylvn/the-factory" }),
  ...Array.from({ length: 7 }, (_, i) => mission(`GH-1${i}`, BACKLOG, { project: "Factory", projectUrl: "https://github.com/saltylvn/the-factory", updatedAt: hoursAgo(i + 1) })),
  mission("GH-30", DONE, { project: "scope", updatedAt: hoursAgo(3) }),
  mission("GH-40", IN_PROGRESS, { project: null }),
];
const activity = [review("[Sentinel] Round 2/3: CHANGES", hoursAgo(1), "GH-3")];
const github: RepoPullRequests[] = [
  { repo: "saltylvn/the-war-room", status: "ok", pullRequests: [pr("saltylvn/the-war-room", 6, "pass"), pr("saltylvn/the-war-room", 7, "FAIL")] },
  { repo: "saltylvn/the-factory", status: "ok", pullRequests: [pr("saltylvn/the-factory", 30, "pending")] },
  { repo: "saltylvn/frisco", status: "ok", pullRequests: [pr("saltylvn/frisco", 2, "pass")] },
  { repo: "saltylvn/benchmark", status: "unavailable", reason: "HTTP 404" },
];

const rows = groupByProject(buildLoop(missions, activity, NOW));
const render = (prs: ReturnType<typeof repoPrs> | { unavailable: string } = repoPrs(github), truncated = false) =>
  renderToStaticMarkup(<ProjectRows rows={rows} prs={prs} now={NOW} truncated={truncated} />);
const html = render();

/** A project row: its section, by the project name in data-project. */
const row = (h: string, project: string) => {
  const m = new RegExp(`<section[^>]*data-project="${project}"[^>]*>([\\s\\S]*?)</section>`).exec(h);
  if (!m) throw new Error(`no row ${project}`);
  return m[1]!;
};
/** One stage cell inside a row. */
const cell = (r: string, stage: string) => {
  const m = new RegExp(`<div[^>]*data-stage="${stage}"[^>]*>([\\s\\S]*?)(?=<div[^>]*data-stage=|</div></div>)`).exec(r);
  if (!m) throw new Error(`no cell ${stage}`);
  return m[0];
};
const rowOrder = (h: string) => [...h.matchAll(/<section[^>]*data-project="([^"]+)"/g)].map((m) => m[1]);

describe("ProjectRows", () => {
  it("draws every project not on hold in one list: products busy first, the rest by name, then Unassigned, the Factory last", () => {
    expect(rowOrder(html)).toEqual(["War Room", "atlas", "benchmark", "frisco", "handoff", "mesa", "scope", "Unassigned", "Factory"]);
  });

  it("has no quiet group: no on-hold disclosure and no quiet text when nothing is held", () => {
    expect(html).not.toContain('data-section="on-hold"');
    expect(html.toLowerCase()).not.toContain("quiet");
  });

  it("draws a project with zero tickets as a full, readable row with its links", () => {
    const atlas = row(html, "atlas");
    expect(atlas).toMatch(/<h3[^>]*>atlas<\/h3>/);
    expect(atlas).toMatch(/<a href="https:\/\/github.com\/saltylvn\/atlas-optim"/);
    expect([...atlas.matchAll(/data-stage=/g)]).toHaveLength(6);
    expect([...atlas.matchAll(/No tickets/g)]).toHaveLength(6);
  });

  it("labels each row by its project name", () => {
    expect(html).toMatch(/<section[^>]*aria-labelledby="project-war-room"[^>]*data-project="War Room"/);
    expect(row(html, "War Room")).toMatch(/<h3[^>]*id="project-war-room"[^>]*>War Room<\/h3>/);
  });

  it("links the repo to GitHub in the row header", () => {
    expect(row(html, "War Room")).toMatch(/<a href="https:\/\/github.com\/saltylvn\/the-war-room"[^>]*>saltylvn\/the-war-room<\/a>/);
    // Unassigned has no repo: its header carries no link (its cards still link to their issues).
    expect(/<summary[\s\S]*?<\/summary>/.exec(row(html, "Unassigned"))![0]).not.toContain("github.com");
  });

  it("counts open PRs per repo and lists them under the row", () => {
    const wr = row(html, "War Room");
    expect(wr).toContain("2 open PRs");
    expect(wr).toMatch(/aria-label="Pull requests for saltylvn\/the-war-room"/);
    expect(wr).toMatch(/the-war-room#7[\s\S]*the-war-room#6/);
    expect(row(html, "Factory")).toContain("1 open PR<");
  });

  it("shows a Sentinel-red failing badge only when CI is red", () => {
    expect(row(html, "War Room")).toMatch(/data-tone="sentinel"[^>]*>1 failing</);
    expect(row(html, "Factory")).not.toContain("failing");
  });

  it("says when a repo's PRs or GitHub can't be read", () => {
    expect(row(html, "benchmark")).toContain("PRs unavailable: HTTP 404");
    const down = render({ unavailable: "HTTP 500" });
    expect(down).toContain("GitHub unavailable: HTTP 500");
    expect(row(down, "War Room")).not.toContain("open PR");
  });

  it("caps a cell at 5 cards and links +n more to the repo page", () => {
    const plan = cell(row(html, "Factory"), "plan");
    expect([...plan.matchAll(/<li/g)]).toHaveLength(5);
    expect(plan).toMatch(/<a href="https:\/\/github.com\/saltylvn\/the-factory"[^>]*>\+2 more<\/a>/);
  });

  it("CI badges: FAIL is Sentinel red, pass is neutral with its label", () => {
    const wr = row(html, "War Room");
    expect(wr).toMatch(/data-tone="sentinel"[^>]*>FAIL</);
    expect(wr).toMatch(/data-tone="neutral"[^>]*>pass</);
  });

  it("shows id link, title, agent and the review round on cards", () => {
    const review = cell(row(html, "Factory"), "review");
    expect(review).toMatch(/<a href="https:\/\/github.com\/saltylvn\/the-factory\/issues\/3"[^>]*>GH-3<\/a>/);
    expect(review).toMatch(/data-agent="Sentinel"/);
    expect(review).toContain("R2/3");
  });

  it("anchors #stage-merge once, on the first Merge cell with tickets, and marks those cards needs you", () => {
    expect(html.match(/id="stage-merge"/g)).toHaveLength(1);
    const merge = cell(row(html, "War Room"), "decide");
    expect(merge).toMatch(/<div[^>]*id="stage-merge"[^>]*data-stage="decide"/);
    expect(merge).toMatch(/<li[^>]*class="[^"]*border-orange[^"]*"/);
    expect(merge).toContain("needs you");
    expect(cell(row(html, "War Room"), "build")).not.toContain("needs you");
  });

  it("labels every column, keeps empty stages for the desktop grid only", () => {
    const wr = row(html, "War Room");
    for (const label of ["Plan", "Approve", "Build", "Review", "Merge", "Done"]) expect(wr).toMatch(new RegExp(`<h4[^>]*>${label}`));
    expect(cell(wr, "plan")).toMatch(/<div[^>]*class="[^"]*hidden lg:block/);
    expect(cell(wr, "build")).not.toMatch(/<div[^>]*class="[^"]*hidden lg:block/);
  });

  it("notes when the board read only part of the queue", () => {
    expect(html).not.toContain("not shown");
    expect(render(repoPrs(github), true)).toContain("Some tickets are not shown: the queue has more than one read returns.");
  });

  it("notes the open tickets the queue rules left off, singular and plural, and nothing when there are none", () => {
    const withSkipped = (n: number) => renderToStaticMarkup(<ProjectRows rows={rows} prs={repoPrs(github)} now={NOW} truncated={false} skipped={n} />);
    expect(withSkipped(0)).not.toContain("not shown");
    expect(withSkipped(1)).toContain("1 open ticket not shown: it breaks the queue rules");
    expect(withSkipped(6)).toContain("6 open tickets not shown: they break the queue rules");
  });

  it("with no repo page, +n more goes to the queue's issue list", () => {
    const unassigned = cell(row(html, "Unassigned"), "build");
    expect(unassigned).not.toContain("more");
    const many = groupByProject(buildLoop(Array.from({ length: 7 }, (_, i) => mission(`GH-9${i}`, IN_PROGRESS, { project: null, projectUrl: null, updatedAt: hoursAgo(i + 1) })), [], NOW));
    const h = renderToStaticMarkup(<ProjectRows rows={many} prs={repoPrs([])} now={NOW} truncated={false} />);
    expect(cell(row(h, "Unassigned"), "build")).toMatch(/<a href="https:\/\/github.com\/saltylvn\/the-factory\/issues"[^>]*>\+2 more<\/a>/);
  });

  it("#stage-merge falls back to the first row's Merge cell, then (every project on hold) the Merge column header", () => {
    const calm = groupByProject(buildLoop([mission("GH-1", IN_PROGRESS, { project: "War Room" })], [], NOW));
    const h = renderToStaticMarkup(<ProjectRows rows={calm} prs={repoPrs([])} now={NOW} truncated={false} />);
    expect(h.match(/id="stage-merge"/g)).toHaveLength(1);
    expect(row(h, "War Room")).toMatch(/<div[^>]*id="stage-merge"[^>]*data-stage="decide"/);
    const empty = renderToStaticMarkup(<ProjectRows rows={groupByProject([])} prs={repoPrs([])} now={NOW} truncated={false} />);
    expect(empty.match(/id="stage-merge"/g)).toHaveLength(1);
    expect(row(empty, "atlas")).toMatch(/<div[^>]*id="stage-merge"[^>]*data-stage="decide"/);
    const allHeld = { status: "ok" as const, data: PROJECTS.map((p) => p.repo) };
    const none = renderToStaticMarkup(<ProjectRows rows={groupByProject([], allHeld)} prs={repoPrs([])} now={NOW} truncated={false} />);
    expect(none.match(/id="stage-merge"/g)).toHaveLength(1);
    expect(none).toMatch(/<span id="stage-merge"[^>]*>Merge<\/span>/);
  });
});

describe("ProjectRows: projects on hold", () => {
  const heldMissions = [
    ...missions,
    mission("GH-50", IN_PROGRESS, { project: "benchmark" }),
    mission("GH-51", NEEDS_COMMANDER, { project: "benchmark" }),
    mission("GH-52", DONE, { project: "benchmark" }),
  ];
  const heldGithub: RepoPullRequests[] = [
    ...github.filter((g) => g.repo !== "saltylvn/benchmark"),
    { repo: "saltylvn/benchmark", status: "ok", pullRequests: [pr("saltylvn/benchmark", 3, "FAIL")] },
  ];
  const lanes = buildLoop(heldMissions, activity, NOW);
  const draw = (holds: Parameters<typeof groupByProject>[1]) =>
    renderToStaticMarkup(<ProjectRows rows={groupByProject(lanes, holds)} prs={repoPrs(heldGithub)} now={NOW} truncated={false} />);
  const h = draw({ status: "ok", data: ["saltylvn/benchmark", "saltylvn/scope"] });
  const onHold = (s: string) => /<details[^>]*data-section="on-hold"[\s\S]*?<\/details>/.exec(s)?.[0] ?? "";

  it("draws held projects only under Projects on hold; every other project, even with zero tickets, in the active list", () => {
    const section = onHold(h);
    expect(section).toMatch(/<summary[^>]*>[\s\S]*Projects on hold[\s\S]*2/);
    const rest = h.replace(section, "");
    expect(rowOrder(rest)).not.toContain("benchmark");
    expect(rowOrder(rest)).not.toContain("scope");
    expect(rowOrder(rest)).toEqual(["War Room", "atlas", "frisco", "handoff", "mesa", "Unassigned", "Factory"]);
    expect(h.toLowerCase()).not.toContain("quiet");
  });

  it("lists each held project with its open ticket and open PR counts, not its stage grid", () => {
    const section = onHold(h);
    const bench = /<li[^>]*data-held="benchmark"[\s\S]*?<\/li>/.exec(section)?.[0] ?? "";
    expect(bench).toContain("benchmark");
    expect(bench).toMatch(/<a href="https:\/\/github.com\/saltylvn\/benchmark"/);
    expect(bench).toContain("2 open tickets");
    expect(bench).toContain("1 open PR<");
    expect(section).toMatch(/data-held="scope"[\s\S]*0 open tickets/);
    expect(section).not.toContain("data-stage");
  });

  it("never anchors #stage-merge on a held project", () => {
    expect(h.match(/id="stage-merge"/g)).toHaveLength(1);
    expect(onHold(h)).not.toContain("stage-merge");
  });

  it("shows no on-hold section when nothing is held", () => {
    expect(onHold(draw({ status: "ok", data: [] }))).toBe("");
    expect(draw({ status: "ok", data: [] })).not.toContain("hold status");
  });

  it("settings unreadable: says hold status unavailable and shows every project as active", () => {
    const down = draw({ status: "unavailable", reason: "unexpected response" });
    expect(down).toMatch(/[Hh]old status unavailable/);
    expect(onHold(down)).toBe("");
    expect(rowOrder(down)).toContain("benchmark");
    expect(rowOrder(down)).toContain("scope");
  });
});

describe("ProjectRows: hold reason chip", () => {
  const held = [
    mission("GH-1", NEEDS_COMMANDER, { project: "War Room", holdReason: "failed-verification" }),
    mission("GH-2", NEEDS_COMMANDER, { project: "War Room", holdReason: "unexplained" }),
    mission("GH-3", NEEDS_COMMANDER, { project: "War Room", holdReason: '<img src=x onerror=alert(1)> "><a href="https://evil.example">x</a>' }),
    mission("GH-4", IN_PROGRESS, { project: "War Room" }),
  ];
  const h = renderToStaticMarkup(<ProjectRows rows={groupByProject(buildLoop(held, [], NOW))} prs={repoPrs([])} now={NOW} truncated={false} />);
  /** One card, by its ticket id link. */
  const card = (id: string) => new RegExp(`<li[^>]*>(?:(?!</li>)[\\s\\S])*>${id}</a>[\\s\\S]*?</li>`).exec(h)?.[0] ?? "";

  it("shows the humanized reason slug on a held ticket's card, next to needs you", () => {
    const c = card("GH-1");
    expect(c).toContain("needs you");
    expect(c).toMatch(/data-hold-chip[^>]*>[\s\S]*failed verification<\/bdi><\/span>/);
  });

  it("shows `unexplained` as no reason given", () => {
    expect(card("GH-2")).toMatch(/data-hold-chip[^>]*>[\s\S]*no reason given<\/bdi><\/span>/);
  });

  it("shows no chip on a ticket that is not held", () => {
    expect(card("GH-4")).not.toBe("");
    expect(card("GH-4")).not.toContain("data-hold-chip");
  });

  it("shows no chip when a held ticket carries no reason (null)", () => {
    const none = groupByProject(buildLoop([mission("GH-5", NEEDS_COMMANDER, { project: "War Room" })], [], NOW));
    const out = renderToStaticMarkup(<ProjectRows rows={none} prs={repoPrs([])} now={NOW} truncated={false} />);
    expect(out).toContain("needs you");
    expect(out).not.toContain("data-hold-chip");
  });

  it("keeps an injection-shaped reason inert: escaped text inside the chip, never a tag, link or attribute", () => {
    const c = card("GH-3");
    expect(c).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect([...c.matchAll(/<a[\s>]/g)]).toHaveLength(1); // only the card's own id link
    expect(c).not.toMatch(/<img/i);
    expect(c).not.toContain("evil.example\"");
    expect(h).not.toMatch(/<img/i);
  });
});
