import { describe, expect, it } from "vitest";
import { FACTORY_CONFIG_FILES } from "@/src/adapters/github/__fixtures__/factory-config";
import { capsToday, parseEnv, parseFactoryConfig, parseRiskyPaths, policyState, rails, STAGE_POLICY, type FactoryConfig } from "./guardrails";

const DURING = new Date("2026-12-11T12:00:00Z");
const AFTER = new Date("2026-12-18T12:00:00Z");
const ok = (now = AFTER, files = FACTORY_CONFIG_FILES): FactoryConfig => {
  const r = parseFactoryConfig(files, now);
  if (!r.ok) throw new Error(r.reason);
  return r.config;
};

describe("parseEnv", () => {
  it("reads KEY=value lines and skips comments and junk", () => {
    const env = parseEnv("# c\nA=1\n\nlower=x\nB_2= two \nnot a line\n");
    expect([...env]).toEqual([["A", "1"], ["B_2", "two"]]);
  });
});

describe("parseRiskyPaths", () => {
  it("counts globs per #@ category, in file order", () => {
    expect(parseRiskyPaths("# head\nignored\n#@ list\na\n# note\n\n#@ ci\nb\nc\n")).toEqual([
      { category: "list", globs: 1 },
      { category: "ci", globs: 2 },
    ]);
  });
});

describe("parseFactoryConfig on the recorded Factory files", () => {
  it("reads the merge gate off, identity legacy, the stages and the risky categories", () => {
    const c = ok();
    expect(c.mergeGateEnabled).toBe(false);
    expect(c.identityMode).toBe("legacy");
    expect(c.normalCaps).toEqual({ dailyBreacher: 6, dailyActions: 20, runBreacher: 2, runActions: 5 });
    expect(c.stages.build).toEqual({ agent: "breacher", model: "sonnet", timeLimitMin: 60 });
    expect(c.risky.map((r) => r.category)).toEqual(["list", "rails", "ci", "deps", "secrets", "auth", "migrations"]);
  });

  it("uses the sprint caps only on or before SPRINT_UNTIL", () => {
    expect(capsToday(ok(DURING))).toEqual({ caps: { dailyBreacher: 20, dailyActions: 60, runBreacher: 4, runActions: 8 }, sprint: true });
    expect(capsToday(ok(new Date("2026-12-14T23:59:00Z"))).sprint).toBe(true);
    expect(capsToday(ok(AFTER))).toEqual({ caps: ok().normalCaps, sprint: false });
  });

  it("fails closed: the gate is on only for exactly 1, identity strict for anything but legacy", () => {
    const files = { ...FACTORY_CONFIG_FILES, dispatchEnv: "MERGE_GATE_ENABLED=true\nIDENTITY_MODE=Legacy\n" };
    expect(ok(AFTER, files)).toMatchObject({ mergeGateEnabled: false, identityMode: "strict" });
    expect(ok(AFTER, { ...files, dispatchEnv: "MERGE_GATE_ENABLED=1\n" }).mergeGateEnabled).toBe(true);
  });

  it("rejects bad JSON, missing caps and bad stages instead of guessing", () => {
    const bad = (factoryJson: string) => parseFactoryConfig({ ...FACTORY_CONFIG_FILES, factoryJson }, AFTER);
    expect(bad("{")).toEqual({ ok: false, reason: "ops/factory.json is not valid JSON" });
    expect(bad('{"stages":{}}')).toMatchObject({ ok: false });
    expect(bad('{"caps":{"normal":{"dailyBreacher":6,"dailyActions":20,"runBreacher":2,"runActions":5}},"stages":{"build":{"agent":"Bad Name","model":"x","timeLimitMin":1}}}')).toMatchObject({ ok: false });
  });
});

describe("policy per stage", () => {
  it("names a script under the queue repo for every loop stage", () => {
    for (const p of Object.values(STAGE_POLICY)) expect(p.path.endsWith(p.script)).toBe(true);
  });
  it("only the merge gate has a switch", () => {
    expect(policyState("build", null)).toBe("live");
    expect(policyState("decide", null)).toBeNull();
    expect(policyState("decide", ok())).toBe("off");
    expect(policyState("decide", { ...ok(), mergeGateEnabled: true })).toBe("live");
  });
});

describe("rails", () => {
  it("lists eight rails with states taken from the files", () => {
    const r = rails({ config: ok(), killSwitchOn: false, mode: "guarded", buildsToday: 1 });
    expect(r.map((x) => x.id)).toEqual(["kill-switch", "caps", "mode", "merge-gate", "risky-paths", "tool-guard", "review-rounds", "identity"]);
    const by = Object.fromEntries(r.map((x) => [x.id, x]));
    expect(by["merge-gate"]).toMatchObject({ state: "off", now: "off: every merge is yours" });
    expect(by.identity!.state).toBe("report-only");
    expect(by.caps!.now).toBe("1 / 6 builds today · 2 per run");
    expect(by["kill-switch"]).toMatchObject({ state: "live", now: "armed, not thrown: agents may run" });
  });
  it("says unknown, never a guess, when a source is missing", () => {
    const r = rails({ config: null, killSwitchOn: null, mode: null, buildsToday: null });
    for (const id of ["kill-switch", "caps", "mode", "merge-gate", "risky-paths", "identity"]) expect(r.find((x) => x.id === id)!.state).toBeNull();
  });
});

it("counts risky globs in plain English", () => {
  const r = rails({ config: ok(), killSwitchOn: null, mode: null, buildsToday: null }).find((x) => x.id === "risky-paths")!;
  expect(r.now).toMatch(/^\d+ globs in 7 categories: list, rails/);
});
