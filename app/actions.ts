"use server";
// The War Room's only Server Action, and its only write: the Factory settings doc (docs/architecture.md).
// It is a public endpoint: the input is untrusted, so saveSettings checks the passphrase, then validates it
// with Zod (watched repos only) and re-checks the locks before writing.
import { refresh } from "next/cache";
import { saveSettings } from "@/src/data/setup";
import type { SaveResult } from "@/src/domain/setup";

export async function saveSettingsAction(input: unknown): Promise<SaveResult> {
  const result = await saveSettings(input);
  // Also when only the audit comment failed: the doc was written.
  if (result.ok || result.saved) refresh();
  return result;
}
