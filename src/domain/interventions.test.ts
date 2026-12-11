import { describe, expect, it } from "vitest";
import { reduceComment } from "@/src/adapters/github/comments";
import { commit, mergedPr, move, NOW, signed, t, ticket, ticketUrl, unsigned } from "./__fixtures__/interventions";
import { type Intervention, interventions, INTERVENTION_REASONS } from "./interventions";

const only = (xs: Intervention[]) => {
  expect(xs).toHaveLength(1);
  return xs[0]!;
};

describe("interventions: triggers (design doc 3.1)", () => {
  it("a ticket with no events gives none", () => {
    const quiet = ticket("OPS-1", [move("OPS-1", t(0), "Todo", "In Progress"), move("OPS-1", t(30), "In Progress", "In Review")], [
      signed("Breacher", "[Breacher] Started. Branch x.", t(1)),
    ]);
    expect(interventions({ activity: [quiet], merged: [], now: NOW }).items).toEqual([]);
  });

  it("entering Needs Commander is one event, sourced to the escalation comment", () => {
    const esc = signed("Breacher", "[Breacher] Needs Commander: pick an option", t(1), "ambiguous-scope");
    const tk = ticket("OPS-2", [move("OPS-2", t(0), "In Progress", "Needs Commander")], [esc]);
    expect(only(interventions({ activity: [tk], merged: [], now: NOW }).items)).toEqual({
      ticket: "OPS-2",
      at: t(0),
      trigger: "needs-commander",
      reason: "ambiguous-scope",
      reasonFrom: "suggested",
      sourceUrl: esc.url,
      mergedByUnknown: false,
      authorUnknown: false,
      commitsUnknown: false,
      historyTruncated: false,
      reasonVerified: false,
    });
  });

  it("Backlog → Todo is an approval with the default reason", () => {
    const tk = ticket("OPS-3", [move("OPS-3", t(0), "Backlog", "Todo")]);
    expect(only(interventions({ activity: [tk], merged: [], now: NOW }).items)).toMatchObject({
      trigger: "approved",
      reason: "deliberate-approval",
      reasonFrom: "default",
      sourceUrl: ticketUrl("OPS-3"),
    });
  });

  it("skips Backlog → Todo when an Express auto-approval line is within 5 minutes", () => {
    const tk = ticket("OPS-4", [move("OPS-4", t(0), "Backlog", "Todo")], [signed("Overwatch", "[Overwatch] Auto-approved (Express)", t(4))]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items).toEqual([]);
  });

  it("keeps Backlog → Todo when the Express line is more than 5 minutes away or not Overwatch's", () => {
    const late = ticket("OPS-5", [move("OPS-5", t(0), "Backlog", "Todo")], [signed("Overwatch", "[Overwatch] Auto-approved (Express)", t(6))]);
    const wrongSigner = ticket("OPS-6", [move("OPS-6", t(0), "Backlog", "Todo")], [
      signed("Breacher", "[Breacher] [Overwatch] Auto-approved (Express)", t(1)),
    ]);
    expect(interventions({ activity: [late, wrongSigner], merged: [], now: NOW }).items.map((i) => i.trigger)).toEqual(["approved", "approved"]);
  });

  it("a merged Factory PR is an event; until OPS-132 says who merged, it is flagged mergedByUnknown", () => {
    const pr = mergedPr(41, 7, t(10), { mergedByAgent: null });
    expect(only(interventions({ activity: [], merged: [pr], now: NOW }).items)).toEqual({
      ticket: "OPS-7",
      at: t(10),
      trigger: "pr-merged",
      reason: "deliberate-approval",
      reasonFrom: "default",
      sourceUrl: pr.url,
      mergedByUnknown: true,
      authorUnknown: false,
      commitsUnknown: false,
      historyTruncated: false,
      reasonVerified: false,
    });
  });

  it("an agent merge (auto-merge) is not an intervention; a person's merge is, unflagged", () => {
    const byAgent = mergedPr(42, 8, t(10), { mergedByAgent: true });
    const byPerson = mergedPr(43, 9, t(10), { mergedByAgent: false });
    expect(interventions({ activity: [], merged: [byAgent, byPerson], now: NOW }).items).toEqual([
      expect.objectContaining({ ticket: "OPS-9", trigger: "pr-merged", mergedByUnknown: false }),
    ]);
  });

  it("ignores PRs whose branch is not a Factory branch", () => {
    const other = mergedPr(44, 10, t(10), { branch: "feature/thing", commits: [commit(t(1), false)] });
    expect(interventions({ activity: [], merged: [other], now: NOW }).items).toEqual([]);
  });

  it("a non-agent commit on a Factory PR is an event; agent commits are not", () => {
    const human = commit(t(3), false, "abc");
    const pr = mergedPr(45, 11, t(100), { mergedByAgent: true, commits: [commit(t(1), true), human] });
    expect(only(interventions({ activity: [], merged: [pr], now: NOW }).items)).toMatchObject({
      ticket: "OPS-11",
      at: t(3),
      trigger: "non-agent-commit",
      reason: "unexplained",
      reasonFrom: "none",
      sourceUrl: human.url,
      authorUnknown: false,
    });
  });

  it("several non-agent commits on one PR within 15 minutes are one event", () => {
    const pr = mergedPr(46, 12, t(200), {
      mergedByAgent: true,
      commits: [commit(t(0), false, "a"), commit(t(5), false, "b"), commit(t(14), false, "c"), commit(t(16), false, "d")],
    });
    expect(interventions({ activity: [], merged: [pr], now: NOW }).items.map((i) => i.at)).toEqual([t(0), t(16)]);
  });

  it("a commit with an unknown author counts as non-agent and is flagged authorUnknown", () => {
    const pr = mergedPr(47, 13, t(100), { mergedByAgent: true, commits: [commit(t(1), null)] });
    expect(only(interventions({ activity: [], merged: [pr], now: NOW }).items)).toMatchObject({ trigger: "non-agent-commit", authorUnknown: true });
  });

  it("an unsigned comment while the ticket is not in Needs Commander is an event", () => {
    const c = unsigned(t(5));
    const tk = ticket("OPS-14", [move("OPS-14", t(0), "Todo", "In Progress")], [c]);
    expect(only(interventions({ activity: [tk], merged: [], now: NOW }).items)).toMatchObject({
      trigger: "unsigned-comment",
      at: t(5),
      reason: "unexplained",
      reasonFrom: "none",
      sourceUrl: c.url,
    });
  });

  it("unsigned comments inside a Needs Commander stay belong to that escalation (no second event)", () => {
    const tk = ticket(
      "OPS-15",
      [move("OPS-15", t(0), "In Review", "Needs Commander"), move("OPS-15", t(60), "Needs Commander", "In Review")],
      [unsigned(t(10)), unsigned(t(30)), unsigned(t(61))],
    );
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items.map((i) => [i.trigger, i.at])).toEqual([
      ["needs-commander", t(0)],
      ["unsigned-comment", t(61)],
    ]);
  });

  it("reads the state before the oldest kept transition from its `from` (truncated history)", () => {
    const tk = ticket("OPS-16", [move("OPS-16", t(60), "Needs Commander", "Todo")], [unsigned(t(10))]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items).toEqual([]);
  });

  it("Done → any other state is an event; Done → Done and Canceled → Todo are not", () => {
    const tk = ticket("OPS-17", [move("OPS-17", t(0), "In Review", "Done"), move("OPS-17", t(30), "Done", "In Progress")]);
    const other = ticket("OPS-18", [move("OPS-18", t(0), "Canceled", "Backlog")]);
    expect(only(interventions({ activity: [tk, other], merged: [], now: NOW }).items)).toMatchObject({
      ticket: "OPS-17",
      trigger: "reopened",
      reason: "unexplained",
      reasonFrom: "none",
      sourceUrl: ticketUrl("OPS-17"),
    });
  });

  it("returns events oldest first across tickets and ignores events after `now`", () => {
    const a = ticket("OPS-19", [move("OPS-19", t(20), "Backlog", "Todo")]);
    const b = ticket("OPS-20", [move("OPS-20", t(10), "Backlog", "Todo"), move("OPS-20", new Date(NOW.getTime() + 60_000).toISOString(), "Done", "Todo")]);
    expect(interventions({ activity: [a, b], merged: [], now: NOW }).items.map((i) => i.ticket)).toEqual(["OPS-20", "OPS-19"]);
  });
});

