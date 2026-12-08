import { describe, expect, it, vi } from "vitest";
import { LinearError } from "@/src/adapters/linear/linear-adapter";
import { SettingsAdapter, SettingsError } from "@/src/adapters/linear/settings-adapter";
import type { FactorySettings } from "@/src/domain/settings";
import { loadSetupWith, saveSettingsWith } from "./setup";

const NOW = new Date("2026-12-08T18:30:00Z");
const SETTINGS: FactorySettings = { version: 1, mode: "guarded", repos: { "saltylvn/war-room": "guarded" }, updatedAt: "2026-12-08T00:00:00Z" };
const WRITE_KEY = "lin_api_write_secret";

function fake(over: Partial<{ read: SettingsAdapter["read"]; breacherBuildsOn: SettingsAdapter["breacherBuildsOn"]; save: SettingsAdapter["save"] }> = {}) {
  return () => ({
    read: async () => ({ ok: true as const, settings: SETTINGS }),
    breacherBuildsOn: async () => 4,
    save: async () => SETTINGS,
    canWrite: true,
    factoryFirst: true,
    ...over,
  });
}

describe("loadSetupWith", () => {
  it("loads the settings, write access and today's (UTC) Breacher builds", async () => {
    const builds = vi.fn(async () => 4);
    const r = await loadSetupWith(fake({ breacherBuildsOn: builds }), NOW, () => {});
    expect(r).toEqual({ status: "ok", data: { settings: SETTINGS, canWrite: true, factoryFirst: true, buildsToday: 4 } });
    expect(builds).toHaveBeenCalledWith("2026-12-08");
  });

  it("an unreadable doc is unavailable with its reason; an unreadable log only blanks the count", async () => {
    expect(await loadSetupWith(fake({ read: async () => ({ ok: false, reason: "no json block in the settings doc" }) }), NOW)).toEqual({
      status: "unavailable",
      reason: "no json block in the settings doc (dispatch runs Guarded)",
    });
    const log = vi.fn();
    const r = await loadSetupWith(fake({ breacherBuildsOn: async () => Promise.reject(new LinearError("rate_limit", "x")) }), NOW, log);
    expect(r.status === "ok" && r.data.buildsToday).toBeNull();
    expect(log).toHaveBeenCalledWith("setup builds unavailable: rate_limit");
  });
});

describe("saveSettingsWith (the server action)", () => {
  it("returns the saved settings", async () => {
    expect(await saveSettingsWith(fake(), { mode: "guarded", repos: {} }, NOW)).toEqual({ ok: true, settings: SETTINGS });
  });

  it("shows a lock or read-only error inline and logs only its kind", async () => {
    const log = vi.fn();
    const save = async () => Promise.reject(new SettingsError("locked", "saltylvn/scope cannot be express: locked"));
    expect(await saveSettingsWith(fake({ save }), {}, NOW, log)).toEqual({ ok: false, error: "saltylvn/scope cannot be express: locked" });
    expect(log).toHaveBeenCalledWith("settings save failed: locked");
  });

  it("re-checks the locks on the server: a locked setting never reaches Linear", async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const real = () => new SettingsAdapter({ readKey: "r", writeKey: WRITE_KEY, factoryFirst: true, fetch: fetchFn });
    const r = await saveSettingsWith(real, { mode: "express", repos: { "saltylvn/scope": "express" } }, NOW, () => {});
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/saltylvn\/scope cannot be express/) });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("without a write key it is read-only; a Linear failure shows its kind, never the key", async () => {
    const real = () => new SettingsAdapter({ readKey: "r", writeKey: "", fetch: vi.fn<typeof fetch>() });
    expect(await saveSettingsWith(real, { mode: "guarded", repos: {} }, NOW, () => {})).toEqual({ ok: false, error: expect.stringMatching(/read-only/) });
    const log = vi.fn();
    const save = async () => Promise.reject(new LinearError("auth", `rejected ${WRITE_KEY}`));
    const r = await saveSettingsWith(fake({ save }), {}, NOW, log);
    expect(r).toEqual({ ok: false, error: "Not saved: Linear token missing or rejected." });
    expect(JSON.stringify([r, log.mock.calls])).not.toContain(WRITE_KEY);
  });
});
