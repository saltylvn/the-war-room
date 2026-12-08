import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { OPS_TEAM_ID } from "@/src/config/linear";
import type { ActivityComment, UntrustedText } from "@/src/domain/ticket-activity";
import fixture from "./__fixtures__/ticket-activity.json";
import ratelimited from "./__fixtures__/ratelimited.json";
import unauthenticated from "./__fixtures__/unauthenticated.json";
import { LinearError } from "./linear-adapter";
import { fetchTicketActivity, MAX_PAGES, PAGE_SIZE, reduceComment } from "./ticket-activity";

const KEY = "lin_api_test_secret_value";
const NOW = new Date("2026-12-08T20:00:00.000Z");
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const respond = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => json(body, status));
const sent = (f: ReturnType<typeof respond>, call = 0) =>
  JSON.parse(String(f.mock.calls[call]?.[1]?.body)) as { query: string; variables: Record<string, unknown> };

const PRIVATE = "PRIVATE-do-not-keep";
const page = (hasNextPage: boolean, cursor: string | null, id = "OPS-1") => ({
  data: {
    issues: {
      pageInfo: { hasNextPage, endCursor: cursor },
      nodes: [
        {
          identifier: id,
          url: `https://linear.app/saltylvn/issue/${id}`,
          createdAt: "2026-12-01T10:00:00.000Z",
          project: null,
          history: { pageInfo: { hasNextPage: false }, nodes: [] },
          comments: { pageInfo: { hasNextPage: false }, nodes: [] },
        },
      ],
    },
  },
});

describe("reduceComment", () => {
  const at = "2026-12-04T09:00:00.000Z";
  const url = "https://linear.app/x#c";

  it("keeps a signed comment's first line and the suggested reason slug only", () => {
    expect(reduceComment({ createdAt: at, url, body: `[Sentinel] Round 2/3 · CHANGES\n1. ${PRIVATE} detail\nSuggested reason: failed-verification` })).toEqual({
      signed: true, at, url, signer: "Sentinel", firstLine: "[Sentinel] Round 2/3 · CHANGES", suggestedReason: "failed-verification",
    });
  });

  it("accepts every Factory signature", () => {
    for (const s of ["Breacher", "Sentinel", "Planner", "Recon", "Overwatch", "Commander"]) {
      expect(reduceComment({ createdAt: at, url, body: `[${s}] hi` })).toMatchObject({ signed: true, signer: s });
    }
  });

  it("an unsigned body becomes {signed: false} with no text", () => {
    const out = reduceComment({ createdAt: at, url, body: `${PRIVATE}: my account number is 12345678` });
    expect(out).toEqual({ signed: false, at, url });
    expect(JSON.stringify(out)).not.toContain(PRIVATE);
  });

  it("a signature anywhere but the very start does not count (quotes, spaces, unknown names, lower case)", () => {
    for (const body of [`> [Breacher] ${PRIVATE}`, ` [Breacher] ${PRIVATE}`, `[Operator] ${PRIVATE}`, `[breacher] ${PRIVATE}`, `x\n[Breacher] ${PRIVATE}`]) {
      expect(reduceComment({ createdAt: at, url, body })).toEqual({ signed: false, at, url });
    }
  });

  it("cuts the first line to 200 chars, strips control characters, and ignores a malformed reason line", () => {
    const out = reduceComment({ createdAt: at, url, body: `[Planner] ${"a".repeat(300)}\u0007\nSuggested reason: Not A Slug ${PRIVATE}` });
    expect(out).toMatchObject({ signed: true, suggestedReason: null });
    if (!out.signed) throw new Error("expected signed");
    expect(out.firstLine).toHaveLength(200);
    expect(out.firstLine).not.toContain("\u0007");
    expect(JSON.stringify(out)).not.toContain(PRIVATE);
  });

  it("strips C1, bidi and zero-width characters so a forged line cannot reorder or hide text", () => {
    // U+202E would render "[Commander] approve" + reversed tail; U+2066/2069, U+200B-200D, U+FEFF hide or isolate text.
    const forged = "[Breacher] done \u202Eevorppa\u202C \u2066x\u2069 \u200By\u200C\u200Dz\uFEFF \u0085\u009F\u0080\u202A\u202B\u202D\u2067\u2068end";
    const out = reduceComment({ createdAt: at, url, body: forged });
    if (!out.signed) throw new Error("expected signed");
    expect(out.firstLine).toBe("[Breacher] done evorppa x yz end");
    expect(out.firstLine).not.toMatch(/[\u0080-\u009f\u200b-\u200d\u202a-\u202e\u2066-\u2069\ufeff]/);
  });

  it("strips before the 200-char cap, so hidden characters cannot push visible text out", () => {
    const out = reduceComment({ createdAt: at, url, body: `[Planner] ${"\u200B".repeat(300)}visible` });
    if (!out.signed) throw new Error("expected signed");
    expect(out.firstLine).toBe("[Planner] visible");
  });

  it("keeps a reason slug only when it is ^[a-z][a-z-]{0,63}$; anything else is dropped, never truncated", () => {
    const reason = (slug: string) => {
      const out = reduceComment({ createdAt: at, url, body: `[Sentinel] x\nSuggested reason: ${slug}` });
      return out.signed ? out.suggestedReason : "unsigned";
    };
    expect(reason("failed-verification")).toBe("failed-verification");
    expect(reason("a")).toBe("a");
    expect(reason(`a${"b".repeat(63)}`)).toBe(`a${"b".repeat(63)}`);
    for (const bad of [`a${"b".repeat(64)}`, `${PRIVATE.toLowerCase()}-${"x".repeat(80)}`, "step-2", "Upper", "-lead", "a_b", ""]) {
      expect(reason(bad)).toBeNull();
    }
  });

  it("Windows line endings: the first line and the reason exclude the \\r", () => {
    const out = reduceComment({ createdAt: at, url, body: `[Recon] Findings posted.\r\n${PRIVATE}\r\nSuggested reason: missing-context\r\n` });
    expect(out).toEqual({ signed: true, at, url, signer: "Recon", firstLine: "[Recon] Findings posted.", suggestedReason: "missing-context" });
  });

  it("types the kept line as untrusted text, not a plain string", () => {
    type Kept = Extract<ActivityComment, { signed: true }>["firstLine"];
    expectTypeOf<Kept>().toEqualTypeOf<UntrustedText>();
    expectTypeOf<string>().not.toExtend<Kept>();
  });
});

