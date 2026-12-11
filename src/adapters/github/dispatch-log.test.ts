import { describe, expect, it } from "vitest";
import { parseDispatchComment, stripFactoryKey } from "./dispatch-log";

const RUN = "[Overwatch] Dispatch run";
const AT = "2026-12-05T09:00:00Z";

describe("parseDispatchComment", () => {
  it("reads an old 4-field item and a new metric item (tabs or spaces)", () => {
    expect(parseDispatchComment(`${RUN} ${AT}\tactions=1\tdeferred=0\tOPS-1:breacher:build:ok`)).toEqual({
      kind: "run",
      run: { at: AT, items: [{ agent: "breacher", action: "build", ok: true, metrics: null, ord: null }] },
    });
    expect(parseDispatchComment(`${RUN} ${AT} actions=1 deferred=0 GH-1:team-bravo:check:failed:dur=12:tok=-:fix=-:round=2`)).toEqual({
      kind: "run",
      run: { at: AT, items: [{ agent: "team-bravo", action: "check", ok: false, metrics: { dur: 12, tok: null, fix: null, round: 2 }, ord: null }] },
    });
  });

  // Real items copied from the Factory's tests (tests/dispatch-budget.test.sh, dispatch-metrics.test.sh, OPS-72/OPS-105).
  const one = (it: string) => {
    const p = parseDispatchComment(`${RUN} ${AT}\tactions=1\tdeferred=0\t${it}`);
    if (p.kind !== "run") throw new Error(`unreadable: ${it}`);
    return p.run.items[0];
  };

  it("reads every item shape the Factory writes today, one test per shape (GH- and legacy OPS- ids)", () => {
    expect(one("GH-1:sentinel:review:ok")).toEqual({ agent: "sentinel", action: "review", ok: true, metrics: null, ord: null });
    expect(one("OPS-1:sentinel:review:ok")).toEqual({ agent: "sentinel", action: "review", ok: true, metrics: null, ord: null });
    expect(one("GH-1:breacher:build:ok:dur=420:tok=81234:fix=1:round=-")).toEqual({
      agent: "breacher", action: "build", ok: true, metrics: { dur: 420, tok: 81234, fix: 1, round: null }, ord: null,
    });
    expect(one("GH-1:breacher:build:ok:dur=60:tok=-:fix=0:round=-:ord=p2.d20261210.t1")).toEqual({
      agent: "breacher", action: "build", ok: true, metrics: { dur: 60, tok: null, fix: 0, round: null },
      ord: { projectPriority: 2, due: "2026-12-10", ticketPriority: 1 },
    });
    expect(one("GH-2:team-alpha:check:ok:ord=p-.d-.t-")).toEqual({
      agent: "team-alpha", action: "check", ok: true, metrics: null, ord: { projectPriority: null, due: null, ticketPriority: null },
    });
  });

  it("reads intel (old) and research (OPS-72) as the one research action", () => {
    expect(one("GH-2:recon:intel:ok:dur=10:tok=-:fix=-:round=-")).toMatchObject({ agent: "recon", action: "research", metrics: { dur: 10 } });
    expect(one("GH-1:recon:research:ok:dur=40:tok=-:fix=-:round=-:ord=p2.d-.t-")).toEqual({
      agent: "recon", action: "research", ok: true, metrics: { dur: 40, tok: null, fix: null, round: null },
      ord: { projectPriority: 2, due: null, ticketPriority: null },
    });
    expect(one("GH-2:recon:intel:ok")).toMatchObject({ action: "research", metrics: null, ord: null });
  });

  it("flags items the Factory rule rejects (bad ord value or position, partial metrics)", () => {
    for (const bad of [
      "GH-1:breacher:build:ok:ord=p9.d-.t-",
      "GH-1:breacher:build:ok:ord=p1.d2026-12-10.t1",
      "GH-1:breacher:build:ok:ord=p1.d-.t1:dur=1:tok=-:fix=-:round=-",
      "GH-1:breacher:build:ok:dur=5:tok=1:fix=0:round=1:x=1",
      "GH-1:team-alpha:review:ok:dur=1:tok=-:fix=-:round=-",
      "GH-1:recon:resarch:ok",
    ]) {
      expect(parseDispatchComment(`${RUN} ${AT}\tactions=1\tdeferred=0\t${bad}`), bad).toEqual({ kind: "unreadable" });
    }
  });

  it("ignores other comments and cap events; flags malformed lines, never guesses", () => {
    expect(parseDispatchComment("[Sentinel] Round 1/3")).toEqual({ kind: "other" });
    expect(parseDispatchComment(`${RUN} ${AT}\tevent=cap-reached`)).toEqual({ kind: "other" });
    for (const bad of [
      `${RUN} ${AT}\tactions=2\tdeferred=0\tGH-1:breacher:build:ok`,
      `${RUN} ${AT}\tactions=1\tdeferred=0\tGH-1:breacher:build:ok:dur=5`,
      `${RUN} 2026-12-05\tactions=0\tdeferred=0\t-`,
      `${RUN} ${AT}\tactions=1\tdeferred=0\tGH-1:planner:build:ok`,
    ]) {
      expect(parseDispatchComment(bad), bad).toEqual({ kind: "unreadable" });
    }
  });

  it("only a body that starts with the prefix is a dispatch line", () => {
    for (const other of [` ${RUN} ${AT}\tactions=0\tdeferred=0\t-`, `> ${RUN} ${AT}\tactions=0\tdeferred=0\t-`, `Note: ${RUN} ${AT}\tactions=0\tdeferred=0\t-`]) {
      expect(parseDispatchComment(other), other).toEqual({ kind: "other" });
    }
  });
});

