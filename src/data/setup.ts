// The Setup panel's data: loading the view, and the one write (through SettingsAdapter only).
// Errors become short inline messages; logs carry the error kind only, never a key or a message body.
import "server-only";
import { LinearError } from "@/src/adapters/linear/linear-adapter";
import { SettingsAdapter, SettingsError } from "@/src/adapters/linear/settings-adapter";
import { fixtureFlags } from "@/src/config/env";
import type { SaveResult, SetupView } from "@/src/domain/setup";
import settingsFixture from "@/src/adapters/linear/__fixtures__/settings.json";
import { fixturesEnabled } from "./fixture-sources";
import { reasonOf, type Source } from "./load-dashboard";

type Settings = Pick<SettingsAdapter, "read" | "breacherBuildsOn" | "save" | "canWrite" | "factoryFirst">;
const defaultLog = (l: string) => console.error(`[war-room] ${l}`);
const kindOf = (e: unknown) => (e instanceof SettingsError || e instanceof LinearError ? e.kind : "unexpected");

export async function loadSetupWith(adapter: () => Settings, now: Date, log = defaultLog): Promise<Source<SetupView>> {
  try {
    const a = adapter();
    const parsed = await a.read();
    if (!parsed.ok) return { status: "unavailable", reason: `${parsed.reason} (dispatch runs Guarded)` };
    const buildsToday = await a.breacherBuildsOn(now.toISOString().slice(0, 10)).catch((e: unknown) => {
      log(`setup builds unavailable: ${kindOf(e)}`);
      return null;
    });
    return { status: "ok", data: { settings: parsed.settings, canWrite: a.canWrite, factoryFirst: a.factoryFirst, buildsToday } };
  } catch (e) {
    log(`setup unavailable: ${kindOf(e)}`);
    return { status: "unavailable", reason: reasonOf(e) };
  }
}

/** Validates (Zod), re-checks the locks and writes, all inside SettingsAdapter.save. Never throws. */
export async function saveSettingsWith(adapter: () => Settings, input: unknown, now: Date, log = defaultLog): Promise<SaveResult> {
  try {
    return { ok: true, settings: await adapter().save(input, now) };
  } catch (e) {
    log(`settings save failed: ${kindOf(e)}`);
    // SettingsError messages are written for the panel; anything else shows its kind only.
    return { ok: false, error: e instanceof SettingsError ? e.message : `Not saved: Linear ${reasonOf(e)}.` };
  }
}

/** Fixture mode: the real adapter over the settings fixture, no runs and no write key (read-only). */
const fixtureAdapter = () =>
  new SettingsAdapter({
    readKey: "fixture",
    writeKey: "",
    fetch: async (_url, init) => {
      const runs = String(init?.body).includes("DispatchRuns");
      return Response.json(runs ? { data: { issue: { comments: { nodes: [] } } } } : settingsFixture);
    },
  });

const adapter = (): Settings => (fixturesEnabled(fixtureFlags()) ? fixtureAdapter() : new SettingsAdapter());
export const loadSetup = (now = new Date()) => loadSetupWith(adapter, now);
export const saveSettings = (input: unknown) => saveSettingsWith(adapter, input, new Date());
