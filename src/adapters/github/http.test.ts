import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { GitHubHttp, GitHubHttpError, type GitHubHttpOptions } from "./http";

const TOKEN = "not-a-known-shape-secret-4711";
const API = "https://api.github.com";
const NOW = Date.parse("2026-12-11T12:00:00Z");
const EPOCH = (offsetSeconds: number) => String(NOW / 1000 + offsetSeconds);

type Reply = { status?: number; body?: string | null; headers?: Record<string, string> } | Error;

/** A mock fetch that answers in order (the last reply repeats) and records every call. */
function stub(...replies: Reply[]) {
  let i = 0;
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    const reply = replies[Math.min(i++, replies.length - 1)];
    if (reply === undefined) throw new Error("no reply stubbed");
    if (reply instanceof Error) throw reply;
    const status = reply.status ?? 200;
    // A 304 has no body; any other reply defaults to an empty JSON object.
    return new Response(status === 304 ? null : (reply.body ?? "{}"), { status, headers: reply.headers });
  });
  return { fetchFn, calls };
}

function client(replies: Reply[], over: Partial<GitHubHttpOptions> = {}) {
  const s = stub(...replies);
  return { ...s, http: new GitHubHttp({ getToken: () => TOKEN, fetch: s.fetchFn, now: () => NOW, ...over }) };
}

const header = (call: { init: RequestInit } | undefined, name: string) => new Headers(call?.init.headers).get(name);

async function failure(p: Promise<unknown>): Promise<GitHubHttpError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(GitHubHttpError);
    return e as GitHubHttpError;
  }
  throw new Error("expected a GitHubHttpError, but the call succeeded");
}