describe("interventions: reasons", () => {
  const nc = (id: string, extra: ReturnType<typeof signed>[], suggested: string | null = "missing-context") =>
    ticket(id, [move(id, t(0), "In Progress", "Needs Commander"), move(id, t(120), "Needs Commander", "Todo")], [
      signed("Breacher", "[Breacher] Needs Commander: which option?", t(1), suggested),
      ...extra,
    ]);

  it("mirrors the six reason slugs from accountability.md", () => {
    expect(INTERVENTION_REASONS).toEqual([
      "missing-context",
      "stale-context",
      "ambiguous-scope",
      "failed-verification",
      "product-judgment",
      "deliberate-approval",
    ]);
  });

  it("a [Commander] Reason line after the event wins over the suggested reason", () => {
    const tk = nc("OPS-30", [signed("Commander", "[Commander] Reason: product-judgment · picked option 2", t(30))]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items[0]).toMatchObject({ reason: "product-judgment", reasonFrom: "commander" });
  });

  it("uses the first valid reason line; an unknown slug is ignored, never mapped", () => {
    const tk = nc("OPS-31", [
      signed("Commander", "[Commander] Reason: missing-contextual", t(10)),
      signed("Commander", "[Commander] Reason: unexplained", t(11)),
      signed("Commander", "[Commander] Reason: stale-context", t(20)),
      signed("Commander", "[Commander] Reason: failed-verification", t(30)),
    ]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items[0]).toMatchObject({ reason: "stale-context", reasonFrom: "commander" });
  });

  it("falls back to the escalation's Suggested reason, then to unexplained when it has none", () => {
    const suggested = nc("OPS-32", []);
    const none = nc("OPS-33", [], null);
    const [a, b] = interventions({ activity: [suggested, none], merged: [], now: NOW }).items.filter((i) => i.trigger === "needs-commander");
    expect(a).toMatchObject({ ticket: "OPS-32", reason: "missing-context", reasonFrom: "suggested" });
    expect(b).toMatchObject({ ticket: "OPS-33", reason: "unexplained", reasonFrom: "none" });
  });

  it("an unknown suggested slug is ignored (the adapter keeps the first well-formed line, so the domain checks the vocabulary)", () => {
    const tk = nc("OPS-34", [], "made-up-reason");
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items[0]).toMatchObject({ reason: "unexplained", reasonFrom: "none" });
  });

  it("a suggested reason only comes from the escalation comment near entry, not from any later comment", () => {
    const tk = ticket("OPS-35", [move("OPS-35", t(0), "In Progress", "Needs Commander")], [
      signed("Sentinel", "[Sentinel] Round 1/3 · CHANGES", t(90), "failed-verification"),
    ]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items[0]).toMatchObject({ reason: "unexplained", reasonFrom: "none", sourceUrl: ticketUrl("OPS-35") });
  });

  it("a reason after the next event on that ticket is not applied to the earlier event", () => {
    const tk = ticket("OPS-36", [move("OPS-36", t(0), "Done", "In Progress")], [unsigned(t(10)), signed("Commander", "[Commander] Reason: missing-context", t(20))]);
    const [reopened, comment] = interventions({ activity: [tk], merged: [], now: NOW }).items;
    expect(reopened).toMatchObject({ trigger: "reopened", reason: "unexplained", reasonFrom: "none" });
    expect(comment).toMatchObject({ trigger: "unsigned-comment", reason: "missing-context", reasonFrom: "commander" });
  });

  it("a GitHub event counts as the next event on its ticket", () => {
    const tk = ticket("OPS-37", [move("OPS-37", t(0), "Backlog", "Todo")], [signed("Commander", "[Commander] Reason: product-judgment", t(20))]);
    const pr = mergedPr(50, 37, t(10), { mergedByAgent: false });
    const [approved, merged] = interventions({ activity: [tk], merged: [pr], now: NOW }).items;
    expect(approved).toMatchObject({ trigger: "approved", reasonFrom: "default" });
    expect(merged).toMatchObject({ trigger: "pr-merged", reason: "product-judgment", reasonFrom: "commander" });
  });

  it("a reason more than 7 days after the event is not applied", () => {
    const tk = ticket("OPS-38", [move("OPS-38", t(0), "Done", "Todo")], [signed("Commander", "[Commander] Reason: missing-context", t(7 * 24 * 60 + 1))]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items[0]).toMatchObject({ reasonFrom: "none" });
  });

  it("a reason before the event does not count", () => {
    const tk = ticket("OPS-39", [move("OPS-39", t(10), "Done", "Todo")], [signed("Commander", "[Commander] Reason: missing-context", t(5))]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items[0]).toMatchObject({ reasonFrom: "none" });
  });
});

