// The "Factory settings" Linear doc (format: ~/Builder/playbook/patterns/modes.md): prose plus
// exactly one fenced json block. Minimal and pure; switch the schema to src/domain/settings.ts once
// OPS-102 merges. Locked rules (factory first, factory never prototype) are dispatch's, not applied here.
import { z } from "zod";

const REPO_SETTINGS = ["guarded", "express", "prototype", "off"] as const;

const factorySettings = z.object({
  version: z.literal(1),
  mode: z.enum(["guarded", "express"]),
  repos: z.record(z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/), z.enum(REPO_SETTINGS)),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type FactorySettings = z.infer<typeof factorySettings>;

export type SettingsParse = { ok: true; settings: FactorySettings } | { ok: false; reason: string };

const FENCE = /^```(\w*)\s*$/;

/** Parses the doc's markdown. Any problem is { ok: false } with a short reason that never quotes the doc. */
export function parseFactorySettings(markdown: string): SettingsParse {
  const blocks: string[] = [];
  let open: { json: boolean; lines: string[] } | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const fence = FENCE.exec(line.trim());
    if (open) {
      if (fence && fence[1] === "") {
        if (open.json) blocks.push(open.lines.join("\n"));
        open = null;
      } else open.lines.push(line);
    } else if (fence) open = { json: fence[1] === "json", lines: [] };
  }
  if (open?.json) return { ok: false, reason: "unclosed json block" };
  if (blocks.length === 0) return { ok: false, reason: "no json block" };
  if (blocks.length > 1) return { ok: false, reason: "more than one json block" };

  let raw: unknown;
  try {
    raw = JSON.parse(blocks[0]!);
  } catch {
    return { ok: false, reason: "bad JSON" };
  }
  const parsed = factorySettings.safeParse(raw);
  if (!parsed.success) {
    const where = parsed.error.issues.slice(0, 3).map((i) => i.path.join(".") || "(root)").join(", ");
    return { ok: false, reason: `invalid settings at ${where}` };
  }
  return { ok: true, settings: parsed.data };
}

/** Repos the Commander has put on hold (set to "off"), sorted. */
export function heldRepos(settings: FactorySettings): string[] {
  return Object.entries(settings.repos)
    .filter(([, s]) => s === "off")
    .map(([repo]) => repo)
    .sort();
}