describe("GitHubHttp requests", () => {
  it("GETs api.github.com with the bearer token, the API version and no caching by Next", async () => {
    const { http, calls } = client([{ body: '{"ok":true}' }]);
    expect(await http.getJson("/repos/saltylvn/the-factory/issues/188")).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${API}/repos/saltylvn/the-factory/issues/188`);
    expect(calls[0]?.init.method).toBe("GET");
    expect(calls[0]?.init.cache).toBe("no-store");
    expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
    expect(header(calls[0], "authorization")).toBe(`Bearer ${TOKEN}`);
    expect(header(calls[0], "accept")).toBe("application/vnd.github+json");
    expect(header(calls[0], "x-github-api-version")).toBe("2022-11-28");
    expect(header(calls[0], "if-none-match")).toBeNull();
  });

  it("takes the accept header per call; getText defaults to the raw media type and returns the text", async () => {
    const { http, calls } = client([{ body: "# settings\n" }, { body: "{}" }]);
    expect(await http.getText("/repos/saltylvn/the-factory/contents/ops/factory-settings.md")).toBe("# settings\n");
    expect(header(calls[0], "accept")).toBe("application/vnd.github.raw+json");
    await http.getJson("/x", { accept: "application/vnd.github.v3.text-match+json" });
    expect(header(calls[1], "accept")).toBe("application/vnd.github.v3.text-match+json");
  });

  it("parses with the given schema at the boundary, and a wrong shape names the path, never the values", async () => {
    const { http } = client([{ body: '{"number":188,"title":"Dispatch log"}' }, { body: '{"number":"private-text-x","title":"t"}' }]);
    const schema = z.object({ number: z.number().int(), title: z.string() });
    expect(await http.getJson("/issues/188", { schema })).toEqual({ number: 188, title: "Dispatch log" });
    const e = await failure(http.getJson("/issues/189", { schema }));
    expect(e.kind).toBe("bad-response");
    expect(e.message).toContain("/issues/189");
    expect(e.message).toContain("number");
    expect(e.message).not.toContain("private-text-x");
  });

  it("reads the token per request, so a rotated token is picked up", async () => {
    const tokens = ["first-token-aaa", "second-token-bbb"];
    let n = 0;
    const { http, calls } = client([{}], { getToken: () => tokens[n++] ?? "" });
    await http.getJson("/a");
    await http.getJson("/b");
    expect(calls.map((c) => header(c, "authorization"))).toEqual(["Bearer first-token-aaa", "Bearer second-token-bbb"]);
  });

  it("reads GITHUB_TOKEN by default, like the existing GitHub adapter, and unset means unauthorized", async () => {
    const s = stub({});
    try {
      vi.stubEnv("GITHUB_TOKEN", "env-token-value-123");
      await new GitHubHttp({ fetch: s.fetchFn }).getJson("/a");
      expect(header(s.calls[0], "authorization")).toBe("Bearer env-token-value-123");
      vi.stubEnv("GITHUB_TOKEN", undefined);
      expect((await failure(new GitHubHttp({ fetch: s.fetchFn }).getJson("/a"))).kind).toBe("unauthorized");
      expect(s.fetchFn).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("without a token it is unauthorized and sends nothing", async () => {
    const { http, fetchFn } = client([{}], { getToken: () => "" });
    const e = await failure(http.getJson("/a"));
    expect(e.kind).toBe("unauthorized");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("refuses anything but a path on api.github.com, so the token can never be sent elsewhere", async () => {
    const { http, fetchFn } = client([{}]);
    for (const bad of ["https://evil.example/x", "//evil.example/x", "repos/x", "/a b", "/a\\b", "/a\nb", "", "@evil.example/x", "/repos/../user", "/repos/%2e%2e/user", "/repos/%2E%2E/user", "/a%2fb", "/a%5Cb", "/a/./b", "/.."]) {
      await expect(http.getJson(bad), bad).rejects.toBeInstanceOf(TypeError);
      await expect(http.getText(bad), bad).rejects.toBeInstanceOf(TypeError);
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("GitHubHttp ETag cache", () => {
  it("stores the ETag per URL and sends If-None-Match only for the URL it came from", async () => {
    const { http, calls } = client([
      { body: '{"n":"a"}', headers: { etag: '"etag-a"' } },
      { body: '{"n":"b"}', headers: { etag: 'W/"etag-b"' } },
      { status: 304 },
      { status: 304 },
    ]);
    await http.getJson("/a");
    await http.getJson("/b");
    await http.getJson("/a");
    await http.getJson("/b");
    expect(calls.map((c) => header(c, "if-none-match"))).toEqual([null, null, '"etag-a"', 'W/"etag-b"']);
  });

  it("a 304 returns the cached body and is not a failure", async () => {
    const { http } = client([{ body: '{"n":1}', headers: { etag: '"v1"' } }, { status: 304 }, { status: 304 }]);
    expect(await http.getJson("/a")).toEqual({ n: 1 });
    expect(await http.getJson("/a")).toEqual({ n: 1 });
    expect(await http.getJson("/a", { schema: z.object({ n: z.number() }) })).toEqual({ n: 1 });
  });

  it("a 304 on getText returns the cached text", async () => {
    const { http } = client([{ body: "# doc", headers: { etag: '"t1"' } }, { status: 304 }]);
    expect(await http.getText("/c")).toBe("# doc");
    expect(await http.getText("/c")).toBe("# doc");
  });

  it("a changed resource (200 with a new ETag) replaces the cached body and ETag", async () => {
    const { http, calls } = client([
      { body: '{"n":1}', headers: { etag: '"v1"' } },
      { body: '{"n":2}', headers: { etag: '"v2"' } },
      { status: 304 },
    ]);
    expect(await http.getJson("/a")).toEqual({ n: 1 });
    expect(await http.getJson("/a")).toEqual({ n: 2 });
    expect(await http.getJson("/a")).toEqual({ n: 2 });
    expect(calls.map((c) => header(c, "if-none-match"))).toEqual([null, '"v1"', '"v2"']);
  });

  it("does not cache what has no ETag, and keeps JSON and raw text of one path apart", async () => {
    const { http, calls } = client([{ body: '{"n":1}' }, { body: '{"n":1}' }, { body: "raw", headers: { etag: '"r"' } }]);
    await http.getJson("/a");
    await http.getJson("/a");
    await http.getText("/a");
    expect(calls.map((c) => header(c, "if-none-match"))).toEqual([null, null, null]);
  });

  it("a 304 with nothing cached is a bad response, never an empty success", async () => {
    const { http } = client([{ status: 304 }]);
    expect((await failure(http.getJson("/a"))).kind).toBe("bad-response");
  });

  it("keeps a bounded cache: the oldest entry is evicted first", async () => {
    const { http, calls } = client(
      [
        { body: "{}", headers: { etag: '"a"' } },
        { body: "{}", headers: { etag: '"b"' } },
        { body: "{}", headers: { etag: '"c"' } },
        { body: "{}" },
      ],
      { maxCacheEntries: 2 },
    );
    await http.getJson("/a");
    await http.getJson("/b");
    await http.getJson("/c");
    await http.getJson("/a");
    await http.getJson("/c");
    expect(calls.map((c) => header(c, "if-none-match"))).toEqual([null, null, null, null, '"c"']);
  });

  it("a 304 makes its entry the newest, so it is evicted last", async () => {
    const { http, calls } = client(
      [
        { body: "{}", headers: { etag: '"a"' } },
        { body: "{}", headers: { etag: '"b"' } },
        { status: 304 },
        { body: "{}", headers: { etag: '"c"' } },
        { status: 304 },
        { body: "{}" },
      ],
      { maxCacheEntries: 2 },
    );
    for (const path of ["/a", "/b", "/a", "/c", "/a", "/b"]) await http.getJson(path);
    expect(calls.map((c) => header(c, "if-none-match"))).toEqual([null, null, '"a"', null, '"a"', null]);
  });

  it("does not cache a malformed body (it would be served again on a 304)", async () => {
    const { http, calls } = client([{ body: "<html>", headers: { etag: '"bad"' } }, { body: "{}" }]);
    expect((await failure(http.getJson("/a"))).kind).toBe("bad-response");
    await http.getJson("/a");
    expect(header(calls[1], "if-none-match")).toBeNull();
  });
});

describe("GitHubHttp error mapping", () => {
  it("401 is unauthorized", async () => {
    const { http } = client([{ status: 401 }]);
    const e = await failure(http.getJson("/a"));
    expect(e).toMatchObject({ kind: "unauthorized", status: 401, resetAt: null });
  });

  it("403 is forbidden", async () => {
    const { http } = client([{ status: 403 }]);
    expect(await failure(http.getJson("/a"))).toMatchObject({ kind: "forbidden", status: 403 });
  });

  it("403 with no requests left is rate-limited, with the reset time from x-ratelimit-reset", async () => {
    const { http } = client([{ status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": EPOCH(600) } }]);
    expect(await failure(http.getJson("/a"))).toMatchObject({ kind: "rate-limited", status: 403, resetAt: "2026-12-11T12:10:00.000Z" });
  });

  it("429 is rate-limited, with the reset time from retry-after", async () => {
    const { http } = client([{ status: 429, headers: { "retry-after": "30" } }]);
    expect(await failure(http.getJson("/a"))).toMatchObject({ kind: "rate-limited", status: 429, resetAt: "2026-12-11T12:00:30.000Z" });
  });

  it("a secondary rate limit (403 with retry-after) is rate-limited; retry-after wins over x-ratelimit-reset", async () => {
    const { http } = client([{ status: 403, headers: { "retry-after": "60", "x-ratelimit-reset": EPOCH(3000) } }]);
    expect(await failure(http.getJson("/a"))).toMatchObject({ kind: "rate-limited", resetAt: "2026-12-11T12:01:00.000Z" });
  });

  it("rate-limited with no usable header has no reset time", async () => {
    const { http } = client([{ status: 429, headers: { "retry-after": "soon", "x-ratelimit-reset": "" } }]);
    expect(await failure(http.getJson("/a"))).toMatchObject({ kind: "rate-limited", resetAt: null });
  });

  it("404 is not-found", async () => {
    const { http } = client([{ status: 404, body: '{"message":"Not Found"}' }]);
    expect(await failure(http.getJson("/a"))).toMatchObject({ kind: "not-found", status: 404 });
  });

  it("other failures (5xx, odd 2xx-4xx) are bad responses carrying their status, never the response text", async () => {
    const { http } = client([{ status: 502, body: "upstream says: private-body-text" }, { status: 418, body: "teapot" }]);
    const e = await failure(http.getJson("/a"));
    expect(e).toMatchObject({ kind: "bad-response", status: 502 });
    expect(e.message).not.toContain("private-body-text");
    expect(await failure(http.getJson("/a"))).toMatchObject({ kind: "bad-response", status: 418 });
  });

  it("a request that fails outright is a network error", async () => {
    const { http } = client([new TypeError("fetch failed")]);
    expect(await failure(http.getJson("/a"))).toMatchObject({ kind: "network", status: null });
  });

  it("a request that outlives the timeout is a network error", async () => {
    const hang = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const http = new GitHubHttp({ getToken: () => TOKEN, fetch: hang, timeoutMs: 20 });
    const e = await failure(http.getJson("/a"));
    expect(e.kind).toBe("network");
    expect(e.message).toMatch(/timed out/i);
  });

  it("a body that fails mid-read is a network error", async () => {
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("{"));
        controller.error(new Error("connection reset"));
      },
    });
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(broken, { status: 200 }));
    const http = new GitHubHttp({ getToken: () => TOKEN, fetch: fetchFn });
    expect((await failure(http.getJson("/a"))).kind).toBe("network");
  });

  it("malformed JSON on a 200 is a bad response", async () => {
    const { http } = client([{ body: "<html>not json</html>" }]);
    const e = await failure(http.getJson("/a"));
    expect(e.kind).toBe("bad-response");
    expect(e.message).not.toContain("not json");
  });
});

describe("GitHubHttp response size cap", () => {
  it("refuses a body whose declared length is over the cap", async () => {
    const { http } = client([{ body: "{}", headers: { "content-length": "11" } }], { maxBytes: 10 });
    expect((await failure(http.getJson("/a"))).kind).toBe("bad-response");
  });

  it("refuses a body that grows past the cap while streaming, and accepts one at the cap", async () => {
    const { http } = client([{ body: '{"a":10}' }, { body: '{"a":1}' }], { maxBytes: 7 });
    const e = await failure(http.getJson("/a"));
    expect(e.kind).toBe("bad-response");
    expect(e.message).toMatch(/too large/i);
    expect(await http.getJson("/a")).toEqual({ a: 1 });
  });

  it("counts bytes, not characters", async () => {
    const { http } = client([{ body: '"éé"' }], { maxBytes: 5 });
    expect((await failure(http.getText("/a"))).kind).toBe("bad-response");
  });

  it("has a default cap well above a page of comments and well below a memory problem", async () => {
    const big = JSON.stringify({ pad: "x".repeat(300_000) });
    const { http } = client([{ body: big }, { body: JSON.stringify({ pad: "x".repeat(3 * 1024 * 1024) }) }]);
    expect(((await http.getJson("/a")) as { pad: string }).pad).toHaveLength(300_000);
    expect((await failure(http.getJson("/b"))).kind).toBe("bad-response");
  });
});

describe("GitHubHttp token redaction", () => {
  const SCENARIOS: [string, Reply][] = [
    ["network error echoing the token", new TypeError(`fetch failed: proxy rejected Authorization: Bearer ${TOKEN}`)],
    ["network error echoing the token twice", new Error(`${TOKEN} ... ${TOKEN}`)],
    ["a different token shape", new Error("fetch failed github_pat_11ABCDEFG0abcdefghijklmnop_qrstuvwxyz0123456789 and ghp_abcdefghijklmnopqrstuvwxyz0123456789")],
    ["401", { status: 401, body: `{"message":"Bad credentials ${TOKEN}"}` }],
    ["403", { status: 403, body: TOKEN }],
    ["rate limit", { status: 429, headers: { "retry-after": "5" } }],
    ["404", { status: 404, body: TOKEN }],
    ["502", { status: 502, body: TOKEN }],
    ["malformed JSON", { body: `not json ${TOKEN}` }],
  ];

  it.each(SCENARIOS)("never shows the token in the error: %s", async (_name, reply) => {
    const { http } = client([reply]);
    const e = await failure(http.getJson(`/repos/${TOKEN}/x`));
    const everything = [e.message, String(e.cause ?? ""), String(e), JSON.stringify(e, Object.getOwnPropertyNames(e)), e.stack ?? ""].join("\n");
    expect(everything).not.toContain(TOKEN);
    expect(everything).not.toMatch(/github_pat_11ABC|ghp_abcdefghij/);
  });

  it("redacts the token that was actually sent, even from a path that echoes it", async () => {
    const { http } = client([{ status: 404 }]);
    const e = await failure(http.getText(`/search?q=${TOKEN}`));
    expect(e.message).not.toContain(TOKEN);
    expect(e.message).toContain("[redacted]");
  });
});

describe("GitHubHttp is read-only", () => {
  it("exposes getJson, getText and graphql and nothing else: no way to ask for PUT, PATCH or DELETE", () => {
    expect(Object.getOwnPropertyNames(GitHubHttp.prototype).sort()).toEqual(["constructor", "getJson", "getText", "graphql"]);
    expect(Object.keys(new GitHubHttp({ getToken: () => TOKEN }))).toEqual([]);
  });

  it("ignores a method smuggled in through the options: every request is a GET", async () => {
    const { http, calls } = client([{ body: "{}" }]);
    await http.getJson("/a", { method: "DELETE" } as never);
    await http.getJson("/a", { method: "PUT", body: "x" } as never);
    await http.getText("/a", { method: "PATCH", body: "x" } as never);
    expect(calls.map((c) => c.init.method)).toEqual(["GET", "GET", "GET"]);
    expect(calls.map((c) => c.init.body)).toEqual([undefined, undefined, undefined]);
  });

  it("the source names exactly two methods: GET and the one POST", () => {
    const src = readFileSync(new URL("./http.ts", import.meta.url), "utf8");
    expect([...new Set([...src.matchAll(/method:\s*["'](\w+)["']/g)].map((m) => m[1]))].sort()).toEqual(["GET", "POST"]);
    expect(src).not.toMatch(/["'](?:PUT|PATCH|DELETE|HEAD)["']/);
  });
});

describe("GitHubHttp graphql", () => {
  const QUERY = 'query Board($owner: String!) { repository(owner: $owner, name: "the-factory") { issues(first: 1) { totalCount } } }';
  const data = { repository: { issues: { totalCount: 3 } } };
  const answer = (body: unknown, over: Omit<Extract<Reply, { status?: number }>, "body"> = {}): Reply => ({ ...over, body: JSON.stringify(body) });

  it("POSTs the query and variables as JSON to /graphql and returns data", async () => {
    const { http, calls } = client([answer({ data })]);
    expect(await http.graphql(QUERY, { owner: "saltylvn" })).toEqual(data);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${API}/graphql`);
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.cache).toBe("no-store");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ query: QUERY, variables: { owner: "saltylvn" } });
    expect(header(calls[0], "content-type")).toBe("application/json");
    expect(header(calls[0], "authorization")).toBe(`Bearer ${TOKEN}`);
    expect(header(calls[0], "x-github-api-version")).toBe("2022-11-28");
  });

  it("sends empty variables by default and never an ETag, and is not cached", async () => {
    const { http, calls } = client([answer({ data }, { headers: { etag: '"g1"' } })]);
    await http.graphql("{ viewer { login } }");
    await http.graphql("{ viewer { login } }");
    expect(JSON.parse(String(calls[0]?.init.body)).variables).toEqual({});
    expect(calls.map((c) => header(c, "if-none-match"))).toEqual([null, null]);
  });

  it("is the only POST: every call the client makes is a GET or a POST to /graphql", async () => {
    const { http, calls } = client([answer({ data })]);
    await http.getJson("/a", { method: "DELETE" } as never);
    await http.graphql(QUERY, { owner: "x" }, { method: "PUT", url: "https://evil.example/graphql" } as never);
    await http.getText("/b");
    const seen = calls.map((c) => `${c.init.method} ${c.url}`);
    expect(seen).toEqual([`GET ${API}/a`, `POST ${API}/graphql`, `GET ${API}/b`]);
  });

  it("accepts a query, with or without a name or leading comments, and nothing else", async () => {
    const { http, fetchFn } = client([answer({ data })]);
    for (const ok of ["query { viewer { login } }", "query Q($a: Int) { viewer { login } }", "{ viewer { login } }", "# the board\n  query Board { viewer { login } }"]) {
      await expect(http.graphql(ok), ok).resolves.toEqual(data);
    }
    expect(fetchFn).toHaveBeenCalledTimes(4);
    fetchFn.mockClear();
    for (const bad of ["mutation M { addStar(input: {starrableId: \"x\"}) { clientMutationId } }", "# query\nmutation M { x }", "subscription S { x }", "fragment F on User { login } query Q { viewer { ...F } }", "", "   ",
      // Sentinel round 1 on #46: GraphQL ends a comment at \r too, so this is one mutation.
      "# c\rmutation M\n{ addStar(input: {starrableId: \"x\"}) { clientMutationId } }", "# c\r\nmutation M { x }",
      // A mutation or subscription keyword anywhere is refused, even behind a valid query.
      "query Q { a } mutation M { b }", "query Q { a }\n# x\rsubscription S { b }", "query Q { a } MUTATION M { b }"]) {
      await expect(http.graphql(bad), bad).rejects.toBeInstanceOf(TypeError);
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("validates data with the schema, and a missing data is a bad response", async () => {
    const { http } = client([answer({ data }), answer({ data: { repository: null } }), answer({}), answer({ data: null })]);
    const schema = z.object({ repository: z.object({ issues: z.object({ totalCount: z.number() }) }) });
    expect(await http.graphql(QUERY, {}, { schema })).toEqual(data);
    const wrong = await failure(http.graphql(QUERY, {}, { schema }));
    expect(wrong).toMatchObject({ kind: "bad-response" });
    expect(wrong.message).toContain("repository");
    expect((await failure(http.graphql(QUERY))).kind).toBe("bad-response");
    expect((await failure(http.graphql(QUERY))).kind).toBe("bad-response");
  });

  it("an errors array in a 200 is a failure, even beside partial data: RATE_LIMITED, NOT_FOUND, FORBIDDEN, the rest", async () => {
    const limited = answer({ errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded for user" }] }, { headers: { "x-ratelimit-reset": EPOCH(120) } });
    const { http } = client([
      limited,
      answer({ data, errors: [{ type: "NOT_FOUND", message: "Could not resolve to a Repository private-name" }] }),
      answer({ errors: [{ type: "FORBIDDEN", message: "Resource not accessible by personal access token" }] }),
      answer({ errors: [{ type: "NOT_FOUND" }, { type: "FORBIDDEN" }] }),
      answer({ errors: [{ type: "SERVICE_UNAVAILABLE", message: "secret detail" }, {}] }),
    ]);
    expect(await failure(http.graphql(QUERY))).toMatchObject({ kind: "rate-limited", status: 200, resetAt: "2026-12-11T12:02:00.000Z" });
    const nf = await failure(http.graphql(QUERY));
    expect(nf.kind).toBe("not-found");
    expect(nf.message).not.toContain("private-name");
    expect((await failure(http.graphql(QUERY))).kind).toBe("forbidden");
    expect((await failure(http.graphql(QUERY))).kind).toBe("not-found");
    const other = await failure(http.graphql(QUERY));
    expect(other.kind).toBe("bad-response");
    expect(other.message).toContain("SERVICE_UNAVAILABLE");
    expect(other.message).not.toContain("secret detail");
  });

  it("maps HTTP failures the way REST does: 401, 403, 429 with a reset, 404, 502, network, malformed JSON", async () => {
    const { http } = client([
      { status: 401 },
      { status: 403 },
      { status: 429, headers: { "retry-after": "10" } },
      { status: 404 },
      { status: 502, body: "bad gateway" },
      new TypeError("fetch failed"),
      { body: "<html>" },
    ]);
    expect((await failure(http.graphql(QUERY))).kind).toBe("unauthorized");
    expect((await failure(http.graphql(QUERY))).kind).toBe("forbidden");
    expect(await failure(http.graphql(QUERY))).toMatchObject({ kind: "rate-limited", resetAt: "2026-12-11T12:00:10.000Z" });
    expect((await failure(http.graphql(QUERY))).kind).toBe("not-found");
    expect(await failure(http.graphql(QUERY))).toMatchObject({ kind: "bad-response", status: 502 });
    expect((await failure(http.graphql(QUERY))).kind).toBe("network");
    expect((await failure(http.graphql(QUERY))).kind).toBe("bad-response");
  });

  it("without a token it is unauthorized and sends nothing; the token never shows in an error", async () => {
    const none = client([answer({ data })], { getToken: () => "" });
    expect((await failure(none.http.graphql(QUERY))).kind).toBe("unauthorized");
    expect(none.fetchFn).not.toHaveBeenCalled();

    const { http } = client([new Error(`socket hang up, Authorization: Bearer ${TOKEN}`)]);
    const e = await failure(http.graphql(QUERY));
    expect([e.message, String(e.cause ?? ""), String(e)].join("\n")).not.toContain(TOKEN);
  });

  it("refuses a body over the cap", async () => {
    const { http } = client([answer({ data })], { maxBytes: 20 });
    expect((await failure(http.graphql(QUERY))).kind).toBe("bad-response");
  });
});