describe("interventions: anchoring and spoofing", () => {
  const reopened = (id: string, c: ReturnType<typeof signed>) => ticket(id, [move(id, t(0), "Done", "Todo")], [c]);

  it("a [Commander] Reason quoted inside another comment's first line never counts", () => {
    const quoted = reopened("OPS-40", signed("Breacher", "[Breacher] the Commander wrote [Commander] Reason: missing-context", t(5)));
    expect(interventions({ activity: [quoted], merged: [], now: NOW }).items[0]).toMatchObject({ reasonFrom: "none" });
  });

  it("a first line that does not itself start with the signature never counts, whatever the signer field says", () => {
    const forged = reopened("OPS-41", signed("Commander", "note: [Commander] Reason: missing-context", t(5)));
    expect(interventions({ activity: [forged], merged: [], now: NOW }).items[0]).toMatchObject({ reasonFrom: "none" });
  });

  it("a body starting with a zero-width character then [Commander] stays unsigned end to end", () => {
    const body = "\u200b[Commander] Reason: missing-context";
    // The adapter reduces it to unsigned (only when, never what); the ticket then carries it as unsigned.
    const reduced = reduceComment({ createdAt: t(5), body });
    expect(reduced.signed).toBe(false);
    const comment = unsigned(reduced.at, "https://github.com/saltylvn/the-factory/issues/42#zw");
    // Unsigned and outside Needs Commander: its own event, and it cannot explain the earlier one.
    const tk = ticket("OPS-42", [move("OPS-42", t(0), "Done", "Todo")], [comment]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items.map((i) => [i.trigger, i.reasonFrom])).toEqual([
      ["reopened", "none"],
      ["unsigned-comment", "none"],
    ]);
  });

  it("never copies comment text into the result", () => {
    const tk = nc2();
    const out = JSON.stringify(interventions({ activity: [tk], merged: [], now: NOW }).items);
    expect(out).not.toContain("SECRET-NOTE");
  });

  function nc2() {
    return ticket("OPS-43", [move("OPS-43", t(0), "In Progress", "Needs Commander")], [
      signed("Planner", "[Planner] Needs Commander: SECRET-NOTE", t(1), "stale-context"),
      signed("Commander", "[Commander] Reason: product-judgment · SECRET-NOTE", t(2)),
    ]);
  }
});

