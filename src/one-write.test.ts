// Read-only everywhere else: the War Room makes exactly one kind of write, the Factory settings doc
// (plus its audit comment), from one Server Action through SettingsAdapter (docs/architecture.md).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__fixtures__" || f === "node_modules" ? [] : sources(p);
    return /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
const files = ["app", "lib", "src"].flatMap((d) => sources(join(REPO, d))).map((p) => ({ rel: relative(REPO, p), text: readFileSync(p, "utf8") }));
const where = (re: RegExp) => files.filter((f) => re.test(f.text)).map((f) => f.rel);

describe("one write", () => {
  it("only the settings adapter holds GraphQL mutations: the doc update and its audit comment", () => {
    expect(where(/\bmutation\b/)).toEqual(["src/adapters/linear/settings-adapter.ts"]);
    const adapter = files.find((f) => f.rel === "src/adapters/linear/settings-adapter.ts")?.text ?? "";
    expect([...adapter.matchAll(/mutation \w+\([^)]*\) \{ (\w+)\(/g)].map((m) => m[1])).toEqual(["documentUpdate", "commentCreate"]);
    expect(adapter).toMatch(/UPDATE_DOC, \{ id: SETTINGS_DOC, content \}/);
  });

  it("only app/actions.ts is a Server Action file, with one action, and nothing sends a non-GraphQL write", () => {
    expect(where(/^["']use server["']/m)).toEqual(["app/actions.ts"]);
    const actions = files.find((f) => f.rel === "app/actions.ts")?.text ?? "";
    expect(actions.match(/export async function \w+/g)).toEqual(["export async function saveSettingsAction"]);
    expect(where(/method:\s*["'](?:PUT|PATCH|DELETE)["']/)).toEqual([]);
    // POST is GraphQL only (reads, given the mutation check above), and only from adapters.
    expect(where(/method:\s*["']POST["']/).filter((f) => !f.startsWith("src/adapters/"))).toEqual([]);
  });
});
