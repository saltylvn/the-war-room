import { afterEach, describe, expect, it, vi } from "vitest";
import { fixturesEnabled } from "@/src/data/fixture-sources";
import { fixtureFlags, setupPassphrase } from "./env";

describe("fixtureFlags", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("passes the fixture flags through, so fixture mode never turns on in Vercel", () => {
    vi.stubEnv("WAR_ROOM_FIXTURES", "1");
    vi.stubEnv("VERCEL", "");
    expect(fixtureFlags()).toEqual({ WAR_ROOM_FIXTURES: "1", VERCEL: "" });
    expect(fixturesEnabled(fixtureFlags())).toBe(true);
    vi.stubEnv("VERCEL", "1");
    expect(fixturesEnabled(fixtureFlags())).toBe(false);
  });
});

describe("setupPassphrase", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads SETUP_PASSPHRASE; unset is empty (read-only)", () => {
    vi.stubEnv("SETUP_PASSPHRASE", "s3cret");
    expect(setupPassphrase()).toBe("s3cret");
    vi.stubEnv("SETUP_PASSPHRASE", undefined);
    expect(setupPassphrase()).toBe("");
  });
});
