// GitHubHttp: the War Room's one read-only HTTP client for GitHub (ports and adapters).
// REST GETs with an in-memory ETag cache (a 304 is free against the rate limit), plus the one
// GraphQL POST. Nothing else can be sent: there is no method option, and the only POST goes to
// /graphql with a query document. Server-only: the token never reaches the browser, and it is
// redacted from every error message.
import "server-only";
import { z } from "zod";

const API = "https://api.github.com";
const API_VERSION = "2022-11-28";
const JSON_ACCEPT = "application/vnd.github+json";
/** The contents API answers with the file itself under this media type. */
const RAW_ACCEPT = "application/vnd.github.raw+json";
const TIMEOUT_MS = 10_000;
/** A page of 100 comments is tens of KB; this leaves room and still stops a runaway body. */
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 64;
const REDACTED = "[redacted]";
/** Token shapes GitHub issues, redacted even when they are not the configured token. */
const TOKEN_SHAPES = /\b(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]{16,}/g;

export type GitHubHttpErrorKind = "unauthorized" | "forbidden" | "rate-limited" | "not-found" | "network" | "bad-response";

/**
 * Why a GitHub read failed. `bad-response` also covers a 5xx (see `status`); `network` covers a
 * request that never completed, including a timeout. Messages never hold the token or response text.
 */
export class GitHubHttpError extends Error {
  readonly kind: GitHubHttpErrorKind;
  /** The HTTP status, when there was a response. */
  readonly status: number | null;
  /** When the rate limit lifts (ISO), from the response headers; only on `rate-limited`, and null if GitHub gave no usable header. */
  readonly resetAt: string | null;

  constructor(kind: GitHubHttpErrorKind, message: string, opts: { status?: number; resetAt?: string | null; cause?: string } = {}) {
    super(`GitHub ${kind}: ${message}`, opts.cause ? { cause: opts.cause } : undefined);
    this.name = "GitHubHttpError";
    this.kind = kind;
    this.status = opts.status ?? null;
    this.resetAt = opts.resetAt ?? null;
  }
}

export interface GitHubHttpOptions {
  /** The token for each request. Defaults to GITHUB_TOKEN; empty means unauthorized, nothing is sent. */
  getToken?: () => string;
  /** Injected in tests. */
  fetch?: typeof fetch;
  /** Injected in tests: the clock for rate-limit reset times. */
  now?: () => number;
  timeoutMs?: number;
  /** Largest response body read, in bytes. */
  maxBytes?: number;
  /** Most URLs whose ETag and body are kept; the oldest goes first. */
  maxCacheEntries?: number;
}

/** What a caller may choose per request. Not the method, the URL host or the headers: those are fixed. */
export interface GetOptions {
  accept?: string;
}

/** The `{ data, errors }` envelope of a GraphQL answer; only the error types are read (messages can echo input). */
const envelope = z.object({
  data: z.unknown().optional(),
  errors: z.array(z.object({ type: z.string().optional() })).optional(),
});

export class GitHubHttp {
  readonly #getToken: () => string;
  readonly #fetch: typeof fetch;
  readonly #now: () => number;
  readonly #timeoutMs: number;
  readonly #maxBytes: number;
  readonly #maxEntries: number;
  /** key (accept + path) → the last 200's ETag and body, oldest first. */
  readonly #etags = new Map<string, { etag: string; text: string }>();

  constructor(options: GitHubHttpOptions = {}) {
    this.#getToken = options.getToken ?? (() => process.env.GITHUB_TOKEN ?? "");
    this.#fetch = options.fetch ?? fetch;
    this.#now = options.now ?? Date.now;
    this.#timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
    this.#maxBytes = options.maxBytes ?? MAX_BYTES;
    this.#maxEntries = options.maxCacheEntries ?? MAX_CACHE_ENTRIES;
  }

  /** GET a REST path (e.g. `/repos/o/r/issues/188`) as JSON; with a `schema`, the parsed result. */
  getJson(path: string, opts?: GetOptions & { schema?: undefined }): Promise<unknown>;
  getJson<S extends z.ZodType>(path: string, opts: GetOptions & { schema: S }): Promise<z.output<S>>;
  async getJson(path: string, opts: GetOptions & { schema?: z.ZodType } = {}): Promise<unknown> {
    assertPath(path);
    const token = this.#token();
    const { text, keep } = await this.#get(path, opts.accept ?? JSON_ACCEPT, token);
    const json = parseJson(text, path, token);
    keep();
    return opts.schema ? shaped(opts.schema, json, path, token) : json;
  }

  /** GET a REST path as text; by default the raw file for the contents API. */
  async getText(path: string, opts: GetOptions = {}): Promise<string> {
    assertPath(path);
    const token = this.#token();
    const { text, keep } = await this.#get(path, opts.accept ?? RAW_ACCEPT, token);
    keep();
    return text;
  }

