import { describe, expect, it } from "vitest";
import { newlyHeld, resumeSetting, setRepo, setupGroups } from "./setup";

const ON = { factoryFirst: true };

describe("setupGroups", () => {
  it("lists listed and watched repos in two groups, unlisted as guarded, with their locks", () => {
    const g = setupGroups({ "saltylvn/the-factory": "express", "saltylvn/scope": "off" }, ["saltylvn/the-war-room", "saltylvn/the-factory"], ON);
    expect(g.active.map((r) => [r.repo, r.setting])).toEqual([["saltylvn/the-factory", "express"], ["saltylvn/the-war-room", "guarded"]]);
    expect(g.held.map((r) => r.repo)).toEqual(["saltylvn/scope"]);
    expect(g.held[0]?.lock.reason).toMatch(/Factory-first/);
  });
});

describe("hold and resume", () => {
  const saved = { mode: "guarded" as const, repos: { "saltylvn/the-war-room": "express" as const, "saltylvn/scope": "off" as const } };

  it("holding remembers the previous setting; resume restores it", () => {
    const held = setRepo(saved, {}, "saltylvn/the-war-room", "off");
    expect(held.draft.repos["saltylvn/the-war-room"]).toBe("off");
    expect(newlyHeld(saved, held.draft)).toEqual(["saltylvn/the-war-room"]);
    expect(resumeSetting("saltylvn/the-war-room", held.previous, ON)).toBe("express");
  });

  it("re-holding keeps the remembered setting, and a held repo with none resumes guarded", () => {
    const once = setRepo(saved, {}, "saltylvn/the-war-room", "off");
    const twice = setRepo(once.draft, once.previous, "saltylvn/the-war-room", "off");
    expect(twice.previous).toEqual({ "saltylvn/the-war-room": "express" });
    expect(resumeSetting("saltylvn/scope", {}, ON)).toBe("guarded");
  });

  it("resume falls back to guarded when the locks forbid the previous setting", () => {
    expect(resumeSetting("saltylvn/scope", { "saltylvn/scope": "express" }, ON)).toBe("guarded");
    expect(resumeSetting("saltylvn/scope", { "saltylvn/scope": "express" }, { factoryFirst: false })).toBe("express");
  });

  it("a repo already on hold needs no new confirmation", () => {
    expect(newlyHeld(saved, saved)).toEqual([]);
  });
});
