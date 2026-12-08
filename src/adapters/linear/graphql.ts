// One Linear GraphQL request with the War Room's error mapping. Server-only; keys are never logged or echoed.
// Used by SettingsAdapter; LinearAdapter keeps its own copy for now (move it here in a follow-up).
import "server-only";
import { LinearError } from "./linear-adapter";
import type { z } from "zod";
import { errorResponse } from "./schema";

const ENDPOINT = "https://api.linear.app/graphql";
const TIMEOUT_MS = 10_000;

export async function linearRequest(
  fetchFn: typeof fetch,
  key: string,
  query: string,
  variables: Record<string, unknown>,
  /** Every key in play, so none of them can leak through an error. */
  secrets: readonly string[] = [key],
): Promise<unknown> {
  return (await measuredLinearRequest(fetchFn, key, query, variables, secrets)).body;
}

/** A response body plus Linear's reported query cost; no other header leaves this file. */
export interface MeasuredResponse {
  body: unknown;
  /** The `X-Complexity` header as a finite, non-negative number; undefined when absent or garbled. */
  complexity: number | undefined;
}

/** `linearRequest`, also returning the query's complexity as Linear reported it. */
export async function measuredLinearRequest(
  fetchFn: typeof fetch,
  key: string,
  query: string,
  variables: Record<string, unknown>,
  secrets: readonly string[] = [key],
): Promise<MeasuredResponse> {
  const redact = (text: string) => secrets.filter(Boolean).reduce((t, s) => t.split(s).join("[redacted]"), text);
  let res: Response;
  try {
    res = await fetchFn(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: key },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new LinearError("network", "request to Linear failed", { cause: redact(e instanceof Error ? e.message : String(e)) });
  }

  if (res.status === 401 || res.status === 403) throw new LinearError("auth", `Linear rejected the key (HTTP ${res.status})`);
  if (res.status === 429) throw rateLimited(res);

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new LinearError("invalid_response", `response was not JSON (HTTP ${res.status})`);
  }

  const errors = errorResponse.safeParse(body);
  if (errors.success) {
    const codes = errors.data.errors.map((e) => e.extensions?.code ?? "UNKNOWN");
    if (codes.includes("RATELIMITED")) throw rateLimited(res);
    if (codes.includes("AUTHENTICATION_ERROR")) throw new LinearError("auth", "Linear rejected the key");
    throw new LinearError("api", `${codes.join(", ")}: ${redact(errors.data.errors[0]?.message ?? "no message")}`);
  }
  if (!res.ok) throw new LinearError("api", `HTTP ${res.status}`);
  return { body, complexity: complexityOf(res) };
}

function complexityOf(res: Response): number | undefined {
  const raw = res.headers.get("x-complexity");
  if (raw === null || raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function rateLimited(res: Response): LinearError {
  const seconds = Number(res.headers.get("retry-after"));
  return new LinearError("rate_limit", "Linear rate limit reached", {
    ...(Number.isFinite(seconds) && seconds > 0 ? { retryAfterSeconds: seconds } : {}),
  });
}

/** Parses `body` with `schema`, or throws invalid_response naming where the shape broke (never the values). */
export function validated<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const where = parsed.error.issues.slice(0, 3).map((i) => i.path.join(".") || "(root)").join(", ");
  throw new LinearError("invalid_response", `unexpected response shape at ${where}`);
}
