import { describe, expect, it } from "vitest";
import { classify, payoff, reworked, sizeBucket, ticketNumber, ticketStarts, type MergedPr } from "./payoff";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const H = 3_600_000;
const at = (hoursBeforeNow: number) => new Date(NOW.getTime() - hoursBeforeNow * H).toISOString();

let seq = 0;
/** A merged PR: merged `mergedAgoH` hours before NOW, open for `openH` hours. */
function pr(branch: string, mergedAgoH: number, openH: number, over: Partial<MergedPr> = {}): MergedPr {
  seq += 1;
  return {
    repo: "saltylvn/the-war-room",
    number: seq,
    title: `PR ${seq}`,
    branch,
    createdAt: at(mergedAgoH + openH),
    mergedAt: at(mergedAgoH),
    changedLines: 50,
    files: [`src/file-${seq}.ts`],
    ...over,
  };
}
const factory = (mergedAgoH: number, openH: number, over: Partial<MergedPr> = {}) => pr("saltylvn/ops-7-thing", mergedAgoH, openH, over);
const before = (mergedAgoH: number, openH: number, over: Partial<MergedPr> = {}) => pr("feature/thing", mergedAgoH, openH, over);

describe("classify", () => {
  it.each([
    ["saltylvn/ops-101-payoff-panel", "factory"],
    ["saltylvn/slty-35-agent-loop", "factory"],
    ["saltylvn/sal-21-scaffold", "before"],
    ["fix/audit-nits", "before"],
    ["dependabot/npm_and_yarn/next-16.5.1", "before"],
    ["saltylvn/ops-logo-loop", "before"],
    ["other/saltylvn/ops-1-x", "before"],
  ] as const)("%s → %s", (branch, side) => {
    expect(classify(branch)).toBe(side);
  });
});

describe("ticketNumber", () => {
  it("reads the ticket number from a Factory branch (SLTY and OPS share numbers: the key was renamed)", () => {
    expect(ticketNumber("saltylvn/ops-101-payoff")).toBe(101);
    expect(ticketNumber("saltylvn/slty-35-agent-loop")).toBe(35);
    expect(ticketNumber("fix/audit")).toBeNull();
  });
});

describe("sizeBucket", () => {
  it.each([
    [0, "small"],
    [100, "small"],
    [101, "medium"],
    [400, "medium"],
    [401, "large"],
  ] as const)("%i lines → %s", (lines, bucket) => {
    expect(sizeBucket(lines)).toBe(bucket);
  });
});

describe("reworked", () => {
  const key = (p: MergedPr) => `${p.repo}#${p.number}`;

  it("flags a PR when a later fix PR within 7 days touches the same file", () => {
    const a = before(100, 1, { files: ["src/a.ts", "src/b.ts"] });
    const fix = before(90, 1, { title: "Fix the header", files: ["src/b.ts"] });
    expect(reworked([a, fix])).toEqual(new Set([key(a)]));
  });

  it("counts a revert or fix named only in the branch", () => {
    const a = factory(100, 1, { files: ["src/a.ts"] });
    const revert = pr("revert-12-thing", 99, 1, { files: ["src/a.ts"] });
    const fixBranch = pr("fix/mobile", 98, 1, { files: ["src/a.ts"] });
    expect(reworked([a, revert])).toEqual(new Set([key(a)]));
    expect(reworked([a, fixBranch])).toEqual(new Set([key(a)]));
  });

  it("ignores a later PR that is not a fix, touches other files, is in another repo, or lands after 7 days", () => {
    const a = before(400, 1, { files: ["src/a.ts"] });
    const notFix = before(390, 1, { title: "Add a prefix option", files: ["src/a.ts"] });
    const otherFile = before(390, 1, { title: "Fix b", files: ["src/b.ts"] });
    const otherRepo = before(390, 1, { title: "Fix a", repo: "saltylvn/scope", files: ["src/a.ts"] });
    const late = before(400 - 7 * 24 - 1, 1, { title: "Fix a", files: ["src/a.ts"] });
    expect(reworked([a, notFix, otherFile, otherRepo, late]).has(key(a))).toBe(false);
  });

  it.each([
    ["Fix the header", "feature/x"],
    ["Fixes #12", "feature/x"],
    ["Fixed a typo", "feature/x"],
    ["Revert \"Add x\"", "feature/x"],
    ["Header", "fix/mobile"],
    ["Header", "hotfix/login"],
    ["Header", "bugfix/login"],
    ["Header", "revert-12-thing"],
    ["Header", "saltylvn/ops-9-fix-header"],
  ])("a later PR titled %j on branch %j counts as a fix", (title, branch) => {
    const a = before(100, 1, { files: ["src/a.ts"] });
    const fix = pr(branch, 90, 1, { title, files: ["src/a.ts"] });
    expect(reworked([a, fix]).has(key(a))).toBe(true);
  });

  it.each([
    ["Add fixtures", "feature/x"],
    ["Update the fixture", "feature/x"],
    ["Add a prefix option", "feature/x"],
    ["Header", "feature/fixtures"],
    ["Header", "feature/suffix-parser"],
  ])("a later PR titled %j on branch %j is not a fix", (title, branch) => {
    const a = before(100, 1, { files: ["src/a.ts"] });
    const notFix = pr(branch, 90, 1, { title, files: ["src/a.ts"] });
    expect(reworked([a, notFix]).has(key(a))).toBe(false);
  });

  it("an earlier fix never reworks a later PR", () => {
    const fix = before(100, 1, { title: "Fix a", files: ["src/a.ts"] });
    const a = before(90, 1, { files: ["src/a.ts"] });
    expect(reworked([fix, a])).toEqual(new Set());
  });
});

