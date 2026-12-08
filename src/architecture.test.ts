// Architecture guard: the layer rules in docs/architecture.md, checked on every source file.
// Same style as components/palette.test.ts: read the files, match with regexes, no new dependency.
// Tests and __fixtures__ are not scanned: they may cross layers to build inputs.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const SCANNED = ["app", "lib", "src"].map((d) => join(REPO, d));
const DOC = join(REPO, "docs/architecture.md");

type Layer = "app" | "lib" | "adapters" | "config" | "data" | "domain" | "components";
/** The folders allowed directly under src/; any other folder (or a loose file) fails the guard. */
const SRC_LAYERS: readonly Layer[] = ["adapters", "config", "data", "domain", "components"];

/** Packages that mean UI or the framework. */
const UI_PACKAGE = /^(?:react|react-dom|next)(?:\/|$)/;

/** What each layer may not import: other layers, and (uiPackages) react, react-dom, next, next/*. App is the composition root. */
const FORBIDDEN: Partial<Record<Layer, { layers: readonly Layer[]; uiPackages: boolean }>> = {
  domain: { layers: ["adapters", "data", "components", "app", "lib"], uiPackages: true },
  adapters: { layers: ["components", "data", "app", "lib"], uiPackages: true },
  config: { layers: ["adapters", "data", "domain", "components", "app", "lib"], uiPackages: true },
  data: { layers: ["components", "app"], uiPackages: false },
  components: { layers: ["adapters"], uiPackages: false },
  lib: { layers: ["adapters", "config", "data", "domain", "components", "app"], uiPackages: false },
};

/** Only these layers read the environment or call fetch. */
const ENV_LAYERS: readonly Layer[] = ["adapters", "config"];
const FETCH_LAYERS: readonly Layer[] = ["adapters"];

/**
 * Known violations, each with a ticket (never a silent allow-list). Also listed in
 * docs/architecture.md; an entry that no longer fires fails the test, so fixed ones get removed.
 * Each allows only a type-only import: a value import from the same module is a new offence.
 */
const KNOWN: readonly { offence: string; ticket: string }[] = [
  { offence: "src/domain/agents.ts: domain imports adapters (@/src/adapters/linear/linear-adapter) [type only]", ticket: "OPS-107" },
  { offence: "src/domain/loop.ts: domain imports adapters (@/src/adapters/linear/linear-adapter) [type only]", ticket: "OPS-107" },
  { offence: "src/domain/ops-board.ts: domain imports adapters (@/src/adapters/linear/linear-adapter) [type only]", ticket: "OPS-107" },
  { offence: "src/domain/pr-health.ts: domain imports adapters (@/src/adapters/github/github-adapter) [type only]", ticket: "OPS-107" },
  {
    offence: "src/components/floor/project-rows.tsx: components imports adapters (@/src/adapters/github/github-adapter) [type only]",
    ticket: "OPS-107",
  },
  {
    offence: "src/components/mission-control/activity.tsx: components imports adapters (@/src/adapters/linear/linear-adapter) [type only]",
    ticket: "OPS-107",
  },
];

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__fixtures__" ? [] : sources(p);
    return /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });

/** The layer a repo-relative path belongs to; "unknown" for a loose file or unlisted folder under src/; null outside app/lib/src. */
function layerOf(rel: string): Layer | "unknown" | null {
  if (rel.startsWith("app/")) return "app";
  if (rel.startsWith("lib/")) return "lib";
  if (!rel.startsWith("src/")) return null;
  const m = /^src\/([^/]+)\//.exec(rel);
  return m && (SRC_LAYERS as readonly string[]).includes(m[1] ?? "") ? (m[1] as Layer) : "unknown";
}

