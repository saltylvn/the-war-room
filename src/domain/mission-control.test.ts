import { describe, expect, it } from "vitest";
import { agentStatus } from "./agents";
import { DONE, hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, pr, TODO } from "./__fixtures__/builders";
import { ageLabel, headerCounts } from "./mission-control";
import { prHealth } from "./pr-health";

const roster = agentStatus(
  [
    mission("SLTY-1", IN_PROGRESS, { agent: "Breacher" }),
    mission("SLTY-2", IN_REVIEW, { agent: "Sentinel" }),
    mission("SLTY-3", TODO, { agent: "Planner" }),
    mission("SLTY-4", NEEDS_COMMANDER, { agent: "Recon" }),
    mission("SLTY-5", TODO, { labels: ["human"] }),
    mission("SLTY-6", DONE, { agent: "Overwatch" }),
  ],
  [],
  NOW,
);
const prs = prHealth([
  { repo: "saltylvn/the-war-room", status: "ok", pullRequests: [pr("saltylvn/the-war-room", 1, "FAIL"), pr("saltylvn/the-war-room", 2, "pass"), pr("saltylvn/the-war-room", 3, "FAIL", true)] },
]);

describe("headerCounts", () => {
  it("counts active agents (on mission or reviewing), open PRs, red CI and Needs Commander", () => {
    expect(headerCounts(roster, prs)).toEqual({ activeAgents: 2, openPrs: 3, redCi: 2, needsCommander: 2, attention: true });
  });

  it("all clear when nothing waits and CI is green", () => {
    const quiet = agentStatus([], [], NOW);
    expect(headerCounts(quiet, prHealth([]))).toEqual({ activeAgents: 0, openPrs: 0, redCi: 0, needsCommander: 0, attention: false });
  });

  it("red CI alone needs attention", () => {
    expect(headerCounts(agentStatus([], [], NOW), prs).attention).toBe(true);
  });

  it("an unavailable source gives null counts (shown as unknown) and needs attention", () => {
    expect(headerCounts(null, prs)).toEqual({ activeAgents: null, openPrs: 3, redCi: 2, needsCommander: null, attention: true });
    expect(headerCounts(agentStatus([], [], NOW), null)).toEqual({ activeAgents: 0, openPrs: null, redCi: null, needsCommander: 0, attention: true });
  });
});

describe("ageLabel", () => {
  it.each([
    [0.2, "<1h"],
    [1, "1h"],
    [23.9, "23h"],
    [24, "1d"],
    [24 * 9, "9d"],
  ])("%sh old is %s", (h, label) => {
    expect(ageLabel(hoursAgo(h), NOW)).toBe(label);
  });

  it("clamps a future timestamp (clock skew) to <1h", () => {
    expect(ageLabel(hoursAgo(-2), NOW)).toBe("<1h");
  });
});
