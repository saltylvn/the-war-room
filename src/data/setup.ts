// The Setup panel's data: loading the view, and the one write (through SettingsAdapter only).
// Errors become short inline messages; logs carry the error kind only, never a key or a message body.
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { LinearError } from "@/src/adapters/linear/linear-adapter";
import { SettingsAdapter, SettingsError } from "@/src/adapters/linear/settings-adapter";
import { fixtureFlags, setupPassphrase } from "@/src/config/env";
import type { SaveResult, SetupView } from "@/src/domain/setup";
import settingsFixture from "@/src/adapters/linear/__fixtures__/settings.json";
import { fixturesEnabled } from "./fixture-sources";
import { reasonOf, type Source } from "./load-dashboard";

type Settings = Pick<SettingsAdapter, "read" | "breacherBuildsOn" | "save" | "canWrite" | "factoryFirst">;
const defaultLog = (l: string) => console.error(`[war-room] ${l}`);
const kindOf = (e: unknown) => (e instanceof SettingsError || e instanceof LinearError ? e.kind : "unexpected");

interface Gate {
  /** SETUP_PASSPHRASE; empty means writes are off. */
  passphrase: string;
  log?: (line: string) => void;
}

const READ_ONLY = "Setup is read-only: LINEAR_SETTINGS_KEY or SETUP_PASSPHRASE is not set.";
const REFUSED = "Not saved: passphrase not accepted.";
/** What the panel sends: the passphrase and the settings (the settings are validated by SettingsAdapter.save). */
const actionInput = z.strictObject({ passphrase: z.string().max(512), settings: z.unknown() });

/** Timing-safe: both sides are hashed to the same length first. An empty expected passphrase never matches. */
export function passphraseMatches(given: string, expected: string): boolean {
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return expected !== "" && timingSafeEqual(hash(given), hash(expected));
}

export async function loadSetupWith(adapter: () => Settings, now: Date, { passphrase, log = defaultLog }: Gate): Promise<Source<SetupView>> {
  try {
    const a = adapter();
    const parsed = await a.read();
    if (!parsed.ok) return { status: "unavailable", reason: `${parsed.reason} (dispatch runs Guarded)` };
    const buildsToday = await a.breacherBuildsOn(now.toISOString().slice(0, 10)).catch((e: unknown) => {
      log(`setup builds unavailable: ${kindOf(e)}`);
      return null;
    });
    return { status: "ok", data: { settings: parsed.settings, canWrite: a.canWrite && passphrase !== "", factoryFirst: a.factoryFirst, buildsToday } };
  } catch (e) {
    log(`setup unavailable: ${kindOf(e)}`);
    return { status: "unavailable", reason: reasonOf(e) };
  }
}

/**
 * The Server Action's body. Every action is a public endpoint (Next.js data-security guide), so the passphrase is
 * checked here, before any request; then SettingsAdapter.save validates (Zod, watched repos), re-checks the
 * locks and writes. Never throws; the passphrase never reaches a log or an error.
 */
export async function saveSettingsWith(adapter: () => Settings, input: unknown, now: Date, { passphrase, log = defaultLog }: Gate): Promise<SaveResult> {
  try {
    const a = adapter();
    if (!a.canWrite || passphrase === "") return { ok: false, error: READ_ONLY };
    const parsed = actionInput.safeParse(input);
    if (!parsed.success || !passphraseMatches(parsed.data.passphrase, passphrase)) {
      log("settings save refused: passphrase");
      return { ok: false, error: REFUSED };
    }
    return { ok: true, settings: await a.save(parsed.data.settings, now) };
  } catch (e) {
    log(`settings save failed: ${kindOf(e)}`);
    // SettingsError messages are written for the panel; anything else shows its kind only.
    if (e instanceof SettingsError) return { ok: false, error: e.message, ...(e.kind === "audit_failed" ? { saved: true } : {}) };
    return { ok: false, error: `Not saved: Linear ${reasonOf(e)}.` };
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
export const loadSetup = (now = new Date()) => loadSetupWith(adapter, now, { passphrase: setupPassphrase() });
export const saveSettings = (input: unknown) => saveSettingsWith(adapter, input, new Date(), { passphrase: setupPassphrase() });