describe("payoff", () => {
  it("compares Before and Factory: median open → merge, merges per active day, rework share, and the change", () => {
    // Before: 6 PRs open 10h, merged on 3 days (2 a day). Factory: 6 PRs open 2h, all on 1 day.
    const prs = [
      ...[0, 1, 2, 3, 4, 5].map((i) => before(100 + Math.floor(i / 2) * 24, 10)),
      ...[0, 1, 2, 3, 4, 5].map((i) => factory(1 + i, 2)),
    ];
    const result = payoff(prs, new Map(), NOW);
    // All merged under 7 days ago: no PR has had the full rework window yet.
    expect(result.overall.before).toEqual({ n: 6, medianOpenToMergeH: 10, perActiveDay: 2, reworkN: 0, reworkShare: null });
    expect(result.overall.factory).toEqual({ n: 6, medianOpenToMergeH: 2, perActiveDay: 6, reworkN: 0, reworkShare: null });
    expect(result.overall.change).toEqual({ openToMerge: 0.2, perActiveDay: 3, reworkPoints: null });
  });

  it("never gives a ratio when a side has fewer than 5 PRs", () => {
    const prs = [...[0, 1, 2, 3, 4].map((i) => before(100 + i, 10)), ...[0, 1, 2, 3].map((i) => factory(1 + i, 2))];
    const result = payoff(prs, new Map(), NOW);
    expect(result.overall.factory.n).toBe(4);
    expect(result.overall.change).toBeNull();
  });

  it("computes the rework share per side from the whole PR set", () => {
    const shared = { files: ["src/x.ts"] };
    const prs = [
      ...[0, 1, 2, 3].map((i) => before(500 + i, 10)),
      before(300, 10, shared),
      factory(200, 1, { ...shared, title: "Fix x" }), // reworks the Before PR at 300h ago
      ...[0, 1, 2, 3].map((i) => factory(170 + i, 1)),
    ];
    const result = payoff(prs, new Map(), NOW);
    expect(result.overall.before.reworkShare).toBeCloseTo(0.2);
    expect(result.overall.factory.reworkShare).toBe(0);
    expect(result.overall.change?.reworkPoints).toBeCloseTo(-20);
  });

  it("rework share counts only PRs merged at least 7 days ago, with its own sample size", () => {
    const shared = { files: ["src/x.ts"] };
    const prs = [
      ...[0, 1, 2, 3, 4].map((i) => before(500 + i, 10)),
      factory(300, 1, shared),
      factory(250, 1, { ...shared, title: "Fix x" }),
      ...[0, 1, 2].map((i) => factory(200 + i, 1)),
      ...[0, 1, 2, 3, 4].map((i) => factory(1 + i, 1)), // too recent to judge
    ];
    const { factory: f, change } = payoff(prs, new Map(), NOW).overall;
    expect(f.n).toBe(10);
    expect(f.reworkN).toBe(5);
    expect(f.reworkShare).toBeCloseTo(0.2);
    expect(change?.reworkPoints).toBeCloseTo(20);
  });

  it("rework share is not enough data under 5 judged PRs, even when the side has enough PRs", () => {
    const prs = [...[0, 1, 2, 3, 4].map((i) => before(500 + i, 10)), ...[0, 1, 2, 3, 4, 5].map((i) => factory(1 + i, 1)), factory(300, 1)];
    const { factory: f, change } = payoff(prs, new Map(), NOW).overall;
    expect(f.reworkN).toBe(1);
    expect(f.reworkShare).toBeNull();
    expect(change?.reworkPoints).toBeNull();
    expect(change?.openToMerge).not.toBeNull();
  });

  it("handles no PRs and a single PR without a ratio", () => {
    const empty = payoff([], new Map(), NOW);
    expect(empty.overall.before).toEqual({ n: 0, medianOpenToMergeH: null, perActiveDay: null, reworkN: 0, reworkShare: null });
    expect(empty.overall.change).toBeNull();
    expect(empty.ticketToMerge).toEqual({ n: 0, medianH: null });
    expect(empty.weekly.every((w) => w.factory.merged === 0 && w.before.merged === 0)).toBe(true);
    const one = payoff([factory(1, 2)], new Map(), NOW);
    expect(one.overall.factory).toMatchObject({ n: 1, medianOpenToMergeH: 2, perActiveDay: 1 });
    expect(one.overall.change).toBeNull();
  });

  it("counts active days in UTC: merges either side of midnight are two days", () => {
    // NOW is 12:00 UTC; 12.5h and 11.5h before are 23:30 and 00:30 UTC.
    const { factory: f } = payoff([factory(12.5, 1), factory(11.5, 1)], new Map(), NOW).overall;
    expect(f.perActiveDay).toBe(1);
  });

  it("splits like-for-like by size", () => {
    const prs = [
      ...[0, 1, 2, 3, 4].map((i) => before(100 + i, 10, { changedLines: 500 })),
      ...[0, 1, 2, 3, 4].map((i) => factory(1 + i, 2, { changedLines: 80 })),
    ];
    const { bySize } = payoff(prs, new Map(), NOW);
    expect(bySize.small.factory.n).toBe(5);
    expect(bySize.small.before.n).toBe(0);
    expect(bySize.small.change).toBeNull();
    expect(bySize.large.before.n).toBe(5);
    expect(bySize.medium.before.medianOpenToMergeH).toBeNull();
  });

  it("measures ticket start → merge for Factory PRs whose ticket has a start time", () => {
    const prs = [factory(10, 1, { branch: "saltylvn/ops-1-a" }), factory(20, 1, { branch: "saltylvn/slty-2-b" }), factory(30, 1, { branch: "saltylvn/ops-9-c" }), before(5, 1)];
    const starts = new Map([
      [1, at(14)],
      [2, at(26)],
    ]);
    expect(payoff(prs, starts, NOW).ticketToMerge).toEqual({ n: 2, medianH: null }); // under 5 tickets: no median
  });

  it("counts a ticket once: stacked PRs use the last merge, and the median needs 5 tickets", () => {
    const starts = new Map([1, 2, 3, 4, 5].map((n) => [n, at(20)] as [number, string]));
    const prs = [
      ...[1, 2, 3, 4, 5].map((n) => factory(10, 1, { branch: `saltylvn/ops-${n}-part-1` })),
      factory(4, 1, { branch: "saltylvn/ops-1-part-2" }), // ticket 1 finishes 16h after its start
    ];
    expect(payoff(prs, starts, NOW).ticketToMerge).toEqual({ n: 5, medianH: 10 });
  });

  it("buckets the last 6 weeks, oldest first, with merges and median open → merge per side", () => {
    const prs = [factory(1, 2), factory(2, 4), before(24 * 7 + 1, 10), before(24 * 7 * 6 + 1, 10)];
    const { weekly } = payoff(prs, new Map(), NOW);
    expect(weekly).toHaveLength(6);
    expect(weekly[5]).toEqual({ start: at(24 * 7), factory: { merged: 2, medianOpenToMergeH: 3 }, before: { merged: 0, medianOpenToMergeH: null } });
    expect(weekly[4]?.before).toEqual({ merged: 1, medianOpenToMergeH: 10 });
    expect(weekly.reduce((n, w) => n + w.before.merged, 0)).toBe(1);
  });
});

describe("ticketStarts", () => {
  it("maps ticket numbers to start times, skipping tickets never started", () => {
    const m = (id: string, startedAt: string | null) => ({ id, startedAt });
    expect(ticketStarts([m("OPS-7", "2026-12-01T00:00:00.000Z"), m("SLTY-9", null), m("weird", "2026-12-01T00:00:00.000Z")])).toEqual(
      new Map([[7, "2026-12-01T00:00:00.000Z"]]),
    );
  });

  it("leaves GitHub tickets (GH-n) out: their numbers would pair with old OPS branches of the same number", () => {
    const m = (id: string, startedAt: string | null) => ({ id, startedAt });
    expect(ticketStarts([m("GH-7", "2026-12-01T00:00:00.000Z"), m("OPS-8", "2026-12-02T00:00:00.000Z")])).toEqual(new Map([[8, "2026-12-02T00:00:00.000Z"]]));
  });
});
