import { describe, expect, it } from "vitest";
import {
  type FactorySettings,
  auditComment,
  breacherBuildsOn,
  heldRepos,
  lockViolations,
  modeCap,
  parseSettingsDoc,
  replaceSettingsBlock,
  repoLock,
  settingsInput,
} from "./settings";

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

describe("replaceSettingsBlock", () => {
  it("swaps only the json block and keeps the prose", () => {
    const next: FactorySettings = { ...BLOCK, mode: "express" };
    const out = replaceSettingsBlock(doc("{ broken"), next);
    expect(out).toBe(doc(JSON.stringify(next, null, 2)));
    expect(parseSettingsDoc(out)).toEqual({ ok: true, settings: next });
  });

  it("refuses when the doc doesn't have exactly one closed block", () => {
    expect(() => replaceSettingsBlock("prose", BLOCK)).toThrow(/no json block/);
    expect(() => replaceSettingsBlock(`${doc("{}")}${doc("{}")}`, BLOCK)).toThrow(/more than one/);
    expect(() => replaceSettingsBlock("```json\n{}", BLOCK)).toThrow(/not closed/);
  });
});

describe("locks", () => {
  it("the factory repo can never be prototype", () => {
    for (const factoryFirst of [true, false]) {
      const lock = repoLock("saltylvn/the-factory", { factoryFirst });
      expect(lock.allowed).toEqual(["guarded", "express", "off"]);
      expect(lock.reason).toMatch(/never be prototype/);
    }
  });

  it("product repos are locked to guarded or off while Factory-first is on", () => {
    expect(repoLock("saltylvn/frisco", { factoryFirst: true })).toEqual({
      allowed: ["guarded", "off"],
      reason: "Product repos are locked while Factory-first is on.",
    });
    expect(repoLock("saltylvn/frisco", { factoryFirst: false }).reason).toBeNull();
  });

  it("war-room is never locked", () => {
    expect(repoLock("saltylvn/the-war-room", { factoryFirst: true })).toEqual({
      allowed: ["guarded", "express", "prototype", "off"],
      reason: null,
    });
  });

  it("lists every repo setting a lock forbids", () => {
    const repos = { "saltylvn/the-factory": "prototype", "saltylvn/mesa": "express", "saltylvn/the-war-room": "prototype" } as const;
    expect(lockViolations(repos, { factoryFirst: true })).toEqual([
      "saltylvn/the-factory cannot be prototype: The factory repo can never be prototype.",
      "saltylvn/mesa cannot be express: Product repos are locked while Factory-first is on.",
    ]);
    expect(lockViolations({ "saltylvn/mesa": "express" }, { factoryFirst: false })).toEqual([]);
  });
});

describe("settingsInput", () => {
  it("accepts a mode and repos only", () => {
    expect(settingsInput.safeParse({ mode: "express", repos: { "saltylvn/the-war-room": "express" } }).success).toBe(true);
    expect(settingsInput.safeParse({ mode: "express", repos: {}, version: 2 }).success).toBe(false);
    expect(settingsInput.safeParse({ mode: "fast", repos: {} }).success).toBe(false);
  });
});

describe("auditComment", () => {
  it("names the mode and every repo, sorted", () => {
    expect(auditComment({ mode: "express", repos: { "saltylvn/the-war-room": "express", "saltylvn/the-factory": "guarded" } })).toBe(
      "[Commander] Mode → express; repos: saltylvn/the-factory=guarded, saltylvn/the-war-room=express",
    );
    expect(auditComment({ mode: "guarded", repos: {} })).toBe("[Commander] Mode → guarded; repos: none");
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
