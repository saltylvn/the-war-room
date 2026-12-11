import { describe, expect, it, vi } from "vitest";
import { LinearError } from "@/src/adapters/linear/linear-adapter";
import { SettingsAdapter, SettingsError } from "@/src/adapters/linear/settings-adapter";
import type { FactorySettings } from "@/src/domain/settings";
import { loadSetupWith, passphraseMatches, saveSettingsWith } from "./setup";

const NOW = new Date("2026-12-08T18:30:00Z");
const SETTINGS: FactorySettings = { version: 1, mode: "guarded", repos: { "saltylvn/the-war-room": "guarded" }, updatedAt: "2026-12-08T00:00:00Z" };
const WRITE_KEY = "lin_api_write_secret";
const PASS = "correct horse battery staple";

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
    const r = await loadSetupWith(fake({ breacherBuildsOn: builds }), NOW, { passphrase: PASS, log: () => {} });
    expect(r).toEqual({ status: "ok", data: { settings: SETTINGS, canWrite: true, factoryFirst: true, buildsToday: 4 } });
    expect(JSON.stringify(r)).not.toContain(PASS);
    const noPass = await loadSetupWith(fake(), NOW, { passphrase: "", log: () => {} });
    expect(noPass.status === "ok" && noPass.data.canWrite).toBe(false);
    expect(builds).toHaveBeenCalledWith("2026-12-08");
  });

  it("an unreadable doc is unavailable with its reason; an unreadable log only blanks the count", async () => {
    expect(await loadSetupWith(fake({ read: async () => ({ ok: false, reason: "no json block in the settings doc" }) }), NOW, { passphrase: PASS })).toEqual({
      status: "unavailable",
      reason: "no json block in the settings doc (dispatch runs Guarded)",
    });
    const log = vi.fn();
    const r = await loadSetupWith(fake({ breacherBuildsOn: async () => Promise.reject(new LinearError("rate_limit", "x")) }), NOW, { passphrase: PASS, log });
    expect(r.status === "ok" && r.data.buildsToday).toBeNull();
    expect(log).toHaveBeenCalledWith("setup builds unavailable: rate_limit");
  });
});

describe("saveSettingsWith (the server action)", () => {
  const ok = (settings: unknown = { mode: "guarded", repos: {} }) => ({ passphrase: PASS, settings });
  const opts = (log: (l: string) => void = () => {}, passphrase = PASS) => ({ passphrase, log });

  it("returns the saved settings when the passphrase matches", async () => {
    expect(await saveSettingsWith(fake(), ok(), NOW, opts())).toEqual({ ok: true, settings: SETTINGS });
  });

  it("a wrong, missing or malformed passphrase gets a generic error and makes no request", async () => {
    for (const input of [{ passphrase: "wrong", settings: {} }, { settings: {} }, { passphrase: 42, settings: {} }, null]) {
      const fetchFn = vi.fn<typeof fetch>();
      const log = vi.fn();
      const real = () => new SettingsAdapter({ readKey: "r", writeKey: WRITE_KEY, fetch: fetchFn });
      const r = await saveSettingsWith(real, input, NOW, opts(log));
      expect(r).toEqual({ ok: false, error: "Not saved: passphrase not accepted." });
      expect(fetchFn).not.toHaveBeenCalled();
      expect(JSON.stringify([r, log.mock.calls])).not.toContain(PASS);
    }
  });

  it("refuses when SETUP_PASSPHRASE or the write key is unset, before any request", async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const noPass = await saveSettingsWith(() => new SettingsAdapter({ readKey: "r", writeKey: WRITE_KEY, fetch: fetchFn }), { passphrase: "", settings: {} }, NOW, opts(() => {}, ""));
    const noKey = await saveSettingsWith(() => new SettingsAdapter({ readKey: "r", writeKey: "", fetch: fetchFn }), ok(), NOW, opts());
    for (const r of [noPass, noKey]) expect(r).toEqual({ ok: false, error: expect.stringMatching(/read-only/) });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("matches only the exact passphrase (timing-safe over hashes of any length)", () => {
    expect(passphraseMatches(PASS, PASS)).toBe(true);
    expect(passphraseMatches(`${PASS}x`, PASS)).toBe(false);
    expect(passphraseMatches("", "")).toBe(false);
  });

  it("shows a lock error inline and logs only its kind", async () => {
    const log = vi.fn();
    const save = async () => Promise.reject(new SettingsError("locked", "saltylvn/scope cannot be express: locked"));
    expect(await saveSettingsWith(fake({ save }), ok({}), NOW, opts(log))).toEqual({ ok: false, error: "saltylvn/scope cannot be express: locked" });
    expect(log).toHaveBeenCalledWith("settings save failed: locked");
  });

  it("re-checks the locks and the repo list on the server: neither reaches Linear", async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const real = () => new SettingsAdapter({ readKey: "r", writeKey: WRITE_KEY, factoryFirst: true, fetch: fetchFn });
    expect(await saveSettingsWith(real, ok({ mode: "express", repos: { "saltylvn/scope": "express" } }), NOW, opts())).toEqual({ ok: false, error: expect.stringMatching(/saltylvn\/scope cannot be express/) });
    expect(await saveSettingsWith(real, ok({ mode: "guarded", repos: { "x/y": "off" } }), NOW, opts())).toEqual({ ok: false, error: "Unknown repo: x/y" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("a failed audit comment still says the doc was saved; a Linear failure shows its kind, never a secret", async () => {
    const audit = async () => Promise.reject(new SettingsError("audit_failed", "Settings saved, but the audit comment on the Factory project failed."));
    expect(await saveSettingsWith(fake({ save: audit }), ok({}), NOW, opts())).toMatchObject({ ok: false, saved: true });
    const log = vi.fn();
    const save = async () => Promise.reject(new LinearError("auth", `rejected ${WRITE_KEY}`));
    const r = await saveSettingsWith(fake({ save }), ok({}), NOW, opts(log));
    expect(r).toEqual({ ok: false, error: "Not saved: Linear token missing or rejected." });
    expect(JSON.stringify([r, log.mock.calls])).not.toMatch(new RegExp(`${WRITE_KEY}|${PASS}`));
  });
});
