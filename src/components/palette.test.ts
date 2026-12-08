// Every colour names an agent (Factory decision 2026-12-07-agent-colors). Raw colour classes live
// only in mission-control/ui.tsx (tones, swatches, fills); components reach them through it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = new URL(".", import.meta.url).pathname;
const PALETTE = join(ROOT, "mission-control", "ui.tsx");
const RAW = /\b(?:bg|text|border|ring|fill|stroke|decoration|outline)-(?:yellow|blue|red|green|purple|pink)(?:-ink|-tint)?\b/g;

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });

describe("palette guard", () => {
  it("no component uses a raw colour class outside ui.tsx", () => {
    const offenders = files(ROOT)
      .filter((f) => f !== PALETTE)
      .flatMap((f) => (readFileSync(f, "utf8").match(RAW) ?? []).map((c) => `${f.slice(ROOT.length)}: ${c}`));
    expect(offenders).toEqual([]);
  });

  it("the guard itself catches a raw class", () => {
    expect('className="bg-red"'.match(RAW)).toEqual(["bg-red"]);
  });
});