// The queue writer ends every comment it posts with a "<!-- factory-key: <key> -->" line (its idempotency key).
// queue-github.sh `trail` drops it before budget.sh reads the line; the War Room must read the same text.
describe("the writer's factory-key marker", () => {
  const KEY = "<!-- factory-key: overwatch-run-0123456789abcdef -->";
  const LINE = `${RUN} ${AT}\tactions=1\tdeferred=0\tGH-1:breacher:build:ok`;
  const RUN_OK = { kind: "run", run: { at: AT, items: [{ agent: "breacher", action: "build", ok: true, metrics: null, ord: null }] } };

  it("is not part of the line: a run line with the marker reads as the run", () => {
    expect(parseDispatchComment(`${LINE}\n\n${KEY}`)).toEqual(RUN_OK);
    expect(parseDispatchComment(`${LINE}\r\n\r\n${KEY}\r\n`)).toEqual(RUN_OK);
    expect(parseDispatchComment(`${LINE}\n${KEY}\n\n`)).toEqual(RUN_OK);
  });

  it("is dropped only as a trailing marker line, exactly as queue-github.sh trail drops it", () => {
    expect(stripFactoryKey(`text\n\n${KEY}`)).toBe("text");
    expect(stripFactoryKey(`text\n\n${KEY}  \n`)).toBe("text");
    expect(stripFactoryKey(`keep <!-- factory-key: mid --> in the middle\nand text after`)).toBe("keep <!-- factory-key: mid --> in the middle\nand text after");
    expect(stripFactoryKey(`text ${KEY}`)).toBe(`text ${KEY}`); // not on its own line
    expect(stripFactoryKey(`text\n<!-- factory-key: has space -->`)).toBe("text\n<!-- factory-key: has space -->"); // key outside [A-Za-z0-9._:-]
    expect(stripFactoryKey(`text\n<!-- factory-key: ${"a".repeat(81)} -->`)).toContain("factory-key"); // key over 80 characters
    expect(stripFactoryKey("plain")).toBe("plain");
  });

  it("does not let a marker rescue a line that is wrong, and extra text before the marker is still unreadable", () => {
    expect(parseDispatchComment(`${RUN} ${AT}\tactions=2\tdeferred=0\tGH-1:breacher:build:ok\n\n${KEY}`)).toEqual({ kind: "unreadable" });
    expect(parseDispatchComment(`${LINE}\nsome extra words\n\n${KEY}`)).toEqual({ kind: "unreadable" });
    expect(parseDispatchComment(`${KEY}\n\n${LINE}`)).toEqual({ kind: "other" }); // a marker first is not a dispatch comment
  });

  it("stays fast on a hostile body of newlines", () => {
    const start = performance.now();
    stripFactoryKey(`${"\n".repeat(60_000)}x`);
    stripFactoryKey(`${"\n".repeat(60_000)}${KEY.replace("-->", "--")}`);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
