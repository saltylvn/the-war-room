import { describe, expect, it } from "vitest";
import type { MergedPr } from "@/src/adapters/github/github-adapter";
import { classify, payoff, reworked, sizeBucket, ticketNumber, ticketStarts } from "./payoff";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const H = 3_600_000;
const at = (hoursBeforeNow: number) => new Date(NOW.getTime() - hoursBeforeNow * H).toISOString();

let seq = 0;
/** A merged PR: merged `mergedAgoH` hours before NOW, open for `openH` hours. */
function pr(branch: string, mergedAgoH: number, openH: number, over: Partial<MergedPr> = {}): MergedPr {
  seq += 1;
  return {
    repo: "saltylvn/war-room",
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
    expect(result.overall.before).toEqual({ n: 6, medianOpenToMergeH: 10, perActiveDay: 2, reworkShare: 0 });
    expect(result.overall.factory).toEqual({ n: 6, medianOpenToMergeH: 2, perActiveDay: 6, reworkShare: 0 });
    expect(result.overall.change).toEqual({ openToMerge: 0.2, perActiveDay: 3, reworkPoints: 0 });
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
      ...[0, 1, 2, 3].map((i) => factory(10 + i, 1)),
    ];
    const result = payoff(prs, new Map(), NOW);
    expect(result.overall.before.reworkShare).toBeCloseTo(0.2);
    expect(result.overall.factory.reworkShare).toBe(0);
    expect(result.overall.change?.reworkPoints).toBeCloseTo(-20);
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
    expect(payoff(prs, starts, NOW).ticketToMerge).toEqual({ n: 2, medianH: 5 });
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
  it("maps ticket numbers to Linear start times, skipping tickets never started", () => {
    const m = (id: string, startedAt: string | null) => ({ id, startedAt });
    expect(ticketStarts([m("OPS-7", "2026-12-01T00:00:00.000Z"), m("SLTY-9", null), m("weird", "2026-12-01T00:00:00.000Z")])).toEqual(
      new Map([[7, "2026-12-01T00:00:00.000Z"]]),
    );
  });
});
