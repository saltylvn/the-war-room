import { describe, expect, it } from "vitest";
import { LOOP_STAGES } from "./loop";
import { agentColor, stageColor } from "./stage-color";

describe("stageColor", () => {
  it("maps each stage to its Factory color (same meanings as the Factory images)", () => {
    expect(stageColor("plan")).toBe("yellow");
    expect(stageColor("green_light")).toBe("yellow");
    expect(stageColor("build")).toBe("blue");
    expect(stageColor("review")).toBe("neutral");
    expect(stageColor("decide")).toBe("red");
    expect(stageColor("done")).toBe("green");
  });

  it.each(LOOP_STAGES)("gives %s a color (a new stage without one fails here)", (stage) => {
    expect(["yellow", "blue", "red", "green", "neutral"]).toContain(stageColor(stage));
  });
});

describe("agentColor", () => {
  it("gives each agent the color of the stage it works in", () => {
    expect(agentColor("Planner")).toBe("yellow");
    expect(agentColor("Recon")).toBe("yellow");
    expect(agentColor("Breacher")).toBe("blue");
    expect(agentColor("Sentinel")).toBe("neutral");
    expect(agentColor("Overwatch")).toBe("neutral");
  });

  it("is neutral for a name it doesn't know (agent names come from Linear text)", () => {
    expect(agentColor("Someone")).toBe("neutral");
  });
});
