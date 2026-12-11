import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MergedHistory, MergedPr } from "@/src/adapters/github/github-adapter";
import type { DashboardData } from "@/src/data/load-dashboard";
import { DONE, mission } from "@/src/domain/__fixtures__/builders";
import { PayoffPanel } from "./payoff";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const H = 3_600_000;
const at = (h: number) => new Date(NOW.getTime() - h * H).toISOString();
let seq = 0;
function pr(branch: string, mergedAgoH: number, openH: number, changedLines = 50): MergedPr {
  seq += 1;
  return { repo: "saltylvn/the-war-room", number: seq, title: `PR ${seq}`, branch, createdAt: at(mergedAgoH + openH), mergedAt: at(mergedAgoH), changedLines, files: [`f${seq}`] };
}
const six = (branch: string, openH: number, from: number) => Array.from({ length: 6 }, (_, i) => pr(branch, from + i * 24, openH));

const tickets: DashboardData["tickets"] = {
  status: "ok",
  data: { missions: [mission("OPS-7", DONE, { startedAt: at(30) })], activity: [], truncated: false, skipped: 0 },
};
const render = (history: DashboardData["history"], t: DashboardData["tickets"] = tickets) =>
  renderToStaticMarkup(<PayoffPanel history={history} tickets={t} now={NOW} />);
const ok = (data: MergedHistory): DashboardData["history"] => ({ status: "ok", data });
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("PayoffPanel", () => {
  const full = render(ok({ prs: [...six("feature/x", 10, 200), ...six("saltylvn/ops-7-x", 2, 1)], unreadable: [] }));

  it("compares Before and Factory with sample sizes and the change", () => {
    const t = text(full);
    expect(t).toContain("PR open → merge (median)");
    expect(t).toMatch(/10\.0 h n=6 2\.0 h n=6 5\.0× faster/);
    expect(t).toContain("Reworked after merge");
    expect(full).toMatch(/<table/);
  });

  it("rework uses its own sample (PRs at least 7 days old), shown as n", () => {
    // Before PRs merged 200h+ ago are judged (n=6); Factory PRs are all under 7 days old (n=0).
    expect(text(full)).toMatch(/Reworked after merge \(PRs ≥7 days old\) 0% n=6 not enough data n=0 not enough data/);
  });

  it("shows ticket start → merge for Factory only, on its own", () => {
    // OPS-7's six PRs are one ticket: counted once, so under 5 tickets.
    expect(text(full)).toContain("Ticket start → merge (Factory only): not enough data n=1");
  });

  it("splits like-for-like by size", () => {
    expect(text(full)).toContain("Like-for-like by size");
    expect(text(full)).toContain("≤100 lines");
  });

  it("draws weekly bars as SVG with a text summary, Factory solid and before hollow (not colour alone)", () => {
    expect(full.match(/<figure/g)).toHaveLength(2);
    expect(full.match(/<figcaption/g)).toHaveLength(2);
    expect(full).toMatch(/<svg[^>]*role="img"/);
    expect(full).toMatch(/data-side="factory"/);
    expect(full).toMatch(/data-side="before"/);
    expect(text(full)).toMatch(/Legend: Factory \(solid\), before \(hollow\)/);
  });

  it("states the caveats", () => {
    expect(text(full)).toContain("“Before” PRs may also be AI-assisted");
    expect(text(full)).toContain("Rework can miss PRs with more than 100 files (only the first 100 files per PR are read)");
    expect(text(full)).toContain("The last 300 merged PRs per repo, by the date they were opened (GitHub can’t sort by merge date)");
    expect(text(full)).toContain("Repos on hold still count: a hold pauses new work, not past PRs");
    expect(text(full)).toContain("“Before” includes bot PRs such as Dependabot");
    expect(text(full)).toContain("A hand-made PR on a ticket branch name (saltylvn/ops-N-…) counts as Factory");
    expect(text(full)).toContain("The rework share uses only PRs merged at least 7 days ago");
    expect(text(full)).toContain("“Fixing” and “Reverting” don’t count as fix words");
  });

  it("never shows a ratio with fewer than 5 PRs on a side", () => {
    const t = text(render(ok({ prs: [...six("feature/x", 10, 200), pr("saltylvn/ops-7-x", 1, 2)], unreadable: [] })));
    expect(t).not.toMatch(/×/);
    expect(t).toContain("not enough data");
  });

  it("names repos it could not read", () => {
    expect(text(render(ok({ prs: [], unreadable: ["saltylvn/mesa"] })))).toContain("Not counted (could not read): saltylvn/mesa");
  });

  it("says GitHub is unavailable instead of guessing", () => {
    const h = render({ status: "unavailable", reason: "rate limited" });
    expect(text(h)).toContain("GitHub unavailable: rate limited");
    expect(h).not.toMatch(/<table|<svg/);
  });

  it("still compares PRs when the tickets are down, without ticket times", () => {
    const t = text(render(ok({ prs: [...six("feature/x", 10, 200), ...six("saltylvn/ops-7-x", 2, 1)], unreadable: [] }), { status: "unavailable", reason: "unreachable" }));
    expect(t).toMatch(/5\.0× faster/);
    expect(t).toContain("Ticket start → merge (Factory only): Tickets unavailable");
  });
});