/** Static imports and re-exports (with their clause), then side-effect and dynamic imports. */
const IMPORT = /\b(?:import|export)\s+([^;'"]*?)\s*from\s*["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g;

/** True when the clause brings in types only: `import type …`, or `{ type A, type B }`. */
function typeOnly(clause: string): boolean {
  if (/^type\s/.test(clause)) return true;
  const named = /^\{([^}]*)\}$/.exec(clause.trim());
  const items = named?.[1]?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  return items.length > 0 && items.every((s) => /^type\s/.test(s));
}

const imports = (text: string) =>
  [...text.matchAll(IMPORT)].map((m) => ({ spec: m[2] ?? m[3] ?? "", typeOnly: m[1] !== undefined && typeOnly(m[1]) }));

/** The repo-relative path a specifier points at, or null for a package. */
function target(fromRel: string, spec: string): string | null {
  if (spec.startsWith("@/")) return spec.slice(2);
  if (spec.startsWith(".")) return relative(REPO, resolve(REPO, dirname(fromRel), spec));
  return null;
}

/** Every broken rule in the given files, as "path: rule (detail)". */
function offenders(files: { path: string; text: string }[]): string[] {
  return files.flatMap(({ path, text }) => {
    const rel = relative(REPO, path);
    const layer = layerOf(rel);
    if (layer === null) return [];
    if (layer === "unknown") return [`${rel}: not in a known layer (src/${SRC_LAYERS.join("|")}/)`];
    const out: string[] = [];
    const forbidden = FORBIDDEN[layer];
    for (const { spec, typeOnly } of imports(text)) {
      const to = target(rel, spec);
      const toLayer = to === null ? null : layerOf(`${to}/`);
      const kind = typeOnly ? " [type only]" : "";
      if (forbidden && toLayer && toLayer !== "unknown" && toLayer !== layer && forbidden.layers.includes(toLayer)) {
        out.push(`${rel}: ${layer} imports ${toLayer} (${spec})${kind}`);
      }
      if (forbidden?.uiPackages && to === null && UI_PACKAGE.test(spec)) out.push(`${rel}: ${layer} imports ${spec}`);
    }
    if (!ENV_LAYERS.includes(layer) && /\bprocess\.env\b/.test(text)) out.push(`${rel}: process.env outside adapters/config`);
    if (!FETCH_LAYERS.includes(layer) && /\bfetch\s*\(/.test(text)) out.push(`${rel}: fetch( outside adapters`);
    return out;
  });
}

const known = new Set(KNOWN.map((k) => k.offence));

describe("architecture guard", () => {
  const files = SCANNED.flatMap(sources).map((path) => ({ path, text: readFileSync(path, "utf8") }));
  const found = offenders(files);

  it("scans every layer", () => {
    for (const dir of ["app/", "lib/", ...SRC_LAYERS.map((l) => `src/${l}/`)]) {
      expect(files.some((f) => relative(REPO, f.path).startsWith(dir)), dir).toBe(true);
    }
  });

  it("no file breaks a layer rule, except the known violations", () => {
    expect(found.filter((o) => !known.has(o))).toEqual([]);
  });

  it("every known violation still fires (remove fixed ones) and is listed in the doc with its ticket", () => {
    expect(KNOWN.filter((k) => !found.includes(k.offence))).toEqual([]);
    expect(existsSync(DOC)).toBe(true);
    const doc = readFileSync(DOC, "utf8");
    for (const k of KNOWN) {
      const file = k.offence.split(":")[0] ?? "";
      expect(doc, `${file} with ${k.ticket}`).toMatch(new RegExp(`${file.replace(/[.]/g, "\\.")}[^\\n]*${k.ticket}`));
    }
  });

  it("reports an offender for every rule", () => {
    const f = (rel: string, text: string) => ({ path: join(REPO, rel), text });
    expect(
      offenders([
        f("src/domain/x.ts", 'import { LinearAdapter } from "@/src/adapters/linear/linear-adapter";'),
        f("src/domain/y.ts", 'import type { DashboardData } from "../data/load-dashboard";\nimport { useState } from "react";'),
        f("src/domain/z.ts", 'import { connection } from "next/server";\nexport { Badge } from "@/src/components/mission-control/ui";'),
        f("src/domain/w.ts", 'import { GET } from "@/app/manifest.webmanifest/route";\nconst m = await import(\n  "@/src/adapters/github/github-adapter"\n);'),
        f("src/domain/ok.ts", 'import { PROJECTS } from "@/src/config/projects";\nimport { LOOP_STAGES } from "./loop";\nimport { z } from "zod";'),
        f("src/components/floor/x.tsx", 'import { type Mission, LinearAdapter } from "../../adapters/linear/linear-adapter";'),
        f("src/components/floor/y.tsx", 'import { type Mission, type ActivityItem } from "@/src/adapters/linear/linear-adapter";'),
        f("src/adapters/github/x.ts", 'import { Badge } from "@/src/components/mission-control/ui";\nimport { loadDashboard } from "@/src/data/load-dashboard";'),
        f("src/adapters/github/y.ts", 'import { cache } from "react";\nimport { headers } from "next/headers";'),
        f("src/adapters/linear/ok.ts", 'import { factorySettings } from "@/src/domain/settings";\nimport { WATCHED_REPOS } from "@/src/config/repos";\nconst key = process.env.LINEAR_API_KEY;\nawait this.#fetch(url);'),
        f("src/config/x.ts", 'import { PROJECTS } from "@/src/domain/floor";\nimport type { Metadata } from "next";'),
        f("src/config/ok.ts", "export const on = process.env.WAR_ROOM_FIXTURES;"),
        f("src/data/x.ts", 'import { Dashboard } from "@/src/components/dashboard";\nconst on = process.env.WAR_ROOM_FIXTURES;'),
        f("src/components/x.tsx", 'const r = await fetch("https://api.github.com");'),
        f("lib/x.ts", 'import { agentColor } from "@/src/domain/stage-color";'),
        f("src/helpers/x.ts", "export const two = 2;"),
        f("src/x.ts", "export const two = 2;"),
      ]),
    ).toEqual([
      "src/domain/x.ts: domain imports adapters (@/src/adapters/linear/linear-adapter)",
      "src/domain/y.ts: domain imports data (../data/load-dashboard) [type only]",
      "src/domain/y.ts: domain imports react",
      "src/domain/z.ts: domain imports next/server",
      "src/domain/z.ts: domain imports components (@/src/components/mission-control/ui)",
      "src/domain/w.ts: domain imports app (@/app/manifest.webmanifest/route)",
      "src/domain/w.ts: domain imports adapters (@/src/adapters/github/github-adapter)",
      "src/components/floor/x.tsx: components imports adapters (../../adapters/linear/linear-adapter)",
      "src/components/floor/y.tsx: components imports adapters (@/src/adapters/linear/linear-adapter) [type only]",
      "src/adapters/github/x.ts: adapters imports components (@/src/components/mission-control/ui)",
      "src/adapters/github/x.ts: adapters imports data (@/src/data/load-dashboard)",
      "src/adapters/github/y.ts: adapters imports react",
      "src/adapters/github/y.ts: adapters imports next/headers",
      "src/config/x.ts: config imports domain (@/src/domain/floor)",
      "src/config/x.ts: config imports next",
      "src/data/x.ts: data imports components (@/src/components/dashboard)",
      "src/data/x.ts: process.env outside adapters/config",
      "src/components/x.tsx: fetch( outside adapters",
      "lib/x.ts: lib imports domain (@/src/domain/stage-color)",
      "src/helpers/x.ts: not in a known layer (src/adapters|config|data|domain|components/)",
      "src/x.ts: not in a known layer (src/adapters|config|data|domain|components/)",
    ]);
  });
});
