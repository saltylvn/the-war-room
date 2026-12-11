import { describe, expect, it } from "vitest";
import { PROJECTS, repoOf } from "./projects";
import { WATCHED_REPOS } from "./repos";

describe("PROJECTS", () => {
  it("lists each project and each repo once", () => {
    const names = PROJECTS.map((p) => p.project);
    const repos = PROJECTS.map((p) => p.repo);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(repos).size).toBe(repos.length);
  });

  it("has a row for every repo the War Room watches, and no others", () => {
    expect(PROJECTS.map((p) => p.repo).sort()).toEqual([...WATCHED_REPOS].sort());
  });

  it("mirrors the registry names where they differ from the repo", () => {
    expect(repoOf("Factory")).toBe("saltylvn/the-factory");
    expect(repoOf("atlas")).toBe("saltylvn/atlas-optim");
    expect(repoOf("War Room")).toBe("saltylvn/the-war-room");
  });

  it("returns null for unknown or missing projects", () => {
    expect(repoOf("Nope")).toBeNull();
    expect(repoOf(null)).toBeNull();
    expect(repoOf("toString")).toBeNull();
  });
});
