import { describe, expect, it, vi } from "vitest";
import { LinearError } from "./linear-adapter";
import { SettingsAdapter, SettingsError } from "./settings-adapter";

const READ_KEY = "lin_api_read_secret";
const WRITE_KEY = "lin_api_settings_secret";
const DOC_ID = "43253051-477c-48f5-a9be-48c6067c2ba0";
const FACTORY_PROJECT = "22231638-74ad-4d69-8769-1c67582a0029";
const NOW = new Date("2026-12-08T18:30:00.000Z");
const CONTENT =
  'Prose.\n\n```json\n{ "version": 1, "mode": "guarded", "repos": { "saltylvn/the-factory": "guarded" }, "updatedAt": "2026-12-08T00:00:00Z" }\n```\n\nMore prose.';

type Call = { key: string; query: string; variables: Record<string, unknown> };

/** Fake Linear: answers by operation, records every call. */
function linear(overrides: { comment?: unknown; update?: unknown; doc?: unknown } = {}) {
  const calls: Call[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (_url, init) => {
    const { query, variables } = JSON.parse(String(init?.body)) as Omit<Call, "key">;
    calls.push({ key: new Headers(init?.headers).get("authorization") ?? "", query, variables });
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (query.includes("documentUpdate")) return json(overrides.update ?? { data: { documentUpdate: { success: true } } });
    if (query.includes("commentCreate")) return json(overrides.comment ?? { data: { commentCreate: { success: true } } });
    if (query.includes("issue(")) {
      return json({
        data: {
          issue: {
            comments: {
              nodes: [
                { body: "[Overwatch] Dispatch run 2026-12-08T09:52:16-0700\tactions=2\tdeferred=0\tOPS-1:breacher:build:ok,OPS-2:sentinel:review:ok" },
                { body: "[Overwatch] Dispatch run 2026-12-08T10:12:16-0700\tactions=1\tdeferred=0\tOPS-3:breacher:fix:ok" },
              ],
            },
          },
        },
      });
    }
    return json(overrides.doc ?? { data: { document: { id: DOC_ID, content: CONTENT } } });
  });
  return { calls, fetchFn };
}

const adapter = (fetchFn: typeof fetch, writeKey: string | undefined = WRITE_KEY) =>
  new SettingsAdapter({ readKey: READ_KEY, writeKey, fetch: fetchFn, factoryFirst: true });

describe("SettingsAdapter.read", () => {
  it("reads the Factory settings doc with the read-only key", async () => {
    const { calls, fetchFn } = linear();
    const result = await adapter(fetchFn).read();
    expect(result).toEqual({ ok: true, settings: expect.objectContaining({ mode: "guarded" }) });
    expect(calls[0]).toMatchObject({ key: READ_KEY, variables: { id: DOC_ID } });
  });

  it("returns the fail-closed reason when the block is bad", async () => {
    const { fetchFn } = linear({ doc: { data: { document: { id: DOC_ID, content: "no block" } } } });
    expect(await adapter(fetchFn).read()).toEqual({ ok: false, reason: "no json block in the settings doc" });
  });

  it("rejects a response that doesn't match the schema", async () => {
    const { fetchFn } = linear({ doc: { data: { document: { id: DOC_ID } } } });
    const err = await adapter(fetchFn).read().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LinearError);
    expect((err as LinearError).kind).toBe("invalid_response");
  });
});

describe("SettingsAdapter.breacherBuildsOn", () => {
  it("counts Breacher items in the dispatch log issue's runs that day", async () => {
    const { calls, fetchFn } = linear();
    expect(await adapter(fetchFn).breacherBuildsOn("2026-12-08")).toBe(2);
    expect(calls[0]?.variables).toMatchObject({ issue: "OPS-93", since: "2026-12-07T00:00:00.000Z" });
    expect(calls[0]?.key).toBe(READ_KEY);
  });

  it("rejects a day that isn't YYYY-MM-DD", async () => {
    await expect(adapter(linear().fetchFn).breacherBuildsOn("today")).rejects.toThrow(SettingsError);
  });
});

