import { afterEach, describe, expect, it, vi } from "vitest";
import { fixturesEnabled } from "@/src/data/fixture-sources";
import { fixtureFlags } from "./env";

describe("fixtureFlags", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("passes the fixture flags through, so fixture mode never turns on in Vercel", () => {
    vi.stubEnv("WAR_ROOM_FIXTURES", "1");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("WAR_ROOM_DEMO", "");
    vi.stubEnv("GITHUB_TOKEN", "");
    expect(fixtureFlags()).toEqual({ WAR_ROOM_FIXTURES: "1", WAR_ROOM_DEMO: "", VERCEL: "", GITHUB_TOKEN_SET: undefined });
    expect(fixturesEnabled(fixtureFlags())).toBe(true);
    vi.stubEnv("VERCEL", "1");
    expect(fixturesEnabled(fixtureFlags())).toBe(false);
  });

  it("reports whether a GitHub token is set, never its value", () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_not-a-real-token");
    const flags = fixtureFlags();
    expect(flags.GITHUB_TOKEN_SET).toBe("1");
    expect(JSON.stringify(flags)).not.toContain("not-a-real-token");
  });
});
