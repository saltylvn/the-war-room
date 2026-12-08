import { describe, expect, it } from "vitest";
import { AGENT_CARDS, agentStatus, liveLine, type AgentActivity } from "./agents";
import { BACKLOG, comment, DONE, hoursAgo, IN_PROGRESS, IN_REVIEW, mission, NEEDS_COMMANDER, NOW, TODO } from "./__fixtures__/builders";

const breacher = (id: string, state: [string, string], updatedAt = hoursAgo(1)) => mission(id, state, { agent: "Breacher", updatedAt });
const activityOf = (callSign: string, ms: ReturnType<typeof mission>[]) =>
  agentStatus(ms, [], NOW).agents.find((a) => a.callSign === callSign)!.activity;

describe("agentStatus: activity per call sign", () => {
  it.each<[string, ReturnType<typeof mission>[], AgentActivity]>([
    ["idle with no missions", [], { kind: "idle" }],
    ["on mission when In Progress", [breacher("SLTY-24", IN_PROGRESS)], { kind: "on_mission", missions: ["SLTY-24"] }],
    [
      "on mission beats reviewing, newest first",
      [breacher("SLTY-1", IN_REVIEW), breacher("SLTY-2", IN_PROGRESS, hoursAgo(3)), breacher("SLTY-3", IN_PROGRESS, hoursAgo(2))],
      { kind: "on_mission", missions: ["SLTY-3", "SLTY-2"] },
    ],
    ["reviewing when only In Review", [breacher("SLTY-5", IN_REVIEW)], { kind: "reviewing", missions: ["SLTY-5"] }],
    ["Needs Commander is not active work", [breacher("SLTY-6", NEEDS_COMMANDER)], { kind: "idle" }],
    ["recent Backlog mission is planned", [breacher("SLTY-7", BACKLOG, hoursAgo(23))], { kind: "planned", missions: ["SLTY-7"] }],
    ["recent Todo mission is planned", [breacher("SLTY-8", TODO, hoursAgo(1))], { kind: "planned", missions: ["SLTY-8"] }],
    ["old Backlog mission is idle", [breacher("SLTY-9", BACKLOG, hoursAgo(25))], { kind: "idle" }],
    ["Done missions are idle", [breacher("SLTY-10", DONE)], { kind: "idle" }],
    ["other agents' missions don't count", [mission("SLTY-11", IN_PROGRESS, { agent: "Planner" })], { kind: "idle" }],
  ])("%s", (_, missions, expected) => {
    expect(activityOf("Breacher", missions)).toEqual(expected);
  });

  it("lists all five call signs in order", () => {
    expect(agentStatus([], [], NOW).agents.map((a) => a.callSign)).toEqual(["Overwatch", "Planner", "Breacher", "Sentinel", "Recon"]);
  });
});

describe("agentStatus: last seen from signed comments", () => {
  it("takes the newest comment signed with the call sign, ignoring unsigned and other signs", () => {
    const activity = [
      comment("[Breacher] On mission.", hoursAgo(5)),
      comment("[Breacher] PR ready.", hoursAgo(2)),
      comment("Breacher looks good", hoursAgo(1)),
      comment("[Planner] Planned.", hoursAgo(1)),
    ];
    const agents = agentStatus([], activity, NOW).agents;
    expect(agents.find((a) => a.callSign === "Breacher")!.lastSeen).toBe(hoursAgo(2));
    expect(agents.find((a) => a.callSign === "Planner")!.lastSeen).toBe(hoursAgo(1));
    expect(agents.find((a) => a.callSign === "Recon")!.lastSeen).toBeNull();
  });
});

describe("agentStatus: Commander queue and stand-down", () => {
  it("queues human Todo missions and Needs Commander, newest first", () => {
    const ms = [
      mission("SLTY-18", TODO, { labels: ["human"], updatedAt: hoursAgo(3) }),
      mission("SLTY-19", BACKLOG, { labels: ["human"] }),
      mission("SLTY-20", TODO, { labels: ["agent-ok"] }),
      mission("SLTY-21", NEEDS_COMMANDER, { agent: "Breacher", updatedAt: hoursAgo(1) }),
    ];
    const roster = agentStatus(ms, [], NOW);
    expect(roster.commanderQueue.map((m) => m.id)).toEqual(["SLTY-21", "SLTY-18"]);
  });
});

describe("liveLine", () => {
  const repo = (id: string) => (id === "OPS-56" || id === "OPS-5" ? "war-room" : null);
  it.each<[AgentActivity, string]>([
    [{ kind: "idle" }, "idle"],
    [{ kind: "on_mission", missions: ["OPS-56"] }, "on OPS-56 · war-room"],
    [{ kind: "on_mission", missions: ["OPS-56", "OPS-57"] }, "on OPS-56 · war-room +1"],
    [{ kind: "on_mission", missions: ["OPS-9"] }, "on OPS-9"],
    [{ kind: "reviewing", missions: ["OPS-5"] }, "reviewing OPS-5 · war-room"],
    [{ kind: "planned", missions: ["OPS-76", "OPS-1", "OPS-2", "OPS-3"] }, "planned OPS-76 +3"],
  ])("%j → %s", (activity, label) => {
    expect(liveLine(activity, repo)).toBe(label);
  });
});

describe("AGENT_CARDS", () => {
  it("lists the eight agents in floor order, each with role, description and boundary", () => {
    expect(AGENT_CARDS.map((c) => c.agent)).toEqual(["Commander", "Overwatch", "Planner", "Recon", "Breacher", "Teams", "Sentinel", "Operators"]);
    expect(AGENT_CARDS.map((c) => c.role)).toEqual([
      "Me · the human", "Chief of staff", "Architect", "Scout", "Builder", "Subagents · Alpha, Bravo", "Inspector", "Product agents",
    ]);
    expect(AGENT_CARDS.map((c) => c.boundary)).toEqual([
      "Approves and merges", "Never writes code or merges", "Never starts work on its own", "Never installs anything",
      "Never touches main", "Gone when the task ends", "Never edits what it reviews", "Only use their app's tools",
    ]);
    for (const c of AGENT_CARDS) expect(c.description.length).toBeGreaterThan(10);
  });

  it("tracks the five call signs live; Commander has the queue; Teams and Operators are not tracked", () => {
    expect(AGENT_CARDS.map((c) => c.live)).toEqual(["queue", "Overwatch", "Planner", "Recon", "Breacher", null, "Sentinel", null]);
  });
});

describe("LOOP_AGENTS", () => {
  it("names the Commander in Plan, Approve and Merge, and Teams under Breacher and Sentinel", async () => {
    const { LOOP_AGENTS } = await import("./agents");
    const who = (s: keyof typeof LOOP_AGENTS) => LOOP_AGENTS[s].map((a) => a.agent);
    expect(who("plan")).toEqual(["Commander", "Planner", "Recon"]);
    expect(who("green_light")).toEqual(["Commander"]);
    expect(who("decide")).toEqual(["Commander"]);
    expect(LOOP_AGENTS.build[0]!.teams).toBe("parallel subtask");
    expect(LOOP_AGENTS.review[0]!.teams).toBe("parallel review check");
    for (const s of Object.values(LOOP_AGENTS)) for (const a of s) expect(a.role.length).toBeGreaterThan(0);
  });
});
