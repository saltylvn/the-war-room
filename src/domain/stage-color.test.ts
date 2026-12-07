import { describe, expect, it } from "vitest";
import { AGENT_COLORS, agentColor } from "./stage-color";

describe("agentColor", () => {
  it("gives each agent its own colour (design doc table, Commander-approved)", () => {
    expect(agentColor("Commander")).toBe("green");
    expect(agentColor("Overwatch")).toBe("ink");
    expect(agentColor("Planner")).toBe("yellow");
    expect(agentColor("Recon")).toBe("purple");
    expect(agentColor("Breacher")).toBe("blue");
    expect(agentColor("Sentinel")).toBe("red");
    expect(agentColor("Operators")).toBe("pink");
  });

  it("Teams take the tint of the agent leading them", () => {
    expect(agentColor("Teams", "Breacher")).toBe("blue-tint");
    expect(agentColor("Teams", "Sentinel")).toBe("red-tint");
    expect(agentColor("Teams", "Planner")).toBe("neutral");
    expect(agentColor("Teams")).toBe("neutral");
  });

  it("every colour names exactly one agent", () => {
    const colors = Object.values(AGENT_COLORS);
    expect(new Set(colors).size).toBe(colors.length);
  });

  it("is neutral for a name it doesn't know (agent names come from Linear text)", () => {
    expect(agentColor("Someone")).toBe("neutral");
    expect(agentColor("__proto__")).toBe("neutral");
  });
});