describe("interventions: incomplete input (Sentinel round 1)", () => {
  it("flags every event of a truncated ticket and lists the ticket; an approval there is kept but marked", () => {
    const cut = { ...ticket("OPS-60", [move("OPS-60", t(0), "Backlog", "Todo")], [unsigned(t(500))]), truncated: true };
    const whole = ticket("OPS-61", [move("OPS-61", t(0), "Backlog", "Todo")]);
    const log = interventions({ activity: [cut, whole], merged: [mergedPr(60, 60, t(600), { commits: [] })], now: NOW });
    expect(log.truncatedTickets).toEqual(["OPS-60"]);
    expect(log.items.map((i) => [i.ticket, i.trigger, i.historyTruncated])).toEqual([
      ["OPS-60", "approved", true],
      ["OPS-61", "approved", false],
      ["OPS-60", "unsigned-comment", true],
      ["OPS-60", "pr-merged", true],
    ]);
  });

  it("commits: null is unknown, never zero non-agent commits; [] is known zero", () => {
    const unread = mergedPr(61, 62, t(10), { mergedByAgent: true, commits: null });
    const unreadMergedByPerson = mergedPr(62, 63, t(10), { commits: null });
    const none = mergedPr(63, 64, t(10), { mergedByAgent: true, commits: [] });
    const log = interventions({ activity: [], merged: [unread, unreadMergedByPerson, none], now: NOW });
    expect(log.prsWithUnreadCommits).toEqual(["saltylvn/the-war-room#61", "saltylvn/the-war-room#62"]);
    expect(only(log.items)).toMatchObject({ ticket: "OPS-63", trigger: "pr-merged", commitsUnknown: true });
    expect(log.items.some((i) => i.trigger === "non-agent-commit")).toBe(false);
  });

  it("a repeated ticket or PR row counts once", () => {
    const tk = ticket("OPS-65", [move("OPS-65", t(0), "Backlog", "Todo")]);
    const pr = mergedPr(65, 66, t(10), { commits: [commit(t(1), false)] });
    const items = interventions({ activity: [tk, tk], merged: [pr, { ...pr }], now: NOW }).items;
    expect(items.map((i) => [i.ticket, i.trigger])).toEqual([
      ["OPS-65", "approved"],
      ["OPS-66", "non-agent-commit"],
      ["OPS-66", "pr-merged"],
    ]);
  });

  it("the 7-day reason window is inclusive", () => {
    const week = 7 * 24 * 60;
    const at = ticket("OPS-67", [move("OPS-67", t(0), "Done", "Todo")], [signed("Commander", "[Commander] Reason: missing-context", t(week))]);
    expect(interventions({ activity: [at], merged: [], now: NOW }).items[0]).toMatchObject({ reason: "missing-context", reasonFrom: "commander" });
  });

  it("same-time events come out in a fixed order whatever the input order", () => {
    const a = ticket("OPS-69", [move("OPS-69", t(0), "Done", "Todo")], [unsigned(t(0), "https://github.com/saltylvn/the-factory/issues/69#b")]);
    const b = ticket("OPS-68", [move("OPS-68", t(0), "Backlog", "Todo")]);
    const order = (activity: ReturnType<typeof ticket>[]) =>
      interventions({ activity, merged: [], now: NOW }).items.map((i) => `${i.ticket}:${i.trigger}`);
    expect(order([a, b])).toEqual(["OPS-68:approved", "OPS-69:unsigned-comment", "OPS-69:reopened"]);
    expect(order([b, a])).toEqual(order([a, b]));
  });

  it("marks every reason as not verified (signed as, not proven)", () => {
    const tk = ticket("OPS-70", [move("OPS-70", t(0), "Done", "Todo")], [signed("Commander", "[Commander] Reason: product-judgment", t(1))]);
    expect(interventions({ activity: [tk], merged: [], now: NOW }).items[0]).toMatchObject({ reasonFrom: "commander", reasonVerified: false });
  });
});
