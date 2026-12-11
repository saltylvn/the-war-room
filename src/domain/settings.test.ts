import { describe, expect, it } from "vitest";
import { type FactorySettings, breacherBuildsOn, heldRepos, modeCap, parseSettingsDoc } from "./settings";

const BLOCK: FactorySettings = { version: 1, mode: "guarded", repos: { "saltylvn/the-factory": "guarded" }, updatedAt: "2026-12-08T00:00:00Z" };
const doc = (json: string) => `Intro prose.\n\n\`\`\`json\n${json}\n\`\`\`\n\nOutro.`;

describe("parseSettingsDoc (format: playbook/patterns/modes.md)", () => {
  it("reads the one json block", () => {
    expect(parseSettingsDoc(doc(JSON.stringify(BLOCK)))).toEqual({ ok: true, settings: BLOCK });
  });

  it.each([
    ["no block", "just prose"],
    ["two blocks", `${doc(JSON.stringify(BLOCK))}\n${doc(JSON.stringify(BLOCK))}`],
    ["an unclosed block", "```json\n{}\n"],
    ["bad JSON", doc("{ nope")],
    ["version 2", doc(JSON.stringify({ ...BLOCK, version: 2 }))],
    ["an unknown mode", doc(JSON.stringify({ ...BLOCK, mode: "turbo" }))],
    ["an unknown repo setting", doc(JSON.stringify({ ...BLOCK, repos: { "saltylvn/the-factory": "on" } }))],
    ["a repo name that isn't owner/repo", doc(JSON.stringify({ ...BLOCK, repos: { factory: "guarded" } }))],
    ["a non-ISO updatedAt", doc(JSON.stringify({ ...BLOCK, updatedAt: "yesterday" }))],
  ])("fails closed on %s", (_, markdown) => {
    const result = parseSettingsDoc(markdown);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).not.toBe("");
  });
  it("never echoes doc text in the reason", () => {
    const result = parseSettingsDoc(doc(JSON.stringify({ ...BLOCK, mode: "secret-value" })));
    expect(JSON.stringify(result)).not.toContain("secret-value");
  });
});

describe("heldRepos", () => {
  it("lists repos set to off, sorted", () => {
    const settings: FactorySettings = {
      ...BLOCK,
      repos: { "saltylvn/the-factory": "guarded", "saltylvn/scope": "off", "saltylvn/benchmark": "off" },
    };
    expect(heldRepos(settings)).toEqual(["saltylvn/benchmark", "saltylvn/scope"]);
  });

  it("is empty when nothing is on hold", () => {
    expect(heldRepos(BLOCK)).toEqual([]);
  });
});

describe("modeCap", () => {
  it("is 6 in Guarded and 10 in Express", () => {
    expect(modeCap("guarded")).toBe(6);
    expect(modeCap("express")).toBe(10);
  });
});

describe("breacherBuildsOn", () => {
  const run = (ts: string, items: string) => `[Overwatch] Dispatch run ${ts}\tactions=1\tdeferred=0\t${items}`;

  it("counts Breacher items in that day's dispatch runs, like budget.sh", () => {
    const bodies = [
      run("2026-12-08T09:52:16-0700", "OPS-94:sentinel:review:ok,OPS-42:breacher:fix:ok"),
      run("2026-12-08T10:00:00-0700", "OPS-1:breacher:build:ok:dur=60:tok=-:fix=0:round=-,OPS-2:breacher:build:fail"),
      "[Overwatch] Dispatch run 2026-12-08T11:00:00-0700  actions=0  deferred=3  -",
      run("2026-12-07T23:59:59-0700", "OPS-3:breacher:build:ok"),
      "[Breacher] OPS-4:breacher:build:ok 2026-12-08T10:00:00-0700",
    ];
    expect(breacherBuildsOn("2026-12-08", bodies)).toBe(3);
    expect(breacherBuildsOn("2026-12-07", bodies)).toBe(1);
  });
});
