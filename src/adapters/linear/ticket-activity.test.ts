import { describe, expect, it, vi } from "vitest";
import fixture from "./__fixtures__/ticket-activity.json";
import ratelimited from "./__fixtures__/ratelimited.json";
import unauthenticated from "./__fixtures__/unauthenticated.json";
import { LinearError } from "./linear-adapter";
import { fetchTicketActivity, MAX_PAGES, PAGE_SIZE, reduceComment } from "./ticket-activity";

const KEY = "lin_api_test_secret_value";
const NOW = new Date("2026-12-08T20:00:00.000Z");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const respond = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => json(body, status));
const sent = (f: ReturnType<typeof respond>, call = 0) =>
  JSON.parse(String(f.mock.calls[call]?.[1]?.body)) as { query: string; variables: Record<string, unknown> };

const PRIVATE = "PRIVATE-do-not-keep";
const page = (hasNextPage: boolean, cursor: string, id = "OPS-1") => ({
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
});

describe("fetchTicketActivity", () => {
  it("sends its own read query: team by id, updated in the last 37 days, history and comments 50 each", async () => {
    const f = respond(fixture);
    await fetchTicketActivity({ apiKey: KEY, fetch: f, now: NOW });
    const { query, variables } = sent(f);
    expect(query).not.toMatch(/mutation/i);
    expect(query).toMatch(/issues\(first: \$first, after: \$after, orderBy: updatedAt, filter: \{ team: \{ id: \{ eq: \$team \} \}, updatedAt: \{ gte: \$since \} \}\)/);
    expect(query).toContain("history(first: 50)");
    expect(query).toContain("comments(first: 50)");
    expect(query).toMatch(/fromState \{ name \} toState \{ name \} botActor \{ name \}/);
    expect(variables).toEqual({ team: "1efec575-6135-407b-8d49-464ddfd09230", since: "2026-11-01T20:00:00.000Z", first: PAGE_SIZE, after: null });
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
    expect(a?.comments).toEqual([
      { signed: true, at: "2026-12-04T09:00:01.000Z", url: "https://linear.app/saltylvn/issue/OPS-131#comment-a1", signer: "Breacher", firstLine: "[Breacher] Needs Commander: scope question.", suggestedReason: "ambiguous-scope" },
      { signed: false, at: "2026-12-04T10:00:00.000Z", url: "https://linear.app/saltylvn/issue/OPS-131#comment-a2" },
      { signed: false, at: "2026-12-04T11:00:00.000Z", url: "https://linear.app/saltylvn/issue/OPS-131#comment-a3" },
      { signed: true, at: "2026-12-04T12:00:00.000Z", url: "https://linear.app/saltylvn/issue/OPS-131#comment-a4", signer: "Commander", firstLine: "[Commander] Reason: missing-context · the doc was stale", suggestedReason: null },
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