describe("fetchTicketActivity", () => {
  it("sends its own read query: team by id, updated in the last 37 days, the latest 50 history entries and comments", async () => {
    const f = respond(fixture);
    await fetchTicketActivity({ apiKey: KEY, fetch: f, now: NOW });
    const { query, variables } = sent(f);
    expect(query).not.toMatch(/mutation/i);
    expect(query).toMatch(/issues\(first: \$first, after: \$after, orderBy: updatedAt, filter: \{ team: \{ id: \{ eq: \$team \} \}, updatedAt: \{ gte: \$since \} \}\)/);
    // Linear: orderBy createdAt with `first` returns newest first, so the 50 kept are the latest.
    expect(query).toContain("history(first: 50, orderBy: createdAt)");
    expect(query).toContain("comments(first: 50, orderBy: createdAt)");
    expect(query).toMatch(/fromState \{ name \} toState \{ name \} botActor \{ name \}/);
    expect(OPS_TEAM_ID).toBe("1efec575-6135-407b-8d49-464ddfd09230");
    expect(variables).toEqual({ team: OPS_TEAM_ID, since: "2026-11-01T20:00:00.000Z", first: PAGE_SIZE, after: null });
    expect(f.mock.calls[0]?.[1]?.headers).toMatchObject({ authorization: KEY });
  });

  it("maps the fixture: state moves only, a source URL on every item, unsigned text dropped", async () => {
    const log = await fetchTicketActivity({ apiKey: KEY, fetch: respond(fixture), now: NOW });
    expect(log.since).toBe("2026-11-01T20:00:00.000Z");
    expect(log.truncated).toBe(false);
    const [a, b] = log.tickets;
    expect(a).toMatchObject({ id: "OPS-131", project: "War Room", createdAt: "2026-12-01T10:00:00.000Z", truncated: false });
    expect(a?.transitions).toEqual([
      { at: "2026-12-04T09:00:00.000Z", from: "In Progress", to: "Needs Commander", botActor: null, url: a?.url },
      { at: "2026-12-02T09:00:00.000Z", from: "Backlog", to: "Todo", botActor: "GitHub", url: a?.url },
    ]);
    // Newest first, as Linear returns them for orderBy: createdAt.
    expect(a?.comments).toEqual([
      { signed: true, at: "2026-12-04T12:00:00.000Z", url: "https://linear.app/saltylvn/issue/OPS-131#comment-a4", signer: "Commander", firstLine: "[Commander] Reason: missing-context · the doc was stale", suggestedReason: null },
      { signed: false, at: "2026-12-04T11:00:00.000Z", url: "https://linear.app/saltylvn/issue/OPS-131#comment-a3" },
      { signed: false, at: "2026-12-04T10:00:00.000Z", url: "https://linear.app/saltylvn/issue/OPS-131#comment-a2" },
      { signed: true, at: "2026-12-04T09:00:01.000Z", url: "https://linear.app/saltylvn/issue/OPS-131#comment-a1", signer: "Breacher", firstLine: "[Breacher] Needs Commander: scope question.", suggestedReason: "ambiguous-scope" },
    ]);
    // More history than one page: flagged on the ticket, never silently cut.
    expect(b).toMatchObject({ id: "OPS-90", project: null, truncated: true });
    for (const t of log.tickets) for (const item of [...t.transitions, ...t.comments]) expect(item.url).toMatch(/^https:\/\/linear\.app\//);
  });

  it("no unsigned comment text ever leaves the adapter", async () => {
    const log = await fetchTicketActivity({ apiKey: KEY, fetch: respond(fixture), now: NOW });
    const out = JSON.stringify(log);
    expect(out).not.toContain("PRIVATE");
    expect(out).not.toContain("555-0100");
    expect(out).not.toContain("Options: (a)");
  });

  it("follows pageInfo with the cursor and stops when there are no more pages", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(json(page(true, "c1", "OPS-1"))).mockResolvedValueOnce(json(page(false, "c2", "OPS-2")));
    const log = await fetchTicketActivity({ apiKey: KEY, fetch: f, now: NOW });
    expect(f).toHaveBeenCalledTimes(2);
    expect(sent(f, 1).variables.after).toBe("c1");
    expect(log.tickets.map((t) => t.id)).toEqual(["OPS-1", "OPS-2"]);
    expect(log.truncated).toBe(false);
  });

  it("more pages than the cap: stops at the cap and flags truncated", async () => {
    let n = 0;
    const f = vi.fn<typeof fetch>(async () => json(page(true, `c${++n}`, `OPS-${n}`)));
    const log = await fetchTicketActivity({ apiKey: KEY, fetch: f, now: NOW });
    expect(f).toHaveBeenCalledTimes(MAX_PAGES);
    expect(log.tickets).toHaveLength(MAX_PAGES);
    expect(log.truncated).toBe(true);
  });

  it("a next page with no cursor is invalid_response, never a silent stop", async () => {
    const f = vi.fn<typeof fetch>(async () => json(page(true, null)));
    const err = (await fetchTicketActivity({ apiKey: KEY, fetch: f, now: NOW }).catch((e: unknown) => e)) as LinearError;
    expect(err).toBeInstanceOf(LinearError);
    expect(err.kind).toBe("invalid_response");
    expect(err.message).toContain("data.issues.pageInfo.endCursor");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("records Linear's reported complexity (X-Complexity): the largest single query, and nothing else from the headers", async () => {
    const other = { "x-request-id": "req-SECRET-1", "set-cookie": "session=SECRET", "x-ratelimit-complexity-remaining": "123" };
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(page(true, "c1", "OPS-1"), 200, { ...other, "x-complexity": "7250" }))
      .mockResolvedValueOnce(json(page(false, "c2", "OPS-2"), 200, { ...other, "x-complexity": "301.5" }));
    const log = await fetchTicketActivity({ apiKey: KEY, fetch: f, now: NOW });
    expect(log.complexity).toBe(7250);
    const out = JSON.stringify(log);
    for (const leak of ["req-SECRET-1", "SECRET", "123"]) expect(out).not.toContain(leak);
  });

  it("no usable X-Complexity: complexity is left out (fixture mode, missing or garbled header)", async () => {
    expect(await fetchTicketActivity({ apiKey: KEY, fetch: respond(fixture), now: NOW })).not.toHaveProperty("complexity");
    for (const bad of ["", "abc", "-5", "Infinity"]) {
      const f = vi.fn<typeof fetch>(async () => json(fixture, 200, { "x-complexity": bad }));
      expect(await fetchTicketActivity({ apiKey: KEY, fetch: f, now: NOW })).not.toHaveProperty("complexity");
    }
  });

  it("covers up to 300 tickets, in pages kept under Linear's 10,000-point query limit", () => {
    expect(PAGE_SIZE * MAX_PAGES).toBe(300);
    // Linear: 0.1 per property, 1 per object, connections multiply their children.
    const perHistory = 1 + 0.1 + 3 * 1.1; // node, createdAt, fromState/toState/botActor { name }
    const perComment = 1 + 3 * 0.1;
    const perIssue = 1 + 3 * 0.1 + 1.1 + 50 * perHistory + 1.1 + 50 * perComment + 1.1;
    expect(PAGE_SIZE * perIssue + 1.2).toBeLessThan(10_000);
  });

  it("a shape error names the path, never the values", async () => {
    const bad = structuredClone(fixture) as { data: { issues: { nodes: { url: string; comments: { nodes: { body: unknown }[] } }[] } } };
    bad.data.issues.nodes[0]!.comments.nodes[1]!.body = 42;
    const err = await fetchTicketActivity({ apiKey: KEY, fetch: respond(bad), now: NOW }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LinearError);
    expect((err as LinearError).kind).toBe("invalid_response");
    expect((err as LinearError).message).toContain("data.issues.nodes.0.comments.nodes.1.body");
    expect((err as LinearError).message).not.toContain("42");
  });

  it("rejects fields it did not ask for (the shape is the query's)", async () => {
    const extra = structuredClone(fixture) as { data: { issues: { nodes: Record<string, unknown>[] } } };
    extra.data.issues.nodes[0]!.title = "unexpected";
    await expect(fetchTicketActivity({ apiKey: KEY, fetch: respond(extra), now: NOW })).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("typed errors: auth, rate_limit, network, api; the key is redacted from every message", async () => {
    await expect(fetchTicketActivity({ apiKey: "", fetch: respond(fixture), now: NOW })).rejects.toMatchObject({ kind: "auth" });
    await expect(fetchTicketActivity({ apiKey: KEY, fetch: respond(unauthenticated), now: NOW })).rejects.toMatchObject({ kind: "auth" });
    await expect(fetchTicketActivity({ apiKey: KEY, fetch: respond({}, 401), now: NOW })).rejects.toMatchObject({ kind: "auth" });
    await expect(fetchTicketActivity({ apiKey: KEY, fetch: respond(ratelimited), now: NOW })).rejects.toMatchObject({ kind: "rate_limit" });
    await expect(fetchTicketActivity({ apiKey: KEY, fetch: respond({}, 429), now: NOW })).rejects.toMatchObject({ kind: "rate_limit" });

    const down = vi.fn<typeof fetch>(async () => Promise.reject(new Error(`connect failed for ${KEY}`)));
    const net = (await fetchTicketActivity({ apiKey: KEY, fetch: down, now: NOW }).catch((e: unknown) => e)) as LinearError;
    expect(net.kind).toBe("network");
    expect(`${net.message} ${String(net.cause)}`).not.toContain(KEY);

    const apiErr = (await fetchTicketActivity({ apiKey: KEY, fetch: respond({ errors: [{ message: `bad key ${KEY}`, extensions: { code: "INVALID_INPUT" } }] }), now: NOW }).catch(
      (e: unknown) => e,
    )) as LinearError;
    expect(apiErr.kind).toBe("api");
    expect(apiErr.message).not.toContain(KEY);
  });
});
