import { describe, expect, it } from "vitest";
import { heldRepos, parseFactorySettings } from "./factory-settings";

const block = (json: string) => `Intro prose.\n\n\`\`\`json\n${json}\n\`\`\`\n\nChanging a value is a Commander decision.`;
const SEED = JSON.stringify({
  version: 1,
  mode: "guarded",
  repos: { "saltylvn/factory": "guarded", "saltylvn/benchmark": "off", "saltylvn/scope": "off" },
  updatedAt: "2026-12-08T18:22:00Z",
});

describe("parseFactorySettings (modes.md format)", () => {
  it("reads the one json block", () => {
    const r = parseFactorySettings(block(SEED));
    expect(r).toEqual({
      ok: true,
      settings: {
        version: 1,
        mode: "guarded",
        repos: { "saltylvn/factory": "guarded", "saltylvn/benchmark": "off", "saltylvn/scope": "off" },
        updatedAt: "2026-12-08T18:22:00Z",
      },
    });
  });

  it.each([
    ["no json block", "just prose", "no json block"],
    ["two json blocks", `${block(SEED)}\n${block(SEED)}`, "more than one json block"],
    ["an unclosed block", "```json\n{}", "unclosed json block"],
    ["bad JSON", block("{ nope"), "bad JSON"],
  ])("fails on %s", (_, md, reason) => {
    expect(parseFactorySettings(md)).toEqual({ ok: false, reason });
  });

  it.each([
    ["version 2", { version: 2 }],
    ["an unknown mode", { mode: "turbo" }],
    ["an unknown repo setting", { repos: { "saltylvn/scope": "paused" } }],
    ["a repo name that isn't owner/repo", { repos: { scope: "off" } }],
    ["a non-ISO updatedAt", { updatedAt: "yesterday" }],
    ["a missing updatedAt", { updatedAt: undefined }],
  ])("rejects %s against the schema", (_, patch) => {
    const r = parseFactorySettings(block(JSON.stringify({ ...JSON.parse(SEED), ...patch })));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/^invalid settings at /);
  });

  it("never echoes doc text in the reason", () => {
    const r = parseFactorySettings(block(JSON.stringify({ ...JSON.parse(SEED), mode: "secret-value" })));
    expect(JSON.stringify(r)).not.toContain("secret-value");
  });
});

describe("heldRepos", () => {
  it("lists repos set to off, sorted", () => {
    const r = parseFactorySettings(block(SEED));
    if (!r.ok) throw new Error(r.reason);
    expect(heldRepos(r.settings)).toEqual(["saltylvn/benchmark", "saltylvn/scope"]);
  });
});