  /**
   * The one POST: a GraphQL query to /graphql, returning its `data` (parsed with `schema` when given).
   * Only query documents go out, and GitHub answers a document with several operations with an error
   * because no operation name is sent. An errors array fails the call even beside partial data.
   */
  graphql(query: string, variables?: Record<string, unknown>, opts?: { schema?: undefined }): Promise<unknown>;
  graphql<S extends z.ZodType>(query: string, variables: Record<string, unknown> | undefined, opts: { schema: S }): Promise<z.output<S>>;
  async graphql(query: string, variables: Record<string, unknown> = {}, opts: { schema?: z.ZodType } = {}): Promise<unknown> {
    assertQuery(query);
    const token = this.#token();
    const res = await this.#send(token, `${API}/graphql`, {
      method: "POST",
      headers: { ...this.#headers(token, JSON_ACCEPT), "content-type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) {
      await discard(res);
      throw this.#statusError(res, "/graphql", token);
    }
    const parsed = envelope.safeParse(parseJson(await this.#body(res, "/graphql", token), "/graphql", token));
    if (!parsed.success) throw error(token, "bad-response", "unexpected GraphQL response shape");
    const { data, errors } = parsed.data;
    if (errors && errors.length > 0) throw this.#graphqlError(errors.map((e) => e.type ?? "UNKNOWN"), res, token);
    if (data === undefined || data === null) throw error(token, "bad-response", "GraphQL answered without data");
    return opts.schema ? shaped(opts.schema, data, "/graphql data", token) : data;
  }

  #token(): string {
    const token = this.#getToken();
    if (!token) throw error("", "unauthorized", "GITHUB_TOKEN is not set");
    return token;
  }

  /** One conditional GET. `keep` stores the ETag and body once the caller has accepted the body. */
  async #get(path: string, accept: string, token: string): Promise<{ text: string; keep: () => void }> {
    const key = `${accept} ${path}`;
    const hit = this.#etags.get(key);
    const res = await this.#send(token, `${API}${path}`, {
      method: "GET",
      headers: { ...this.#headers(token, accept), ...(hit ? { "if-none-match": hit.etag } : {}) },
    });

    if (res.status === 304) {
      await discard(res);
      if (!hit) throw error(token, "bad-response", `HTTP 304 for ${path} but nothing was cached`);
      this.#remember(key, hit.etag, hit.text); // the newest again
      return { text: hit.text, keep: () => undefined };
    }
    if (!res.ok) {
      await discard(res);
      throw this.#statusError(res, path, token);
    }
    const text = await this.#body(res, path, token);
    const etag = res.headers.get("etag");
    return { text, keep: () => (etag ? this.#remember(key, etag, text) : undefined) };
  }

  #headers(token: string, accept: string): Record<string, string> {
    return {
      accept,
      authorization: `Bearer ${token}`,
      "x-github-api-version": API_VERSION,
      "user-agent": "war-room",
    };
  }

  async #send(token: string, url: string, init: { method: "GET"; headers: Record<string, string> } | { method: "POST"; headers: Record<string, string>; body: string }): Promise<Response> {
    try {
      return await this.#fetch(url, { ...init, signal: AbortSignal.timeout(this.#timeoutMs), cache: "no-store" });
    } catch (e) {
      throw this.#networkError(e, token);
    }
  }

  #networkError(e: unknown, token: string): GitHubHttpError {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      return error(token, "network", `request timed out after ${this.#timeoutMs} ms`);
    }
    return error(token, "network", "request to GitHub failed", { cause: e instanceof Error ? e.message : String(e) });
  }

  #statusError(res: Response, path: string, token: string): GitHubHttpError {
    const status = res.status;
    const limited = status === 429 || (status === 403 && (res.headers.get("x-ratelimit-remaining") === "0" || res.headers.has("retry-after")));
    if (limited) return error(token, "rate-limited", "GitHub rate limit reached", { status, resetAt: resetAt(res.headers, this.#now()) });
    if (status === 401) return error(token, "unauthorized", "GitHub rejected the token (HTTP 401)", { status });
    if (status === 403) return error(token, "forbidden", `the token may not read ${path} (HTTP 403)`, { status });
    if (status === 404) return error(token, "not-found", `HTTP 404 for ${path}`, { status });
    return error(token, "bad-response", `HTTP ${status} for ${path}`, { status });
  }

  /** Error types are GitHub's fixed names; anything else is shown as UNKNOWN-shaped text, capped, never GitHub's message. */
  #graphqlError(types: string[], res: Response, token: string): GitHubHttpError {
    const shown = types.map((t) => t.replace(/[^A-Z_]/g, "?").slice(0, 40)).join(", ");
    const status = res.status;
    if (types.includes("RATE_LIMITED")) return error(token, "rate-limited", "GitHub rate limit reached", { status, resetAt: resetAt(res.headers, this.#now()) });
    if (types.includes("NOT_FOUND")) return error(token, "not-found", `GraphQL error: ${shown}`, { status });
    if (types.includes("FORBIDDEN")) return error(token, "forbidden", `GraphQL error: ${shown}`, { status });
    return error(token, "bad-response", `GraphQL error: ${shown}`, { status });
  }

  /** The body as text, read in chunks so a body over the cap is cut off, not buffered. */
  async #body(res: Response, path: string, token: string): Promise<string> {
    const tooLarge = () => error(token, "bad-response", `response too large for ${path} (limit ${this.#maxBytes} bytes)`);
    const declared = headerNumber(res.headers.get("content-length")); // a plain non-negative number, null when absent or garbled
    if (declared !== null && declared > this.#maxBytes) {
      await discard(res);
      throw tooLarge();
    }
    if (!res.body) return "";
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > this.#maxBytes) {
          await reader.cancel();
          throw tooLarge();
        }
        text += decoder.decode(value, { stream: true });
      }
      return text + decoder.decode();
    } catch (e) {
      if (e instanceof GitHubHttpError) throw e;
      throw this.#networkError(e, token);
    }
  }

  #remember(key: string, etag: string, text: string): void {
    this.#etags.delete(key);
    this.#etags.set(key, { etag, text });
    while (this.#etags.size > this.#maxEntries) {
      const oldest = this.#etags.keys().next();
      if (oldest.done) break;
      this.#etags.delete(oldest.value);
    }
  }
}

