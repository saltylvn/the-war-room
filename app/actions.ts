"use server";
// The War Room's only Server Action, and its only write: the Factory settings doc (docs/architecture.md).
// The input is untrusted; saveSettings validates it with Zod and re-checks the locks before writing.
import { refresh } from "next/cache";
import { saveSettings } from "@/src/data/setup";
import type { SaveResult } from "@/src/domain/setup";

export async function saveSettingsAction(input: unknown): Promise<SaveResult> {
  const result = await saveSettings(input);
  if (result.ok) refresh();
  return result;
}
