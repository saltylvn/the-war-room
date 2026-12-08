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

/** A "use server" directive at any indentation: top of file or inline in a function body. */
const USE_SERVER = /^\s*["']use server["'];?\s*$/m;
/** Every exported binding: functions, consts/lets/vars, classes, default and export lists. */
const exportsOf = (text: string) => text.match(/^[ \t]*export\s+(?!type\b|interface\b)(?:async\s+)?(?:function\*?|const|let|var|class|default|\{)\s*\w*/gm) ?? [];

describe("one write", () => {
  it("only the settings adapter holds GraphQL mutations: the doc update and its audit comment", () => {
    expect(where(/\bmutation\b/)).toEqual(["src/adapters/linear/settings-adapter.ts"]);
    const adapter = files.find((f) => f.rel === "src/adapters/linear/settings-adapter.ts")?.text ?? "";
    expect([...adapter.matchAll(/mutation \w+\([^)]*\) \{ (\w+)\(/g)].map((m) => m[1])).toEqual(["documentUpdate", "commentCreate"]);
    expect(adapter).toMatch(/UPDATE_DOC, \{ id: SETTINGS_DOC, content \}/);
  });

  it("only app/actions.ts holds a Server Action, it exports one binding, and nothing sends a non-GraphQL write", () => {
    expect(where(USE_SERVER)).toEqual(["app/actions.ts"]);
    const actions = files.find((f) => f.rel === "app/actions.ts")?.text ?? "";
    expect(exportsOf(actions)).toEqual(["export async function saveSettingsAction"]);
    expect(where(/method:\s*["'](?:PUT|PATCH|DELETE)["']/)).toEqual([]);
    // POST is GraphQL only (reads, given the mutation check above), and only from adapters.
    expect(where(/method:\s*["']POST["']/).filter((f) => !f.startsWith("src/adapters/"))).toEqual([]);
  });

  it("the guards catch an inline, indented directive and every export form", () => {
    expect(USE_SERVER.test('export async function f() {\n    "use server";\n  return 1;\n}')).toBe(true);
    expect(USE_SERVER.test("'use server'\nexport async function f() {}")).toBe(true);
    expect(USE_SERVER.test('const s = "use server is a directive";')).toBe(false);
    expect(exportsOf("export const x = async () => 1;\nexport default async function () {}\nexport { y };\nexport type T = 1;")).toEqual([
      "export const x",
      "export default async",
      "export { y",
    ]);
  });

  it("the passphrase stays on the server: client components never import env or the data layer", () => {
    const client = files.filter((f) => /^["']use client["']/.test(f.text));
    expect(client.length).toBeGreaterThan(0);
    expect(client.filter((f) => /from ["']@\/src\/(?:config\/env|data\/[^"']+)["']/.test(f.text.replace(/import type [^;]+;/g, ""))).map((f) => f.rel)).toEqual([]);
    expect(files.find((f) => f.rel === "src/config/env.ts")?.text).toContain('import "server-only";');
  });
});