describe("SettingsAdapter.save", () => {
  const input = { mode: "express", repos: { "saltylvn/the-factory": "guarded", "saltylvn/the-war-room": "express" } };

  it("writes only the Factory settings doc, then adds the audit comment on the Factory project, with the settings key", async () => {
    const { calls, fetchFn } = linear();
    const saved = await adapter(fetchFn).save(input, NOW);

    expect(saved).toEqual({ version: 1, ...input, updatedAt: "2026-12-08T18:30:00.000Z" });
    const writes = calls.filter((c) => c.query.trimStart().startsWith("mutation"));
    expect(writes.map((c) => c.key)).toEqual([WRITE_KEY, WRITE_KEY]);
    expect(writes[0]?.query).toContain("documentUpdate");
    expect(writes[0]?.variables.id).toBe(DOC_ID);
    const content = String(writes[0]?.variables.content);
    expect(content.startsWith("Prose.\n\n```json\n")).toBe(true);
    expect(content).toContain('"mode": "express"');
    expect(content.endsWith("```\n\nMore prose.")).toBe(true);
    expect(writes[1]?.query).toContain("commentCreate");
    expect(writes[1]?.variables).toEqual({
      projectId: FACTORY_PROJECT,
      body: "[Commander] Mode → express; repos: saltylvn/the-factory=guarded, saltylvn/the-war-room=express",
    });
  });

  it("is read-only without LINEAR_SETTINGS_KEY: no request is made", async () => {
    const { fetchFn } = linear();
    const a = adapter(fetchFn, "");
    expect(a.canWrite).toBe(false);
    const err = await a.save(input, NOW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SettingsError);
    expect((err as SettingsError).kind).toBe("read_only");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("rejects input that fails the schema before calling Linear", async () => {
    const { fetchFn } = linear();
    const err = await adapter(fetchFn).save({ mode: "turbo", repos: {} }, NOW).catch((e: unknown) => e);
    expect((err as SettingsError).kind).toBe("invalid_input");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("checks the locks again on the server", async () => {
    const { fetchFn } = linear();
    const err = await adapter(fetchFn)
      .save({ mode: "express", repos: { "saltylvn/the-factory": "prototype", "saltylvn/frisco": "express" } }, NOW)
      .catch((e: unknown) => e);
    expect((err as SettingsError).kind).toBe("locked");
    expect((err as SettingsError).message).toContain("saltylvn/frisco cannot be express");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("rejects a repo the War Room doesn't watch before calling Linear", async () => {
    const { fetchFn } = linear();
    const err = await adapter(fetchFn).save({ mode: "guarded", repos: { "evil/repo": "guarded" } }, NOW).catch((e: unknown) => e);
    expect(err).toMatchObject({ kind: "invalid_input", message: "Unknown repo: evil/repo" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("merges over the doc's repos: an omitted repo keeps its setting, and repos {} changes no repo", async () => {
    const doc = { data: { document: { id: DOC_ID, content: CONTENT.replace('"saltylvn/the-factory": "guarded"', '"saltylvn/the-factory": "guarded", "saltylvn/scope": "off"') } } };
    const one = linear({ doc });
    const saved = await adapter(one.fetchFn).save({ mode: "guarded", repos: { "saltylvn/the-war-room": "express" } }, NOW);
    expect(saved.repos).toEqual({ "saltylvn/the-factory": "guarded", "saltylvn/scope": "off", "saltylvn/the-war-room": "express" });
    const empty = linear({ doc });
    expect((await adapter(empty.fetchFn).save({ mode: "guarded", repos: {} }, NOW)).repos).toEqual({ "saltylvn/the-factory": "guarded", "saltylvn/scope": "off" });
    expect(String(empty.calls.find((c) => c.query.includes("commentCreate"))?.variables.body)).toContain("saltylvn/scope=off");
  });

  it("refuses to merge over a doc whose settings can't be read", async () => {
    const { calls, fetchFn } = linear({ doc: { data: { document: { id: DOC_ID, content: "```json\n{ bad\n```" } } } });
    const err = await adapter(fetchFn).save(input, NOW).catch((e: unknown) => e);
    expect((err as SettingsError).kind).toBe("no_block");
    expect(calls.some((c) => c.query.includes("mutation"))).toBe(false);
  });

  it("refuses to write when the doc has no single json block", async () => {
    const { calls, fetchFn } = linear({ doc: { data: { document: { id: DOC_ID, content: "prose only" } } } });
    const err = await adapter(fetchFn).save(input, NOW).catch((e: unknown) => e);
    expect((err as SettingsError).kind).toBe("no_block");
    expect(calls.some((c) => c.query.includes("mutation"))).toBe(false);
  });

  it("surfaces a failed update and adds no audit comment", async () => {
    const { calls, fetchFn } = linear({ update: { data: { documentUpdate: { success: false } } } });
    await expect(adapter(fetchFn).save(input, NOW)).rejects.toThrow(LinearError);
    expect(calls.some((c) => c.query.includes("commentCreate"))).toBe(false);
  });

  it("says the doc was saved when only the audit comment fails", async () => {
    const { fetchFn } = linear({ comment: { errors: [{ message: "nope", extensions: { code: "FORBIDDEN" } }] } });
    const err = await adapter(fetchFn).save(input, NOW).catch((e: unknown) => e);
    expect((err as SettingsError).kind).toBe("audit_failed");
    expect((err as SettingsError).message).toMatch(/settings saved/i);
  });

  it("never puts either key in an error", async () => {
    const { fetchFn } = linear({ comment: { errors: [{ message: `bad ${WRITE_KEY} ${READ_KEY}` }] } });
    const err = (await adapter(fetchFn).save(input, NOW).catch((e: unknown) => e)) as Error;
    const text = `${err.message} ${String(err.cause ?? "")} ${String((err.cause as Error | undefined)?.cause ?? "")}`;
    expect(text).not.toContain(WRITE_KEY);
    expect(text).not.toContain(READ_KEY);
  });
});

