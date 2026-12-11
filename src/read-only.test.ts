// The War Room writes nothing: no PUT, PATCH or DELETE, no Server Action, no GraphQL write. The only POSTs
// are GraphQL query documents, from the two adapter files named below (docs/architecture.md, "Read-only").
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

/**
 * The files that may POST, each to /graphql with a query document only:
 * - http.ts: the one client every new read goes through (its `graphql()` refuses a write operation).
 * - github-adapter.ts: the older PR adapter's merged-history query (left as it was; not moved onto http.ts yet).
 */
const POST_ALLOWED = ["src/adapters/github/github-adapter.ts", "src/adapters/github/http.ts"];

/** A "use server" directive at any indentation: top of file or inline in a function body. */
const USE_SERVER = /^\s*["']use server["'];?\s*$/m;
const WRITE_METHOD = /method:\s*["'](?:PUT|PATCH|DELETE)["']/i;
const POST = /method:\s*["']POST["']/i;

describe("read-only", () => {
  it("sends no PUT, PATCH or DELETE anywhere", () => {
    expect(where(WRITE_METHOD)).toEqual([]);
  });

  it("POSTs only from the two named adapter files, and no source file holds a GraphQL write operation", () => {
    expect(where(POST)).toEqual(POST_ALLOWED);
    expect(where(/\bmutation\b/i)).toEqual([]);
  });

  it("has no Server Action and no actions file: nothing in the app is callable from the browser to change anything", () => {
    expect(where(USE_SERVER)).toEqual([]);
    expect(files.map((f) => f.rel).filter((r) => /^app\/actions\.tsx?$/.test(r))).toEqual([]);
  });

  it("the guards catch an inline, indented directive and every write method", () => {
    expect(USE_SERVER.test('export async function f() {\n    "use server";\n  return 1;\n}')).toBe(true);
    expect(USE_SERVER.test("'use server'\nexport async function f() {}")).toBe(true);
    expect(USE_SERVER.test('const s = "use server is a directive";')).toBe(false);
    for (const m of ["PUT", "PATCH", "DELETE"]) expect(WRITE_METHOD.test(`fetch(u, { method: "${m}" })`)).toBe(true);
    expect(WRITE_METHOD.test('fetch(u, { method: "GET" })')).toBe(false);
    // fetch accepts lower case too: a scan that only sees upper case would miss it.
    for (const m of ["put", "Patch", "delete"]) expect(WRITE_METHOD.test(`fetch(u, { method: "${m}" })`)).toBe(true);
    expect(POST.test("fetch(u, { method: 'post' })")).toBe(true);
    expect(POST.test("fetch(u, { method: 'POST', body })")).toBe(true);
  });

  it("the token stays on the server: client components never import env or the data layer", () => {
    const client = files.filter((f) => /^["']use client["']/.test(f.text));
    expect(client.length).toBeGreaterThan(0);
    expect(client.filter((f) => /from ["']@\/src\/(?:config\/env|data\/[^"']+)["']/.test(f.text.replace(/import type [^;]+;/g, ""))).map((f) => f.rel)).toEqual([]);
    expect(files.find((f) => f.rel === "src/config/env.ts")?.text).toContain('import "server-only";');
    expect(files.find((f) => f.rel === "src/adapters/github/http.ts")?.text).toContain('import "server-only";');
  });
});
