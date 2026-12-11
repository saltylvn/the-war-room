import { describe, expect, it } from "vitest";
import { settingsGroups } from "./settings-view";

describe("settingsGroups", () => {
  it("lists listed and watched repos in two groups, sorted; a repo the file does not list reads as guarded", () => {
    const g = settingsGroups({ "saltylvn/the-factory": "express", "saltylvn/scope": "off" }, ["saltylvn/the-war-room", "saltylvn/the-factory"]);
    expect(g.active).toEqual([
      { repo: "saltylvn/the-factory", setting: "express" },
      { repo: "saltylvn/the-war-room", setting: "guarded" },
    ]);
    expect(g.held).toEqual([{ repo: "saltylvn/scope", setting: "off" }]);
  });

  it("puts every repo set to off on hold, and nothing else", () => {
    const g = settingsGroups({ "saltylvn/a": "off", "saltylvn/b": "prototype", "saltylvn/c": "off" }, []);
    expect(g.held.map((r) => r.repo)).toEqual(["saltylvn/a", "saltylvn/c"]);
    expect(g.active.map((r) => [r.repo, r.setting])).toEqual([["saltylvn/b", "prototype"]]);
  });

  it("is empty when there is nothing to list", () => {
    expect(settingsGroups({}, [])).toEqual({ active: [], held: [] });
  });
});
