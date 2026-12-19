// Every colour names an agent (Factory decision 2026-12-07-agent-colors). Raw colour classes live
// only in mission-control/palette.ts; every component and app/ file reaches them through it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const REPO = new URL("../..", import.meta.url).pathname;
const SCANNED = ["src/components", "app"].map((d) => join(REPO, d));
const PALETTE = join(REPO, "src/components/mission-control/palette.ts");
const RAW = /\b(?:bg|text|border|ring|fill|stroke|decoration|outline)-(?:yellow|blue|red|green|purple|pink|orange)(?:-ink|-tint)?\b/g;

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });

/** Every raw colour class in the given files, except in the palette module. */
const offenders = (files: { path: string; text: string }[]) =>
  files
    .filter((f) => f.path !== PALETTE)
    .flatMap((f) => (f.text.match(RAW) ?? []).map((c) => `${relative(REPO, f.path)}: ${c}`));

describe("palette guard", () => {
  it("no component or app file uses a raw colour class outside palette.ts", () => {
    const files = SCANNED.flatMap(sources).map((path) => ({ path, text: readFileSync(path, "utf8") }));
    expect(files.some((f) => f.path.includes("/app/"))).toBe(true);
    expect(files.some((f) => f.path.endsWith("mission-control/ui.tsx"))).toBe(true);
    expect(offenders(files)).toEqual([]);
  });

  it("reports a component that uses a raw class, ui.tsx included", () => {
    const ui = join(REPO, "src/components/mission-control/ui.tsx");
    const page = join(REPO, "app/page.tsx");
    expect(
      offenders([
        { path: ui, text: '<span className="h-2 w-2 bg-red" />' },
        { path: page, text: '<p className="text-green-ink">ok</p>' },
        { path: PALETTE, text: 'sentinel: "bg-red"' },
      ]),
    ).toEqual(["src/components/mission-control/ui.tsx: bg-red", "app/page.tsx: text-green-ink"]);
  });
});
