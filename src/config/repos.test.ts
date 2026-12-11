import { describe, expect, it } from "vitest";
import { WATCHED_REPOS } from "./repos";

describe("WATCHED_REPOS", () => {
  it("lists owner/repo names only, once each", () => {
    for (const repo of WATCHED_REPOS) expect(repo).toMatch(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/);
    expect(new Set(WATCHED_REPOS).size).toBe(WATCHED_REPOS.length);
  });

  it("includes the Factory and the War Room itself", () => {
    expect(WATCHED_REPOS).toContain("saltylvn/the-factory");
    expect(WATCHED_REPOS).toContain("saltylvn/the-war-room");
  });
});