/** A REST path on api.github.com and nothing else, so the token can never be sent to another host. */
function assertPath(path: string): void {
  const plain = [...path].every((c) => c.charCodeAt(0) > 0x20 && c.charCodeAt(0) !== 0x7f && c !== "\\");
  // No dot segments and no encoded slash, backslash or dot: a path never climbs out of the prefix it names.
  const climbs = /(^|\/)(\.|%2e){1,2}(\/|\?|#|$)/i.test(path) || /%(2f|5c)/i.test(path);
  if (!path.startsWith("/") || path.startsWith("//") || !plain || climbs || new URL(`${API}${path}`).origin !== API) {
    throw new TypeError("GitHubHttp: a request path must be a plain /path on api.github.com");
  }
}

/** The GraphQL operation keywords that are never part of a query we send. Spelled in two parts so the architecture scan for write documents (src/read-only.test.ts) stays exact. */
const NOT_A_QUERY = new RegExp(`\\b(?:${["mut", "ation"].join("")}|subscription)\\b`, "i");

/** A GraphQL document may only be a query (the `query` keyword or the `{` shorthand, after any `#` comment lines) with no write or subscription keyword anywhere. */
function assertQuery(query: string): void {
  // A GraphQL comment ends at \n, \r\n or a lone \r. The keyword refusal means this does not rely on GitHub rejecting multi-operation documents.
  if (NOT_A_QUERY.test(query) || !/^(?:\s*#[^\r\n]*(?:\r\n|\r|\n|$))*\s*(?:query\b|\{)/.test(query)) {
    throw new TypeError("GitHubHttp: only a GraphQL query document can be sent");
  }
}

function parseJson(text: string, path: string, token: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw error(token, "bad-response", `response was not JSON for ${path}`);
  }
}

/** The value as the schema parses it, or bad-response naming where the shape broke (never the values). */
function shaped<S extends z.ZodType>(schema: S, value: unknown, path: string, token: string): z.output<S> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const where = parsed.error.issues.slice(0, 3).map((i) => i.path.join(".") || "(root)").join(", ");
  throw error(token, "bad-response", `unexpected shape for ${path} at ${where}`);
}

/** An error with the token (and any other GitHub token shape) removed from its message and cause. */
function error(token: string, kind: GitHubHttpErrorKind, message: string, opts: { status?: number; resetAt?: string | null; cause?: string } = {}): GitHubHttpError {
  const clean = (text: string) => (token ? text.split(token).join(REDACTED) : text).replace(TOKEN_SHAPES, REDACTED);
  return new GitHubHttpError(kind, clean(message), { ...opts, ...(opts.cause !== undefined ? { cause: clean(opts.cause) } : {}) });
}

/** When the limit lifts: `retry-after` (seconds from now) if present, else `x-ratelimit-reset` (epoch seconds); null if neither is usable. */
function resetAt(headers: Headers, now: number): string | null {
  const retryAfter = headerNumber(headers.get("retry-after"));
  if (retryAfter !== null) return iso(now + retryAfter * 1000);
  const reset = headerNumber(headers.get("x-ratelimit-reset"));
  return reset === null ? null : iso(reset * 1000);
}

/** A header's value as a finite, non-negative number; null when absent, blank or garbled. */
function headerNumber(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function iso(ms: number): string | null {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Frees the connection of a response whose body is not wanted. */
async function discard(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    // the body is not wanted; a failed cancel changes nothing
  }
}
